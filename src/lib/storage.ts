import { promises as fsp } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import sharp from "sharp";
import {
  IMAGE_FILENAME_RE,
  IMAGE_MAX_DIMENSION,
  IMAGE_VARIANT_WIDTHS,
  imageVariantFilename,
  isImageVariantFilename,
  mainImageFilename,
} from "./image-variants";
import { writeFileAtomic } from "./atomic-write";
import { MAX_IMAGE_UPLOAD_BYTES } from "./constants";
import { UPLOADS_DIR } from "./paths";

type ImageType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

const EXT_BY_TYPE: Record<ImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const MAX_INPUT_PIXELS = 50_000_000;

function detectImageType(bytes: Buffer): ImageType | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return "image/png";
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  const gif = bytes.toString("ascii", 0, 6);
  if (gif === "GIF87a" || gif === "GIF89a") return "image/gif";
  return null;
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "image"
  );
}

async function encodeImage(
  source: Buffer,
  type: ImageType,
  resize: { width: number; box?: number }
): Promise<{ data: Buffer; width: number; height: number }> {
  const animated = type === "image/gif";
  let pipeline = sharp(source, {
    animated,
    failOn: "error",
    limitInputPixels: MAX_INPUT_PIXELS,
  });
  // GIF'er er sjældent EXIF-roterede, og rotate understøttes ikke altid på flere sider.
  if (!animated) pipeline = pipeline.rotate();
  pipeline = resize.box
    ? pipeline.resize({
        width: resize.box,
        height: resize.box,
        fit: "inside",
        withoutEnlargement: true,
      })
    : pipeline.resize({ width: resize.width, withoutEnlargement: true });

  switch (type) {
    case "image/jpeg":
      pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true, progressive: true });
      break;
    case "image/png":
      pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
      break;
    case "image/webp":
      pipeline = pipeline.webp({ quality: 82, effort: 4 });
      break;
    case "image/gif":
      pipeline = pipeline.gif();
      break;
  }

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  // Sharp stablerer alle GIF-frames i height; pageHeight er højden på én frame.
  const height = type === "image/gif" && info.pageHeight ? info.pageHeight : info.height;
  return { data, width: info.width, height };
}

async function buildScaledImages(
  bytes: Buffer,
  type: ImageType,
  stem: string,
  ext: string
): Promise<{ name: string; data: Buffer }[]> {
  // Hovedfilen er den store størrelse: højst 2048 px på længste led.
  const main = await encodeImage(bytes, type, {
    width: IMAGE_MAX_DIMENSION,
    box: IMAGE_MAX_DIMENSION,
  });
  const outputs = [{ name: `${stem}.${ext}`, data: main.data }];

  // Mindre varianter skaleres efter bredde, så srcset-bredderne passer præcist.
  for (const width of IMAGE_VARIANT_WIDTHS) {
    if (width >= main.width) continue;
    const variant = await encodeImage(main.data, type, { width });
    outputs.push({ name: `${stem}-${width}.${ext}`, data: variant.data });
  }
  return outputs;
}

export async function saveUpload(file: File, baseName: string): Promise<string> {
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error("Billedet må maksimalt fylde 6 MB.");
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error("Billedet må maksimalt fylde 6 MB.");
  }
  const type = detectImageType(bytes);
  if (!type)
    throw new Error(
      "Ugyldigt eller usupporteret billede. Brug JPG, PNG, WebP eller GIF."
    );
  const ext = EXT_BY_TYPE[type];
  const stem = `${Date.now().toString(36)}-${slugify(baseName)}-${randomUUID()
    .slice(0, 8)}`;
  const filename = `${stem}.${ext}`;

  let outputs: { name: string; data: Buffer }[];
  try {
    outputs = await buildScaledImages(bytes, type, stem, ext);
  } catch (err) {
    console.error("Billedskalering fejlede:", err);
    throw new Error(
      "Kunne ikke læse eller skalere billedet. Prøv et andet billede."
    );
  }

  await fsp.mkdir(UPLOADS_DIR, { recursive: true });
  const written: string[] = [];
  try {
    for (const out of outputs) {
      const full = path.join(UPLOADS_DIR, out.name);
      await writeFileAtomic(full, out.data, { mode: 0o644 });
      written.push(full);
    }
  } catch (err) {
    await Promise.all(written.map((p) => fsp.unlink(p).catch(() => {})));
    console.error("Billedupload fejlede:", err);
    throw new Error("Upload mislykkedes. Prøv igen.");
  }

  return `/uploads/${filename}`;
}

export async function deleteStoredImage(imagePath: string): Promise<void> {
  if (!imagePath.startsWith("/uploads/")) return;
  const filename = imagePath.slice("/uploads/".length);
  if (!IMAGE_FILENAME_RE.test(filename) || isImageVariantFilename(filename)) {
    return;
  }

  const names = [filename];
  for (const width of IMAGE_VARIANT_WIDTHS) {
    const variant = imageVariantFilename(filename, width);
    if (variant) names.push(variant);
  }

  const errors: unknown[] = [];
  await Promise.all(
    names.map(async (name) => {
      const full = path.join(UPLOADS_DIR, name);
      if (!full.startsWith(UPLOADS_DIR + path.sep)) return;
      try {
        await fsp.unlink(full);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") errors.push(err);
      }
    })
  );
  if (errors.length > 0) {
    throw new Error("Kunne ikke slette en eller flere billedfiler.");
  }
}

/**
 * Sletter varianter (fx -480/-800/-1280), hvis hovedfilen ikke findes længere.
 * Returnerer de slettede /uploads-stier.
 */
export async function deleteOrphanVariants(): Promise<string[]> {
  let names: string[];
  try {
    names = await fsp.readdir(UPLOADS_DIR);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const deleted: string[] = [];
  const errors: unknown[] = [];
  for (const name of names) {
    if (!isImageVariantFilename(name)) continue;
    const mainName = mainImageFilename(name);
    if (!mainName || !IMAGE_FILENAME_RE.test(mainName)) continue;
    let mainExists = true;
    try {
      await fsp.access(path.join(UPLOADS_DIR, mainName));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        mainExists = false;
      } else {
        errors.push(err);
        continue;
      }
    }
    if (mainExists) continue;
    try {
      await fsp.unlink(path.join(UPLOADS_DIR, name));
      deleted.push(`/uploads/${name}`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") errors.push(err);
    }
  }
  if (errors.length > 0) {
    throw new Error("Kunne ikke slette en eller flere forældreløse varianter.");
  }
  return deleted;
}

import { promises as fsp } from "fs";
import path from "path";
import sharp from "sharp";
import {
  IMAGE_VARIANT_WIDTHS,
  imageVariantFilename,
  splitImageFilename,
} from "./image-variants";

const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

type SizeCacheEntry = { mtimeMs: number; size: number; width: number; height: number };
const sizeCache = new Map<string, SizeCacheEntry>();

async function getMainSize(
  filename: string
): Promise<{ width: number; height: number } | null> {
  const full = path.join(UPLOADS_DIR, filename);
  const st = await fsp.stat(full);
  if (!st.isFile()) return null;
  const cached = sizeCache.get(filename);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return { width: cached.width, height: cached.height };
  }
  const meta = await sharp(full).metadata();
  const rotated = typeof meta.orientation === "number" && meta.orientation >= 5;
  const width = rotated ? meta.height : meta.width;
  const height = rotated ? meta.width : meta.height;
  if (!width || !height) return null;
  sizeCache.set(filename, { mtimeMs: st.mtimeMs, size: st.size, width, height });
  return { width, height };
}

function uploadFilename(src: string): string | null {
  if (!src.startsWith("/uploads/")) return null;
  const filename = src.slice("/uploads/".length);
  if (
    !filename ||
    filename.includes("/") ||
    filename.includes("\\") ||
    !/^[\w.-]+$/.test(filename)
  )
    return null;
  if (!splitImageFilename(filename)) return null;
  return filename;
}

/**
 * Returnerer billedets viste bredde/højde-forhold (inkl. EXIF-rotation),
 * så Hero-visningen kan tilpasse rammen uden at beskære billedet.
 */
export async function getImageAspectRatio(src: string): Promise<number | null> {
  const filename = uploadFilename(src);
  if (!filename) return null;
  try {
    const size = await getMainSize(filename);
    if (!size || size.width <= 0 || size.height <= 0) return null;
    return size.width / size.height;
  } catch {
    return null;
  }
}

/**
 * Bygger en srcset-liste for et uploadet billede.
 * Mindre varianter er skaleret til deres faktiske bredde (480/800/1280 px).
 * Hovedfilen er den store størrelse: nye uploads højst 2048 px på længste led;
 * ældre filer kan være større, og deres faktiske bredde bruges som descriptor.
 */
export async function getImageSrcSet(src: string): Promise<string | undefined> {
  const filename = uploadFilename(src);
  if (!filename) return undefined;

  let mainWidth: number | null;
  try {
    const size = await getMainSize(filename);
    mainWidth = size ? size.width : null;
  } catch {
    return undefined;
  }
  if (!mainWidth) return undefined;

  const candidates: string[] = [];
  for (const width of IMAGE_VARIANT_WIDTHS) {
    if (width >= mainWidth) continue;
    const variant = imageVariantFilename(filename, width);
    if (!variant) continue;
    try {
      await fsp.access(path.join(UPLOADS_DIR, variant));
      candidates.push(`/uploads/${variant} ${width}w`);
    } catch {}
  }
  if (candidates.length === 0) return undefined;
  candidates.push(`${src} ${mainWidth}w`);
  return candidates.join(", ");
}

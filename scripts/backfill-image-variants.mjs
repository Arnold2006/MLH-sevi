// Genererer de mindre responsive billedvarianter (480/800/1280 px bredde)
// for billeder, der allerede ligger i public/uploads.
// Brug: node scripts/backfill-image-variants.mjs [--force]
// --force sletter eksisterende varianter for hvert billede og laver dem igen.
import { promises as fsp } from "fs";
import path from "path";
import sharp from "sharp";

const DIR = path.join(process.cwd(), "public", "uploads");
const WIDTHS = [480, 800, 1280];
const EXT_RE = /\.(jpe?g|png|webp|gif)$/i;
const VARIANT_RE = /-(?:480|800|1280)\.(?:jpe?g|png|webp|gif)$/i;
const TYPES = { jpg: "jpeg", jpeg: "jpeg", png: "png", webp: "webp", gif: "gif" };
const FORCE = process.argv.includes("--force");

async function encode(source, type, width) {
  const animated = type === "gif";
  let pipeline = sharp(source, { animated, failOn: "error" });
  if (!animated) pipeline = pipeline.rotate();
  pipeline = pipeline.resize({ width, withoutEnlargement: true });
  if (type === "jpeg") pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true, progressive: true });
  else if (type === "png") pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
  else if (type === "webp") pipeline = pipeline.webp({ quality: 82, effort: 4 });
  else pipeline = pipeline.gif();
  const { data } = await pipeline.toBuffer({ resolveWithObject: true });
  return data;
}

const names = (await fsp.readdir(DIR))
  .filter((n) => EXT_RE.test(n) && !VARIANT_RE.test(n))
  .sort();
console.log(`Billeder: ${names.length}${FORCE ? " (--force)" : ""}`);
let created = 0;
let removed = 0;
let existing = 0;
const failed = [];

for (let i = 0; i < names.length; i++) {
  const name = names[i];
  const full = path.join(DIR, name);
  const extMatch = EXT_RE.exec(name);
  const ext = extMatch[0].slice(1).toLowerCase();
  const stem = name.slice(0, -extMatch[0].length);
  const type = TYPES[ext];
  try {
    if (FORCE) {
      for (const width of WIDTHS) {
        try {
          await fsp.unlink(path.join(DIR, `${stem}-${width}.${ext}`));
          removed++;
        } catch {}
      }
    }
    const meta = await sharp(full, { failOn: "error" }).metadata();
    const rotated = typeof meta.orientation === "number" && meta.orientation >= 5;
    const naturalWidth = rotated ? meta.height : meta.width;
    if (!naturalWidth) continue;
    let input = null;
    for (const width of WIDTHS) {
      if (width >= naturalWidth) continue;
      const variantFull = path.join(DIR, `${stem}-${width}.${ext}`);
      if (!FORCE) {
        try {
          await fsp.access(variantFull);
          existing++;
          continue;
        } catch {}
      }
      if (!input) input = await fsp.readFile(full);
      await fsp.writeFile(variantFull, await encode(input, type, width), { flag: "wx" });
      created++;
    }
  } catch (err) {
    failed.push(`${name}: ${err.message}`);
  }
  if ((i + 1) % 50 === 0) {
    console.log(`Fremdrift ${i + 1}/${names.length} (lavet ${created}, slettet ${removed}, fejlet ${failed.length})`);
  }
}

console.log(`Færdig: lavet=${created} slettet=${removed} fandtes=${existing} fejlet=${failed.length}`);
if (failed.length) console.log(failed.slice(0, 10).join("\n"));
if (failed.length) process.exitCode = 1;

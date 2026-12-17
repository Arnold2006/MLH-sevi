export const IMAGE_MAX_DIMENSION = 2048;

export const IMAGE_VARIANT_WIDTHS = [480, 800, 1280] as const;

export const IMAGE_FILENAME_RE = /^[\w.-]+\.(?:jpe?g|png|webp|gif)$/i;

const VARIANT_WIDTHS_PATTERN = IMAGE_VARIANT_WIDTHS.join("|");
const IMAGE_EXT_PATTERN = "jpe?g|png|webp|gif";
const IMAGE_EXT_RE = new RegExp(`\\.(?:${IMAGE_EXT_PATTERN})$`, "i");
const VARIANT_SUFFIX_RE = new RegExp(`-(?:${VARIANT_WIDTHS_PATTERN})$`);
const VARIANT_RE = new RegExp(
  `-(?:${VARIANT_WIDTHS_PATTERN})\\.(?:${IMAGE_EXT_PATTERN})$`,
  "i"
);

function splitImageFilename(
  filename: string
): { stem: string; ext: string } | null {
  const match = IMAGE_EXT_RE.exec(filename);
  if (!match) return null;
  return {
    stem: filename.slice(0, -match[0].length),
    ext: match[0].slice(1).toLowerCase(),
  };
}

export function imageVariantFilename(
  filename: string,
  width: number
): string | null {
  const parts = splitImageFilename(filename);
  if (!parts) return null;
  return `${parts.stem}-${width}.${parts.ext}`;
}

export function isImageVariantFilename(filename: string): boolean {
  return VARIANT_RE.test(filename);
}

/** Fjerner en variant-endelse (fx -480) og returnerer hovedfilens navn. */
export function mainImageFilename(filename: string): string | null {
  const match = IMAGE_EXT_RE.exec(filename);
  if (!match) return null;
  const ext = match[0];
  const stem = filename.slice(0, -ext.length);
  const suffix = VARIANT_SUFFIX_RE.exec(stem);
  if (!suffix) return null;
  return `${stem.slice(0, -suffix[0].length)}${ext}`;
}

// Billedernes viste bredde på sitet (CSS-pixels) til browserens valg af fil.
const HALF_WIDTH_SIZES =
  "(min-width: 1024px) 520px, (min-width: 640px) calc(100vw - 48px), calc(100vw - 32px)";

export const IMAGE_SIZES = {
  hero: HALF_WIDTH_SIZES,
  about: HALF_WIDTH_SIZES,
  card: "(min-width: 1024px) 348px, (min-width: 640px) calc((100vw - 72px) / 2), calc(100vw - 32px)",
  detail: "(min-width: 1024px) 524px, (min-width: 640px) calc(100vw - 48px), calc(100vw - 32px)",
  gallery: "(min-width: 1024px) 352px, (min-width: 640px) calc((100vw - 64px) / 2), calc(100vw - 32px)",
} as const;

export const HERO_FRAME_ASPECT = 4 / 3;

/** Ukendt/placeholder-billede bruger den gamle 4:3-ramme. */
export function normalizeImageAspect(aspect: number | null | undefined): number {
  return aspect && Number.isFinite(aspect) && aspect > 0 ? aspect : HERO_FRAME_ASPECT;
}

/**
 * Hero-rammen er fast 4:3 (samme maksimale højde som før), mens billedet
 * tilpasses i sit eget forhold inden for rammen. Container query-enheder
 * (cqw/cqh) gør, at billedet fylder så meget som muligt uden at beskæres.
 */
export function heroImageFitStyle(aspect: number | null | undefined): {
  width: string;
  height: string;
} {
  const ar = normalizeImageAspect(aspect);
  return {
    width: `min(100cqw, calc(100cqh * ${ar.toFixed(6)}))`,
    height: `min(calc(100cqw * ${(1 / ar).toFixed(6)}), 100cqh)`,
  };
}

/**
 * Browserens srcset-valg skal matche den faktisk viste bredde. Et portrait-
 * eller kvadratisk Hero-billede fylder kun en del af rammens bredde.
 */
export function heroImageSizes(aspect: number | null | undefined): string {
  const ar = normalizeImageAspect(aspect);
  const fraction = Math.min(1, (3 / 4) * ar);
  if (fraction >= 0.999) return IMAGE_SIZES.hero;
  const factor = fraction.toFixed(3);
  return `(min-width: 1024px) ${Math.round(520 * fraction)}px, (min-width: 640px) calc((100vw - 48px) * ${factor}), calc((100vw - 32px) * ${factor})`;
}

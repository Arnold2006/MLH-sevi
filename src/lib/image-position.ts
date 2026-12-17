type ImagePosition = [number, number];

const POSITION_RE = /^(\d{1,3})%?\s+(\d{1,3})%?$/;

export function clampImagePercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function matchPosition(
  raw: string | null | undefined
): ImagePosition | null {
  const match = (raw || "").trim().match(POSITION_RE);
  if (!match) return null;
  return [
    clampImagePercent(Number(match[1])),
    clampImagePercent(Number(match[2])),
  ];
}

export function parseImagePosition(
  raw: string | null | undefined
): ImagePosition {
  return matchPosition(raw) ?? [50, 50];
}

export function formatImagePosition(position: ImagePosition): string {
  return `${position[0]}% ${position[1]}%`;
}

export function normalizeImagePosition(raw: string): string | null {
  const position = matchPosition(raw);
  return position ? formatImagePosition(position) : null;
}

import type { MediaFolder, MediaPickerFile } from "./types";

export function resolveFileFolderId(
  folderId: string | null | undefined,
  folderIds: Set<string>
): string | null {
  return folderId && folderIds.has(folderId) ? folderId : null;
}

export function resolveActiveFolder(
  value: string,
  folderIds: Set<string>
): string {
  return value === "all" || value === "root" || folderIds.has(value)
    ? value
    : "all";
}

export function countFilesByFolder(
  files: MediaPickerFile[],
  folderIds: Set<string>
): { counts: Map<string, number>; rootCount: number } {
  const counts = new Map<string, number>();
  let rootCount = 0;
  for (const file of files) {
    const folderId = resolveFileFolderId(file.folderId, folderIds);
    if (folderId) {
      counts.set(folderId, (counts.get(folderId) ?? 0) + 1);
    } else {
      rootCount++;
    }
  }
  return { counts, rootCount };
}

export function billeder(n: number): string {
  return `${n} ${n === 1 ? "billede" : "billeder"}`;
}

export function folderNames(folders: MediaFolder[]): Map<string, string> {
  return new Map(folders.map((f) => [f.id, f.name]));
}

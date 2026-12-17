import { promises as fsp } from "fs";
import path from "path";
import { loadMediaLibrary, loadServices, loadSite } from "./db";
import { IMAGE_FILENAME_RE, isImageVariantFilename } from "./image-variants";
import { UPLOADS_DIR } from "./paths";
import type { MediaFolder, MediaItem, MediaLibrary } from "./types";

const EMPTY_LIBRARY: MediaLibrary = { folders: [], assignments: {} };

export type MediaFile = Omit<MediaItem, "used">;

async function readMediaSnapshot(): Promise<{
  files: MediaFile[];
  folders: MediaFolder[];
}> {
  let names: string[] = [];
  try {
    names = await fsp.readdir(UPLOADS_DIR);
  } catch {}
  const library = await loadMediaLibrary().catch(() => EMPTY_LIBRARY);
  const folderIds = new Set(library.folders.map((f) => f.id));
  const files: MediaFile[] = [];
  for (const name of names) {
    if (name === ".gitkeep") continue;
    if (isImageVariantFilename(name)) continue;
    if (!IMAGE_FILENAME_RE.test(name)) continue;
    const full = path.join(UPLOADS_DIR, name);
    try {
      const st = await fsp.stat(full);
      if (!st.isFile()) continue;
      const filePath = `/uploads/${name}`;
      const assigned = library.assignments[filePath];
      files.push({
        filename: name,
        path: filePath,
        size: st.size,
        mtime: st.mtime.toISOString(),
        folderId: assigned && folderIds.has(assigned) ? assigned : null,
      });
    } catch {}
  }
  files.sort((a, b) => new Date(b.mtime).getTime() - new Date(a.mtime).getTime());
  return { files, folders: library.folders };
}

export async function listMediaFiles(): Promise<MediaFile[]> {
  return (await readMediaSnapshot()).files;
}

export async function listMediaFilesAndFolders(): Promise<{
  files: MediaFile[];
  folders: MediaFolder[];
}> {
  return readMediaSnapshot();
}

export async function getUsedPaths(): Promise<Set<string>> {
  const used = new Set<string>();
  const [site, services] = await Promise.all([loadSite(), loadServices()]);
  for (const p of [site.heroImage, site.aboutImage]) {
    if (typeof p === "string" && p.startsWith("/uploads/")) used.add(p);
  }
  for (const service of services) {
    if (typeof service.image === "string" && service.image.startsWith("/uploads/")) {
      used.add(service.image);
    }
    for (const p of service.gallery || []) {
      if (typeof p === "string" && p.startsWith("/uploads/")) used.add(p);
    }
  }
  return used;
}

function attachUsage(files: MediaFile[], used: Set<string>): MediaItem[] {
  return files.map((f) => ({ ...f, used: used.has(f.path) }));
}

async function readMediaWithUsage(): Promise<{
  files: MediaItem[];
  folders: MediaFolder[];
}> {
  const [snapshot, used] = await Promise.all([
    readMediaSnapshot(),
    getUsedPaths(),
  ]);
  return {
    files: attachUsage(snapshot.files, used),
    folders: snapshot.folders,
  };
}

export async function listMediaWithStatus(): Promise<MediaItem[]> {
  return (await readMediaWithUsage()).files;
}

export async function listMediaWithStatusAndFolders(): Promise<{
  files: MediaItem[];
  folders: MediaFolder[];
}> {
  return readMediaWithUsage();
}

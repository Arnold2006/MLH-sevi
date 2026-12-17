import { promises as fsp } from "fs";
import path from "path";
import { loadMediaLibrary, loadServices, loadSite } from "./db";
import { isImageVariantFilename } from "./image-variants";
import type { MediaFolder, MediaItem, MediaLibrary } from "./types";

const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");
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
    if (!/^[\w.-]+\.(jpg|jpeg|png|webp|gif)$/i.test(name)) continue;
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
  try {
    const site = await loadSite();
    for (const p of [site.heroImage, site.aboutImage]) {
      if (typeof p === "string" && p.startsWith("/uploads/")) used.add(p);
    }
  } catch {}
  try {
    const services = await loadServices();
    for (const service of services) {
      if (typeof service.image === "string" && service.image.startsWith("/uploads/")) {
        used.add(service.image);
      }
      for (const p of service.gallery || []) {
        if (typeof p === "string" && p.startsWith("/uploads/")) used.add(p);
      }
    }
  } catch {}
  return used;
}

export async function listMediaWithStatus(): Promise<MediaItem[]> {
  const [snapshot, used] = await Promise.all([
    readMediaSnapshot(),
    getUsedPaths(),
  ]);
  return snapshot.files.map((f) => ({ ...f, used: used.has(f.path) }));
}

export async function listMediaWithStatusAndFolders(): Promise<{
  files: MediaItem[];
  folders: MediaFolder[];
}> {
  const [snapshot, used] = await Promise.all([
    readMediaSnapshot(),
    getUsedPaths(),
  ]);
  return {
    files: snapshot.files.map((f) => ({ ...f, used: used.has(f.path) })),
    folders: snapshot.folders,
  };
}

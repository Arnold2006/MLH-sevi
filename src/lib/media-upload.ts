import { loadMediaLibrary } from "./db";
import { MAX_UPLOAD_FILES } from "./constants";
import { setPathsFolder } from "./media-folders";
import { deleteStoredImage, saveUpload } from "./storage";

export interface MediaState {
  ok?: boolean;
  error?: string;
  uploaded?: number;
  paths?: string[];
}

async function rollback(paths: string[]): Promise<void> {
  await Promise.all(
    paths.map((p) =>
      deleteStoredImage(p).catch(() => {
        console.error("Kunne ikke fjerne delvist uploadet billede:", p);
      })
    )
  );
}

export async function processMediaUpload(
  files: File[],
  folderId: string
): Promise<MediaState> {
  if (files.length === 0) return { error: "Vælg mindst ét billede." };
  if (files.length > MAX_UPLOAD_FILES) {
    return { error: `Maks ${MAX_UPLOAD_FILES} billeder ad gangen.` };
  }
  if (folderId) {
    const library = await loadMediaLibrary();
    if (!library.folders.some((f) => f.id === folderId)) {
      return { error: "Mappen findes ikke længere. Genindlæs siden." };
    }
  }

  const saved: string[] = [];
  try {
    for (const file of files) {
      saved.push(await saveUpload(file, "medier"));
    }
  } catch (err) {
    await rollback(saved);
    return { error: err instanceof Error ? err.message : "Upload mislykkedes." };
  }
  try {
    const assigned = await setPathsFolder(saved, folderId);
    if (assigned.error) {
      await rollback(saved);
      return { error: assigned.error };
    }
  } catch {
    await rollback(saved);
    return { error: "Upload mislykkedes. Prøv igen." };
  }
  return { ok: true, uploaded: saved.length, paths: saved };
}

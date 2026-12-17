import { loadMediaLibrary, saveMediaLibrary, uid } from "./db";
import { MAX_MEDIA_FOLDER_NAME, MAX_MEDIA_FOLDERS } from "./constants";
import type { MediaLibrary } from "./types";

export interface FolderResult {
  ok?: boolean;
  error?: string;
  folderId?: string;
  name?: string;
}

export interface ActionResult {
  ok?: boolean;
  error?: string;
}

interface UpdateOutcome<T> {
  result: T;
  changed?: boolean;
}

// All mutations of data/media.json run one at a time in this server process,
// so concurrent folder moves, uploads or renames cannot overwrite each other.
let libraryQueue: Promise<void> = Promise.resolve();

export function updateMediaLibrary<T>(
  mutator: (library: MediaLibrary) => UpdateOutcome<T> | Promise<UpdateOutcome<T>>
): Promise<T> {
  const run = libraryQueue.then(async () => {
    const library = await loadMediaLibrary();
    const outcome = await mutator(library);
    if (outcome.changed !== false) {
      await saveMediaLibrary(library);
    }
    return outcome.result;
  });
  libraryQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export function parseFolderName(raw: string): { name?: string; error?: string } {
  const cleaned = Array.from(raw)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 32 || code === 127 ? " " : ch;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return { error: "Skriv et navn til mappen." };
  if (cleaned.length > MAX_MEDIA_FOLDER_NAME) {
    return {
      error: `Mappenavnet må højst være ${MAX_MEDIA_FOLDER_NAME} tegn.`,
    };
  }
  if (/[\\/]/.test(cleaned)) {
    return { error: "Mappenavnet må ikke indeholde skråstreger." };
  }
  const key = cleaned.toLocaleLowerCase("da-DK");
  if (key === "alle billeder" || key === "uden mappe") {
    return {
      error:
        '"Alle billeder" og "Uden mappe" er faste visninger og kan ikke bruges som mappenavn.',
    };
  }
  return { name: cleaned };
}

export function createFolder(rawName: string): Promise<FolderResult> {
  const parsed = parseFolderName(rawName);
  if (!parsed.name) return Promise.resolve({ error: parsed.error });
  const name = parsed.name;
  return updateMediaLibrary<FolderResult>((library) => {
    if (library.folders.length >= MAX_MEDIA_FOLDERS) {
      return {
        result: { error: `Du kan højst have ${MAX_MEDIA_FOLDERS} mapper.` },
        changed: false,
      };
    }
    const key = name.toLocaleLowerCase("da-DK");
    if (library.folders.some((f) => f.name.toLocaleLowerCase("da-DK") === key)) {
      return {
        result: { error: `Der findes allerede en mappe med navnet "${name}".` },
        changed: false,
      };
    }
    const folder = {
      id: uid(),
      name,
      createdAt: new Date().toISOString(),
    };
    library.folders.push(folder);
    return {
      result: { ok: true, folderId: folder.id, name: folder.name },
      changed: true,
    };
  });
}

export function renameFolder(id: string, rawName: string): Promise<FolderResult> {
  const parsed = parseFolderName(rawName);
  if (!parsed.name) return Promise.resolve({ error: parsed.error });
  const name = parsed.name;
  return updateMediaLibrary<FolderResult>((library) => {
    const folder = library.folders.find((f) => f.id === id);
    if (!folder) {
      return { result: { error: "Mappen findes ikke længere." }, changed: false };
    }
    const key = name.toLocaleLowerCase("da-DK");
    if (
      library.folders.some(
        (f) => f.id !== id && f.name.toLocaleLowerCase("da-DK") === key
      )
    ) {
      return {
        result: { error: `Der findes allerede en mappe med navnet "${name}".` },
        changed: false,
      };
    }
    if (folder.name === name) {
      return { result: { ok: true, folderId: id, name }, changed: false };
    }
    folder.name = name;
    return { result: { ok: true, folderId: id, name }, changed: true };
  });
}

export function deleteFolder(id: string): Promise<FolderResult> {
  return updateMediaLibrary<FolderResult>((library) => {
    if (!library.folders.some((f) => f.id === id)) {
      return { result: { error: "Mappen findes ikke længere." }, changed: false };
    }
    library.folders = library.folders.filter((f) => f.id !== id);
    for (const [p, folderId] of Object.entries(library.assignments)) {
      if (folderId === id) delete library.assignments[p];
    }
    return { result: { ok: true }, changed: true };
  });
}

export function setPathsFolder(
  paths: string[],
  targetFolderId: string
): Promise<ActionResult> {
  const uniquePaths = [...new Set(paths)];
  if (uniquePaths.length === 0) {
    return Promise.resolve({ error: "Vælg mindst ét billede." });
  }
  return updateMediaLibrary<ActionResult>((library) => {
    const hasTarget =
      targetFolderId !== "" &&
      library.folders.some((f) => f.id === targetFolderId);
    if (targetFolderId && !hasTarget) {
      return {
        result: { error: "Mappen findes ikke længere. Genindlæs siden." },
        changed: false,
      };
    }
    let changed = false;
    for (const p of uniquePaths) {
      if (hasTarget) {
        if (library.assignments[p] !== targetFolderId) {
          library.assignments[p] = targetFolderId;
          changed = true;
        }
      } else if (p in library.assignments) {
        delete library.assignments[p];
        changed = true;
      }
    }
    return { result: { ok: true }, changed };
  });
}

export function forgetMediaPaths(paths: string[]): Promise<void> {
  if (paths.length === 0) return Promise.resolve();
  return updateMediaLibrary<void>((library) => {
    let changed = false;
    for (const p of paths) {
      if (p in library.assignments) {
        delete library.assignments[p];
        changed = true;
      }
    }
    return { result: undefined, changed };
  });
}

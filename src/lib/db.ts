import { promises as fsp } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import type {
  SiteSettings,
  Service,
  ContactMessage,
  MediaFolder,
  MediaLibrary,
} from "./types";
import {
  DEFAULT_SETTINGS,
  DEFAULT_SERVICES,
  defaultMessages,
} from "./seed";
import { writeFileAtomic } from "./atomic-write";
import { DATA_DIR } from "./paths";

async function ensureDataDir() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function load<T>(name: string, fallback: T): Promise<T> {
  await ensureDataDir();
  const target = path.join(DATA_DIR, name);
  try {
    const raw = await fsp.readFile(target, "utf8");
    return JSON.parse(raw) as T;
  } catch (err) {
    const isMissing = (err as NodeJS.ErrnoException).code === "ENOENT";
    if (!isMissing) {
      // Bevar den ødelagte fil med tidsstempel, så den kan undersøges.
      const corrupt = `${target}.${Date.now()}.corrupt`;
      try {
        await fsp.rename(target, corrupt);
      } catch (renameErr) {
        if ((renameErr as NodeJS.ErrnoException).code !== "ENOENT") {
          throw renameErr;
        }
      }
    }
    await writeFileAtomic(target, JSON.stringify(fallback, null, 2), {
      mode: 0o600,
    });
    return structuredClone(fallback);
  }
}

async function save<T>(name: string, value: T): Promise<void> {
  await ensureDataDir();
  const target = path.join(DATA_DIR, name);
  await writeFileAtomic(target, JSON.stringify(value, null, 2), {
    mode: 0o600,
  });
}

export function uid(): string {
  return randomUUID();
}

export async function loadSite(): Promise<SiteSettings> {
  const stored = await load<unknown>("site.json", {});
  if (!isRecord(stored)) {
    throw new Error("site.json har ugyldigt format.");
  }
  return { ...DEFAULT_SETTINGS, ...(stored as Partial<SiteSettings>) };
}

export async function saveSite(settings: SiteSettings) {
  await save("site.json", settings);
}

export async function loadServices(): Promise<Service[]> {
  const list = await load<unknown>("services.json", DEFAULT_SERVICES);
  if (!Array.isArray(list)) {
    throw new Error("services.json har ugyldigt format.");
  }
  return list
    .map((item) => {
      if (!isRecord(item)) {
        throw new Error("services.json har ugyldigt format.");
      }
      const s = item as Partial<Service>;
      return {
        ...s,
        image: typeof s.image === "string" ? s.image : "",
        gallery: Array.isArray(s.gallery)
          ? s.gallery.filter((p): p is string => typeof p === "string")
          : [],
      } as Service;
    })
    .sort((a, b) => a.order - b.order);
}

export async function saveServices(list: Service[]) {
  await save(
    "services.json",
    list.map((s, i) => ({ ...s, order: i + 1 }))
  );
}

function normalizeMediaLibrary(raw: unknown): MediaLibrary {
  const source = isRecord(raw) ? raw : {};
  const folders: MediaFolder[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  if (Array.isArray(source.folders)) {
    for (const item of source.folders) {
      if (!isRecord(item)) continue;
      const rec = item;
      const id = typeof rec.id === "string" ? rec.id.trim() : "";
      const name = typeof rec.name === "string" ? rec.name.trim() : "";
      if (!id || !name) continue;
      const nameKey = name.toLocaleLowerCase("da-DK");
      if (seenIds.has(id) || seenNames.has(nameKey)) continue;
      seenIds.add(id);
      seenNames.add(nameKey);
      folders.push({
        id,
        name,
        createdAt: typeof rec.createdAt === "string" ? rec.createdAt : "",
      });
    }
  }
  const assignments: Record<string, string> = {};
  if (isRecord(source.assignments)) {
    for (const [p, folderId] of Object.entries(source.assignments)) {
      if (
        typeof folderId === "string" &&
        seenIds.has(folderId) &&
        p.startsWith("/uploads/")
      ) {
        assignments[p] = folderId;
      }
    }
  }
  return { folders, assignments };
}

export async function loadMediaLibrary(): Promise<MediaLibrary> {
  const stored = await load<unknown>("media.json", {
    folders: [],
    assignments: {},
  });
  return normalizeMediaLibrary(stored);
}

export async function saveMediaLibrary(library: MediaLibrary) {
  await save("media.json", library);
}

export async function loadMessages(): Promise<ContactMessage[]> {
  const list = await load<unknown>("messages.json", defaultMessages());
  if (!Array.isArray(list)) {
    throw new Error("messages.json har ugyldigt format.");
  }
  for (const item of list) {
    if (!isRecord(item)) {
      throw new Error("messages.json har ugyldigt format.");
    }
  }
  return [...(list as ContactMessage[])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function countUnreadMessages(messages: ContactMessage[]): number {
  return messages.filter((m) => !m.read).length;
}

export async function saveMessages(list: ContactMessage[]) {
  await save("messages.json", list);
}

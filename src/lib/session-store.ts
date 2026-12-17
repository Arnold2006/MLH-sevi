import { promises as fsp } from "fs";
import { updateJsonFileState, type StateUpdate } from "./json-store";
import { SESSIONS_FILE } from "./paths";

interface SessionRecord {
  expiresAt: number;
}

type SessionData = Record<string, SessionRecord>;

async function readSessions(): Promise<SessionData> {
  try {
    const raw = await fsp.readFile(SESSIONS_FILE, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: SessionData = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const expiresAt = (value as { expiresAt?: unknown }).expiresAt;
      if (typeof expiresAt === "number" && Number.isFinite(expiresAt)) {
        out[id] = { expiresAt };
      }
    }
    return out;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    // Ødelagt sessionsfil = ingen gyldige sessioner (kræver nyt login).
    return {};
  }
}

function prune(data: SessionData, now: number): boolean {
  let changed = false;
  for (const [id, rec] of Object.entries(data)) {
    if (rec.expiresAt <= now) {
      delete data[id];
      changed = true;
    }
  }
  return changed;
}

function withSessions<T>(
  fn: (data: SessionData, now: number) => StateUpdate<T>
): Promise<T> {
  return updateJsonFileState(SESSIONS_FILE, readSessions, prune, fn);
}

export function createSessionRecord(id: string, expiresAt: number): Promise<void> {
  return withSessions((data) => {
    data[id] = { expiresAt };
    return { result: undefined, changed: true };
  });
}

export async function hasSession(id: string): Promise<boolean> {
  const data = await readSessions();
  const rec = data[id];
  return !!rec && rec.expiresAt > Date.now();
}

export function revokeSession(id: string): Promise<void> {
  return withSessions((data) => {
    if (!(id in data)) return { result: undefined, changed: false };
    delete data[id];
    return { result: undefined, changed: true };
  });
}

export function revokeAllSessions(): Promise<void> {
  return withSessions((data) => {
    const hadAny = Object.keys(data).length > 0;
    for (const id of Object.keys(data)) delete data[id];
    return { result: undefined, changed: hadAny };
  });
}

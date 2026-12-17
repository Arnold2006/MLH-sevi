import { promises as fsp } from "fs";
import path from "path";
import { writeFileAtomic } from "./atomic-write";

const DATA_DIR = path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "sessions.json");

interface SessionRecord {
  expiresAt: number;
}

type SessionData = Record<string, SessionRecord>;

async function readSessions(): Promise<SessionData> {
  try {
    const raw = await fsp.readFile(FILE, "utf8");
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

let queue: Promise<void> = Promise.resolve();

function withSessions<T>(
  fn: (data: SessionData, now: number) => { result: T; changed: boolean }
): Promise<T> {
  const run = queue.then(async () => {
    const data = await readSessions();
    const now = Date.now();
    let changed = prune(data, now);
    const outcome = fn(data, now);
    if (outcome.changed) changed = true;
    if (changed) {
      await writeFileAtomic(FILE, JSON.stringify(data, null, 2), {
        mode: 0o600,
      });
    }
    return outcome.result;
  });
  queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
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

import { promises as fsp } from "fs";
import path from "path";
import { writeFileAtomic } from "./atomic-write";

const DATA_DIR = path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "throttles.json");

const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

const CONTACT_WINDOW_MS = 10 * 60 * 1000;
const CONTACT_MAX = 3;

const UPLOAD_WINDOW_MS = 10 * 60 * 1000;
const UPLOAD_MAX = 20;

const BACKUP_WINDOW_MS = 60 * 1000;
const BACKUP_MAX = 1;

const MAX_KEYS_PER_BUCKET = 5000;

interface LoginRecord {
  count: number;
  windowStart: number;
  lockedUntil: number;
}

interface WindowRecord {
  count: number;
  windowStart: number;
}

interface ThrottleData {
  login: Record<string, LoginRecord>;
  contact: Record<string, WindowRecord>;
  upload: Record<string, WindowRecord>;
  backup: Record<string, WindowRecord>;
}

function emptyBucket<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

function emptyData(): ThrottleData {
  return {
    login: emptyBucket<LoginRecord>(),
    contact: emptyBucket<WindowRecord>(),
    upload: emptyBucket<WindowRecord>(),
    backup: emptyBucket<WindowRecord>(),
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function sanitizeLogin(raw: unknown): Record<string, LoginRecord> {
  const out = emptyBucket<LoginRecord>();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [rawKey, value] of Object.entries(raw as Record<string, unknown>)) {
    const key = rawKey.slice(0, 100);
    if (!key) continue;
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const rec = value as Record<string, unknown>;
    if (
      isFiniteNumber(rec.count) &&
      isFiniteNumber(rec.windowStart) &&
      isFiniteNumber(rec.lockedUntil)
    ) {
      out[key] = {
        count: rec.count,
        windowStart: rec.windowStart,
        lockedUntil: rec.lockedUntil,
      };
    }
  }
  return out;
}

function sanitizeWindow(raw: unknown): Record<string, WindowRecord> {
  const out = emptyBucket<WindowRecord>();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [rawKey, value] of Object.entries(raw as Record<string, unknown>)) {
    const key = rawKey.slice(0, 100);
    if (!key) continue;
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const rec = value as Record<string, unknown>;
    if (isFiniteNumber(rec.count) && isFiniteNumber(rec.windowStart)) {
      out[key] = {
        count: rec.count,
        windowStart: rec.windowStart,
      };
    }
  }
  return out;
}

async function readData(): Promise<ThrottleData> {
  let raw: string;
  try {
    raw = await fsp.readFile(FILE, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return emptyData();
    // Læsefejl (fx rettigheder/disk) skal ikke fail-open til tomme throttles.
    throw err;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ThrottleData>;
    return {
      login: sanitizeLogin(parsed.login),
      contact: sanitizeWindow(parsed.contact),
      upload: sanitizeWindow(parsed.upload),
      backup: sanitizeWindow(parsed.backup),
    };
  } catch {
    // En ødelagt JSON-fil nulstilles, så login ikke blokeres permanent.
    return emptyData();
  }
}

function capBucket<T extends { windowStart: number; lockedUntil?: number }>(
  bucket: Record<string, T>
): boolean {
  const keys = Object.keys(bucket);
  if (keys.length <= MAX_KEYS_PER_BUCKET) return false;
  keys.sort((a, b) => {
    const ta = Math.max(bucket[a].windowStart, bucket[a].lockedUntil ?? 0);
    const tb = Math.max(bucket[b].windowStart, bucket[b].lockedUntil ?? 0);
    return ta - tb;
  });
  let changed = false;
  for (const key of keys.slice(0, keys.length - MAX_KEYS_PER_BUCKET)) {
    delete bucket[key];
    changed = true;
  }
  return changed;
}

function prune(data: ThrottleData, now: number): boolean {
  let changed = false;
  for (const [key, rec] of Object.entries(data.login)) {
    const active =
      rec.lockedUntil > now || now - rec.windowStart <= LOGIN_WINDOW_MS;
    if (!active) {
      delete data.login[key];
      changed = true;
    }
  }
  const windows: Array<[Record<string, WindowRecord>, number]> = [
    [data.contact, CONTACT_WINDOW_MS],
    [data.upload, UPLOAD_WINDOW_MS],
    [data.backup, BACKUP_WINDOW_MS],
  ];
  for (const [bucket, windowMs] of windows) {
    for (const [key, rec] of Object.entries(bucket)) {
      if (now - rec.windowStart > windowMs) {
        delete bucket[key];
        changed = true;
      }
    }
  }
  if (capBucket(data.login)) changed = true;
  if (capBucket(data.contact)) changed = true;
  if (capBucket(data.upload)) changed = true;
  if (capBucket(data.backup)) changed = true;
  return changed;
}

let queue: Promise<void> = Promise.resolve();

function withStore<T>(
  fn: (data: ThrottleData, now: number) => { result: T; changed: boolean }
): Promise<T> {
  const run = queue.then(async () => {
    const data = await readData();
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

function checkWindow(
  bucket: Record<string, WindowRecord>,
  ip: string,
  max: number,
  windowMs: number,
  now: number
): number {
  const rec = bucket[ip];
  if (!rec || now - rec.windowStart > windowMs) return 0;
  if (rec.count >= max) {
    return Math.ceil((rec.windowStart + windowMs - now) / 1000);
  }
  return 0;
}

function registerWindow(
  bucket: Record<string, WindowRecord>,
  ip: string,
  windowMs: number,
  now: number
): boolean {
  const rec = bucket[ip];
  if (!rec || now - rec.windowStart > windowMs) {
    bucket[ip] = { count: 1, windowStart: now };
  } else {
    rec.count += 1;
  }
  return true;
}

export function checkLoginLockout(ip: string): Promise<number> {
  return withStore((data, now) => {
    const rec = data.login[ip];
    if (!rec) return { result: 0, changed: false };
    const remaining = rec.lockedUntil - now;
    if (remaining <= 0) return { result: 0, changed: false };
    return { result: Math.ceil(remaining / 1000), changed: false };
  });
}

export function registerLoginFailure(ip: string): Promise<void> {
  return withStore((data, now) => {
    const rec = data.login[ip];
    if (!rec || now - rec.windowStart > LOGIN_WINDOW_MS) {
      data.login[ip] = { count: 1, windowStart: now, lockedUntil: 0 };
    } else {
      rec.count += 1;
      if (rec.count >= LOGIN_MAX_ATTEMPTS) {
        rec.lockedUntil = now + LOGIN_LOCKOUT_MS;
        rec.count = 0;
        rec.windowStart = now;
      }
    }
    return { result: undefined, changed: true };
  });
}

export function resetLoginAttempts(ip: string): Promise<void> {
  return withStore((data) => {
    if (!(ip in data.login)) return { result: undefined, changed: false };
    delete data.login[ip];
    return { result: undefined, changed: true };
  });
}

export function checkContactThrottle(ip: string): Promise<number> {
  return withStore((data, now) => ({
    result: checkWindow(data.contact, ip, CONTACT_MAX, CONTACT_WINDOW_MS, now),
    changed: false,
  }));
}

export function registerContactHit(ip: string): Promise<void> {
  return withStore((data, now) => ({
    result: undefined,
    changed: registerWindow(data.contact, ip, CONTACT_WINDOW_MS, now),
  }));
}

export function checkUploadThrottle(ip: string): Promise<number> {
  return withStore((data, now) => ({
    result: checkWindow(data.upload, ip, UPLOAD_MAX, UPLOAD_WINDOW_MS, now),
    changed: false,
  }));
}

export function registerUploadHit(ip: string): Promise<void> {
  return withStore((data, now) => ({
    result: undefined,
    changed: registerWindow(data.upload, ip, UPLOAD_WINDOW_MS, now),
  }));
}

export function checkBackupThrottle(ip: string): Promise<number> {
  return withStore((data, now) => ({
    result: checkWindow(data.backup, ip, BACKUP_MAX, BACKUP_WINDOW_MS, now),
    changed: false,
  }));
}

export function registerBackupHit(ip: string): Promise<void> {
  return withStore((data, now) => ({
    result: undefined,
    changed: registerWindow(data.backup, ip, BACKUP_WINDOW_MS, now),
  }));
}

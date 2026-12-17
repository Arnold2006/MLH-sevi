import { promises as fsp } from "fs";
import { updateJsonFileState, type StateUpdate } from "./json-store";
import { THROTTLES_FILE } from "./paths";

const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

const MAX_KEYS_PER_BUCKET = 5000;

type WindowBucketKey = "contact" | "upload" | "backup";

interface WindowRule {
  max: number;
  windowMs: number;
}

const WINDOW_RULES: Record<WindowBucketKey, WindowRule> = {
  contact: { max: 3, windowMs: 10 * 60 * 1000 },
  upload: { max: 20, windowMs: 10 * 60 * 1000 },
  backup: { max: 1, windowMs: 60 * 1000 },
};
const WINDOW_BUCKETS = Object.keys(WINDOW_RULES) as WindowBucketKey[];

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function sanitizeBucket<T>(
  raw: unknown,
  parse: (record: Record<string, unknown>) => T | null
): Record<string, T> {
  const out = emptyBucket<T>();
  if (!isRecord(raw)) return out;
  for (const [rawKey, value] of Object.entries(raw)) {
    const key = rawKey.slice(0, 100);
    if (!key || !isRecord(value)) continue;
    const record = parse(value);
    if (record) out[key] = record;
  }
  return out;
}

function parseLoginRecord(record: Record<string, unknown>): LoginRecord | null {
  if (
    !isFiniteNumber(record.count) ||
    !isFiniteNumber(record.windowStart) ||
    !isFiniteNumber(record.lockedUntil)
  ) {
    return null;
  }
  return {
    count: record.count,
    windowStart: record.windowStart,
    lockedUntil: record.lockedUntil,
  };
}

function parseWindowRecord(record: Record<string, unknown>): WindowRecord | null {
  if (!isFiniteNumber(record.count) || !isFiniteNumber(record.windowStart)) {
    return null;
  }
  return {
    count: record.count,
    windowStart: record.windowStart,
  };
}

function sanitizeLogin(raw: unknown): Record<string, LoginRecord> {
  return sanitizeBucket(raw, parseLoginRecord);
}

function sanitizeWindow(raw: unknown): Record<string, WindowRecord> {
  return sanitizeBucket(raw, parseWindowRecord);
}

async function readData(): Promise<ThrottleData> {
  let raw: string;
  try {
    raw = await fsp.readFile(THROTTLES_FILE, "utf8");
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
    // En ødelagt JSON-fil nulstilles, så login ikke blokkeres permanent.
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
  for (const bucketKey of WINDOW_BUCKETS) {
    const { windowMs } = WINDOW_RULES[bucketKey];
    for (const [key, rec] of Object.entries(data[bucketKey])) {
      if (now - rec.windowStart > windowMs) {
        delete data[bucketKey][key];
        changed = true;
      }
    }
  }
  if (capBucket(data.login)) changed = true;
  for (const bucketKey of WINDOW_BUCKETS) {
    if (capBucket(data[bucketKey])) changed = true;
  }
  return changed;
}

function withStore<T>(
  fn: (data: ThrottleData, now: number) => StateUpdate<T>
): Promise<T> {
  return updateJsonFileState(THROTTLES_FILE, readData, prune, fn);
}

function checkWindow(
  bucket: Record<string, WindowRecord>,
  ip: string,
  { max, windowMs }: WindowRule,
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
  { windowMs }: WindowRule,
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

function checkWindowThrottle(
  bucketKey: WindowBucketKey,
  ip: string
): Promise<number> {
  return withStore((data, now) => ({
    result: checkWindow(data[bucketKey], ip, WINDOW_RULES[bucketKey], now),
    changed: false,
  }));
}

function registerWindowHit(
  bucketKey: WindowBucketKey,
  ip: string
): Promise<void> {
  return withStore((data, now) => ({
    result: undefined,
    changed: registerWindow(data[bucketKey], ip, WINDOW_RULES[bucketKey], now),
  }));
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
  return checkWindowThrottle("contact", ip);
}

export function registerContactHit(ip: string): Promise<void> {
  return registerWindowHit("contact", ip);
}

export function checkUploadThrottle(ip: string): Promise<number> {
  return checkWindowThrottle("upload", ip);
}

export function registerUploadHit(ip: string): Promise<void> {
  return registerWindowHit("upload", ip);
}

export function checkBackupThrottle(ip: string): Promise<number> {
  return checkWindowThrottle("backup", ip);
}

export function registerBackupHit(ip: string): Promise<void> {
  return registerWindowHit("backup", ip);
}

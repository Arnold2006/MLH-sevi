import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from "crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { promises as fsp } from "fs";
import path from "path";
import { promisify } from "util";
import { writeFileAtomic } from "./atomic-write";
import {
  createSessionRecord,
  hasSession,
  revokeSession,
} from "./session-store";

const BASE_COOKIE_NAME = "handyman_admin";
const HOST_COOKIE_NAME = "__Host-handyman_admin";
const SESSION_MS = 24 * 60 * 60 * 1000;
const PASSWORD_FILE = path.join(process.cwd(), "data", "password.json");

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

const PLACEHOLDER_SECRETS = new Set([
  "changeme",
  "summit-dev-secret",
  "replace-this-with-a-long-random-string",
  "replace-with-a-long-random-string",
]);

const scryptAsync = promisify(scryptCallback) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: ScryptOptions
) => Promise<Buffer>;

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function adminPassword(): string {
  const pw = process.env.ADMIN_PASSWORD;
  if (pw && !(isProduction() && pw === "changeme")) return pw;
  if (isProduction()) {
    throw new Error("ADMIN_PASSWORD mangler eller er standardværdien.");
  }
  return "changeme";
}

function secret(): string {
  const value = process.env.ADMIN_SECRET;
  if (
    value &&
    !(
      isProduction() &&
      (PLACEHOLDER_SECRETS.has(value) || value.length < 32)
    )
  ) {
    return value;
  }
  if (isProduction()) {
    throw new Error(
      "ADMIN_SECRET mangler, er en pladsholder eller er under 32 tegn."
    );
  }
  return process.env.ADMIN_PASSWORD || "summit-dev-secret";
}

type StoredPassword =
  | { kind: "scrypt"; hash: string }
  | { kind: "legacy-sha256"; hash: string };

function parseStoredPassword(raw: string): StoredPassword {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("password.json er ikke gyldig JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("password.json har ugyldigt format.");
  }
  const hash = (parsed as { hash?: unknown }).hash;
  if (typeof hash !== "string") {
    throw new Error("password.json mangler hash.");
  }
  if (/^[a-f0-9]{64}$/i.test(hash)) {
    return { kind: "legacy-sha256", hash: hash.toLowerCase() };
  }
  const parts = hash.split("$");
  if (parts.length === 6 && parts[0] === "scrypt") {
    const [, nStr, rStr, pStr, saltHex, hashHex] = parts;
    if (
      Number(nStr) === SCRYPT_N &&
      Number(rStr) === SCRYPT_R &&
      Number(pStr) === SCRYPT_P &&
      /^[a-f0-9]{32}$/i.test(saltHex) &&
      /^[a-f0-9]{128}$/i.test(hashHex)
    ) {
      return { kind: "scrypt", hash: hash.toLowerCase() };
    }
  }
  throw new Error("password.json har ukendt hash-format.");
}

async function readStoredPassword(): Promise<StoredPassword | null> {
  let raw: string;
  try {
    raw = await fsp.readFile(PASSWORD_FILE, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error("Kunne ikke læse password.json.");
  }
  return parseStoredPassword(raw);
}

function hashLegacy(input: string): Buffer {
  return createHash("sha256").update(input).digest();
}

async function hashScrypt(input: string, saltHex?: string): Promise<string> {
  const salt = saltHex ? Buffer.from(saltHex, "hex") : randomBytes(16);
  const derived = await scryptAsync(input, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

async function verifyStored(
  input: string,
  stored: StoredPassword
): Promise<boolean> {
  if (stored.kind === "legacy-sha256") {
    const given = hashLegacy(input);
    const expected = Buffer.from(stored.hash, "hex");
    return (
      given.length === expected.length && timingSafeEqual(given, expected)
    );
  }
  const parts = stored.hash.split("$");
  const salt = Buffer.from(parts[4], "hex");
  const expected = Buffer.from(parts[5], "hex");
  const derived = await scryptAsync(input, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return (
    derived.length === expected.length && timingSafeEqual(derived, expected)
  );
}

async function verifyEnvPassword(input: string): Promise<boolean> {
  const given = hashLegacy(input);
  const expected = hashLegacy(adminPassword());
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function saveStoredHash(hash: string): Promise<void> {
  await writeFileAtomic(
    PASSWORD_FILE,
    JSON.stringify({ hash }, null, 2),
    { mode: 0o600 }
  );
}

export async function checkPassword(input: string): Promise<boolean> {
  const stored = await readStoredPassword();
  if (stored) {
    if (await verifyStored(input, stored)) {
      if (stored.kind === "legacy-sha256") {
        // Opgrader gamle usaltede hashes til scrypt ved næste vellykkede login.
        try {
          await saveStoredHash(await hashScrypt(input));
        } catch {
          console.error("Kunne ikke opgradere adgangskode-hash.");
        }
      }
      return true;
    }
    // Server-admin-koden fra .env virker altid ved siden af ejer-koden.
    return verifyEnvPassword(input);
  }
  return verifyEnvPassword(input);
}

export async function setStoredPassword(newPassword: string): Promise<void> {
  await saveStoredHash(await hashScrypt(newPassword));
}

export async function isUsingStoredPassword(): Promise<boolean> {
  return (await readStoredPassword()) !== null;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

function parseToken(
  token: string | undefined
): { expires: number; id: string } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [expStr, id, sig] = parts;
  if (!/^\d+$/.test(expStr)) return null;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      id
    )
  ) {
    return null;
  }
  if (!/^[a-f0-9]{64}$/i.test(sig)) return null;
  const expires = Number(expStr);
  if (!Number.isFinite(expires) || expires < Date.now()) return null;
  const expected = sign(`${expStr}.${id}`);
  const given = Buffer.from(sig, "hex");
  const want = Buffer.from(expected, "hex");
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    return null;
  }
  return { expires, id };
}

export async function createSessionToken(): Promise<string> {
  const expires = Date.now() + SESSION_MS;
  const id = randomUUID();
  await createSessionRecord(id, expires);
  const payload = `${expires}.${id}`;
  return `${payload}.${sign(payload)}`;
}

export async function verifySessionToken(
  token: string | undefined
): Promise<boolean> {
  const parsed = parseToken(token);
  if (!parsed) return false;
  return hasSession(parsed.id);
}

async function requestIsHttps(): Promise<boolean> {
  if (isProduction()) {
    // I produktion må en forfalsket X-Forwarded-Proto ikke fjerne Secure.
    return true;
  }
  try {
    const h = await headers();
    const proto = (
      h.get("x-forwarded-proto") ||
      h.get("x-forwarded-protocol") ||
      ""
    )
      .split(",")[0]
      .trim()
      .toLowerCase();
    return proto === "https";
  } catch {
    return false;
  }
}

export async function startSession() {
  const store = await cookies();
  const isHttps = await requestIsHttps();
  const token = await createSessionToken();
  const name = isHttps ? HOST_COOKIE_NAME : BASE_COOKIE_NAME;
  store.set(name, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    maxAge: SESSION_MS / 1000,
    path: "/",
  });
  const other = isHttps ? BASE_COOKIE_NAME : HOST_COOKIE_NAME;
  store.set(other, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: other === HOST_COOKIE_NAME ? true : isHttps,
    maxAge: 0,
    path: "/",
  });
}

export async function endSession() {
  const store = await cookies();
  const isHttps = await requestIsHttps();
  for (const name of [HOST_COOKIE_NAME, BASE_COOKIE_NAME]) {
    const token = store.get(name)?.value;
    const parsed = parseToken(token);
    if (parsed) {
      try {
        await revokeSession(parsed.id);
      } catch {
        console.error("Kunne ikke tilbagekalde session.");
      }
    }
    store.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: name === HOST_COOKIE_NAME ? true : isHttps,
      maxAge: 0,
      path: "/",
    });
  }
}

export async function isLoggedIn(): Promise<boolean> {
  const store = await cookies();
  const token =
    store.get(HOST_COOKIE_NAME)?.value ??
    store.get(BASE_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function requireAdmin(): Promise<void> {
  if (!(await isLoggedIn())) redirect("/admin/login");
}

import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from "crypto";
import { promises as fsp } from "fs";
import { promisify } from "util";
import { adminPasswordFromEnv } from "./auth-config";
import { writeFileAtomic } from "./atomic-write";
import { PASSWORD_FILE } from "./paths";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const SCRYPT_OPTIONS: ScryptOptions = {
  N: SCRYPT_N,
  r: SCRYPT_R,
  p: SCRYPT_P,
  maxmem: SCRYPT_MAXMEM,
};

const scryptAsync = promisify(scryptCallback) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: ScryptOptions
) => Promise<Buffer>;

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
  const derived = await scryptAsync(
    input,
    salt,
    SCRYPT_KEYLEN,
    SCRYPT_OPTIONS
  );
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
  const derived = await scryptAsync(
    input,
    salt,
    SCRYPT_KEYLEN,
    SCRYPT_OPTIONS
  );
  return (
    derived.length === expected.length && timingSafeEqual(derived, expected)
  );
}

async function verifyEnvPassword(input: string): Promise<boolean> {
  const given = hashLegacy(input);
  const expected = hashLegacy(adminPasswordFromEnv());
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

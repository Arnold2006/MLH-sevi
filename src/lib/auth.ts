import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isProduction, signingSecret } from "./auth-config";
import {
  createSessionRecord,
  hasSession,
  revokeSession,
} from "./session-store";

export {
  checkPassword,
  isUsingStoredPassword,
  setStoredPassword,
} from "./admin-password";

const BASE_COOKIE_NAME = "handyman_admin";
const HOST_COOKIE_NAME = "__Host-handyman_admin";
const SESSION_MS = 24 * 60 * 60 * 1000;

function sign(payload: string): string {
  return createHmac("sha256", signingSecret()).update(payload).digest("hex");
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

function sessionCookieOptions(name: string, isHttps: boolean, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: name === HOST_COOKIE_NAME ? true : isHttps,
    maxAge,
    path: "/",
  };
}

export async function startSession() {
  const store = await cookies();
  const isHttps = await requestIsHttps();
  const token = await createSessionToken();
  const name = isHttps ? HOST_COOKIE_NAME : BASE_COOKIE_NAME;
  store.set(name, token, sessionCookieOptions(name, isHttps, SESSION_MS / 1000));
  const other = isHttps ? BASE_COOKIE_NAME : HOST_COOKIE_NAME;
  store.set(other, "", sessionCookieOptions(other, isHttps, 0));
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
    store.set(name, "", sessionCookieOptions(name, isHttps, 0));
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

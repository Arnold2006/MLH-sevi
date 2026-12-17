import { isIP } from "net";
import { headers } from "next/headers";

function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim().replace(/^\[|\]$/g, "").split("%")[0];
  if (!value) return null;
  return isIP(value) ? value : null;
}

/**
 * Henter klientens IP bag en betroet proxy.
 * HAProxy/nginx tilføjer klientens IP som det sidste led i X-Forwarded-For,
 * så vi bruger det sidste gyldige led i stedet for det første (som klienten
 * kan sætte). Ugyldige værdier afvises, så de ikke kan bruges som nøgler.
 */
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",");
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      const ip = normalizeIp(parts[i]);
      if (ip) return ip;
    }
  }
  const real = normalizeIp(h.get("x-real-ip"));
  if (real) return real;
  return "lokal";
}

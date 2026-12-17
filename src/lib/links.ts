export const SITE_LINKS = [
  { href: "/", label: "Forside" },
  { href: "/services", label: "Ydelser" },
  { href: "/about", label: "Om mig" },
  { href: "/contact", label: "Kontakt" },
] as const;

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^0-9+]/g, "")}`;
}

const PLACEHOLDER_SECRETS = new Set([
  "changeme",
  "summit-dev-secret",
  "replace-this-with-a-long-random-string",
  "replace-with-a-long-random-string",
]);

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export function adminPasswordFromEnv(): string {
  const pw = process.env.ADMIN_PASSWORD;
  if (pw && !(isProduction() && pw === "changeme")) return pw;
  if (isProduction()) {
    throw new Error("ADMIN_PASSWORD mangler eller er standardværdien.");
  }
  return "changeme";
}

export function signingSecret(): string {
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

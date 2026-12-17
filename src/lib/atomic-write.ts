import { promises as fsp } from "fs";
import path from "path";
import { randomUUID } from "crypto";

/**
 * Skriver en fil atomisk: unik temp-fil i samme mappe, fsync, rename.
 * En crash eller samtidig skrivning kan dermed ikke efterlade en halv fil.
 */
export async function writeFileAtomic(
  target: string,
  data: string | Buffer,
  options?: { mode?: number }
): Promise<void> {
  const dir = path.dirname(target);
  await fsp.mkdir(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.${path.basename(target)}.${process.pid}.${randomUUID()}.tmp`
  );
  let handle: Awaited<ReturnType<typeof fsp.open>> | null = null;
  try {
    handle = await fsp.open(tmp, "w", options?.mode ?? 0o600);
    await handle.writeFile(data);
    await handle.sync();
    await handle.close();
    handle = null;
    await fsp.rename(tmp, target);
    // Best-effort fsync af mappen, så rename også er holdbar efter strømsvigt.
    try {
      const dirHandle = await fsp.open(dir, "r");
      try {
        await dirHandle.sync();
      } finally {
        await dirHandle.close();
      }
    } catch {}
  } catch (err) {
    if (handle) {
      try {
        await handle.close();
      } catch {}
    }
    try {
      await fsp.unlink(tmp);
    } catch {}
    throw err;
  }
}

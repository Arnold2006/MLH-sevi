import { promises as fsp } from "fs";
import path from "path";
import { DATA_DIR } from "./paths";

const EXCLUDED_DATA_FILES = ["sessions.json", "throttles.json"];

export function isIncludedDataFile(name: string): boolean {
  if (
    EXCLUDED_DATA_FILES.some(
      (prefix) => name === prefix || name.startsWith(`${prefix}.`)
    )
  ) {
    return false;
  }
  return (
    name.endsWith(".json") ||
    name.endsWith(".corrupt") ||
    name.endsWith(".tmp")
  );
}

interface BackupEntry {
  zipPath: string;
  full: string;
  size: number;
}

export async function collectBackupEntries(
  dir: string,
  prefix: string,
  include: (name: string) => boolean
): Promise<BackupEntry[]> {
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch {
    throw new Error(`Kunne ikke læse backup-mappen ${prefix}`);
  }
  const entries: BackupEntry[] = [];
  for (const name of names) {
    if (!include(name)) continue;
    const full = path.join(dir, name);
    let st;
    try {
      st = await fsp.stat(full);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw err;
    }
    if (!st.isFile()) continue;
    entries.push({ zipPath: `${prefix}${name}`, full, size: st.size });
  }
  return entries;
}

export async function countBackupDataFiles(): Promise<number> {
  try {
    const names = await fsp.readdir(DATA_DIR);
    return names.filter(isIncludedDataFile).length;
  } catch {
    return 0;
  }
}

import { createReadStream } from "fs";
import { Readable } from "stream";
import JSZip from "jszip";
import { isLoggedIn } from "@/lib/auth";
import { getClientIp } from "@/lib/client-ip";
import {
  collectBackupEntries,
  isIncludedDataFile,
} from "@/lib/backup";
import { DATA_DIR, UPLOADS_DIR } from "@/lib/paths";
import {
  checkBackupThrottle,
  registerBackupHit,
} from "@/lib/throttle-store";

export const dynamic = "force-dynamic";

const configuredMax = Number(process.env.BACKUP_MAX_BYTES);
const MAX_BACKUP_BYTES =
  Number.isFinite(configuredMax) && configuredMax > 0
    ? configuredMax
    : 500 * 1024 * 1024;

export async function GET() {
  if (!(await isLoggedIn())) {
    return new Response("Unauthorized", { status: 401 });
  }

  const ip = await getClientIp();
  const wait = await checkBackupThrottle(ip);
  if (wait > 0) {
    return new Response(
      `For mange backups. Prøv igen om ${Math.ceil(wait / 60)} min.`,
      {
        status: 429,
        headers: {
          "Retry-After": String(wait),
          "Cache-Control": "no-store",
        },
      }
    );
  }
  await registerBackupHit(ip);

  const dataEntries = await collectBackupEntries(
    DATA_DIR,
    "data/",
    isIncludedDataFile
  );
  const uploadEntries = await collectBackupEntries(
    UPLOADS_DIR,
    "uploads/",
    (name) => name !== ".gitkeep"
  );
  const entries = [...dataEntries, ...uploadEntries];
  const totalBytes = entries.reduce((sum, entry) => sum + entry.size, 0);

  if (totalBytes > MAX_BACKUP_BYTES) {
    return new Response(
      "Backuppen er for stor til at kunne downloades. Kontakt serveradministratoren.",
      {
        status: 413,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const zip = new JSZip();
  for (const entry of entries) {
    // Stream hver fil ind i zippen, så hele backuppen ikke ligger i hukommelsen.
    zip.file(entry.zipPath, createReadStream(entry.full));
  }

  // lille readme i zippen
  zip.file(
    "README.txt",
    `Backup fra MLH-sevi - ${new Date().toISOString()}\nIndeholder data/ (JSON, .corrupt og .tmp undtagen sessions.json og throttles.json) og uploads/ (billeder).\nPak ud og laeg filerne tilbage i samme mapper for at gendanne.\n`
  );

  const nodeStream = zip.generateNodeStream({
    type: "nodebuffer",
    streamFiles: true,
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  const webStream = Readable.toWeb(
    nodeStream as unknown as Readable
  ) as unknown as ReadableStream<Uint8Array>;
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return new Response(webStream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="mlh-sevi-backup-${stamp}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}

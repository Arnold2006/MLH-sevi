"use client";

import { useRef, useState } from "react";
import { DownloadIcon } from "@/components/icons";

function backupFilename(disposition: string | null) {
  const match = disposition?.match(/filename="([^"]+)"/);
  return match?.[1] ?? "mlh-sevi-backup.zip";
}

export default function BackupDownloadButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);

  async function handleDownload() {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/backup", { cache: "no-store" });
      if (res.status === 429) {
        throw new Error("For mange backups lige nu. Prøv igen om lidt.");
      }
      if (res.status === 413) {
        throw new Error("Backuppen er for stor til at kunne downloades.");
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = backupFilename(res.headers.get("Content-Disposition"));
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setError(
        err instanceof Error && !err.message.startsWith("HTTP ")
          ? err.message
          : "Kunne ikke hente backuppen. Prøv igen."
      );
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleDownload}
        aria-busy={loading}
        className={`btn bg-green-700 text-white hover:bg-green-800 ${
          loading ? "cursor-wait hover:bg-green-700" : ""
        }`}
      >
        {loading ? (
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
          />
        ) : (
          <DownloadIcon className="h-4 w-4" />
        )}
        Download backup.zip
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {loading ? "Laver backup…" : ""}
      </span>
      {error ? (
        <span role="alert" className="self-center text-xs font-medium text-red-600">
          {error}
        </span>
      ) : null}
    </>
  );
}

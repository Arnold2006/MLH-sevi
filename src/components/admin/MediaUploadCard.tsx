"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteOrphanMedia } from "@/app/admin/actions";
import { TrashIcon, UploadIcon } from "@/components/icons";
import type { MediaFolder } from "@/lib/types";
import ConfirmButton from "./ConfirmButton";
import FolderSelect from "./FolderSelect";

interface UploadResponse {
  ok?: boolean;
  error?: string;
  uploaded?: number;
  paths?: string[];
}

export default function MediaUploadCard({
  folders,
  uploadFolderId,
  onUploadFolderChange,
  orphanCount,
}: {
  folders: MediaFolder[];
  uploadFolderId: string;
  onUploadFolderChange: (folderId: string) => void;
  orphanCount: number;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startUpload] = useTransition();
  const activeUploadFolderId = folders.some((f) => f.id === uploadFolderId)
    ? uploadFolderId
    : "";

  function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = formRef.current;
    if (!form) return;
    const input = form.querySelector<HTMLInputElement>('input[type="file"]');
    const chosen = input?.files ? Array.from(input.files) : [];
    if (chosen.length === 0) {
      setError("Vælg mindst ét billede.");
      setNotice(null);
      return;
    }
    const fd = new FormData(form);
    setError(null);
    setNotice(null);

    startUpload(async () => {
      try {
        const res = await fetch("/api/admin/media/upload", {
          method: "POST",
          body: fd,
        });
        let data: UploadResponse = {};
        try {
          data = (await res.json()) as UploadResponse;
        } catch {}
        if (!res.ok || data.error) {
          setError(data.error || "Upload mislykkedes. Prøv igen.");
          return;
        }
        const count = data.uploaded ?? data.paths?.length ?? chosen.length;
        setNotice(`${count} billede${count === 1 ? "" : "r"} uploadet.`);
        if (input) input.value = "";
        router.refresh();
      } catch {
        setError("Upload mislykkedes. Tjek forbindelsen og prøv igen.");
      }
    });
  }

  return (
    <div className="card p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <UploadIcon className="h-4 w-4 text-amber-600" /> Upload flere billeder
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Vælg op til 20 ad gangen — billederne gemmes direkte i Mediebiblioteket og skaleres automatisk til max. 2048 px på længste led samt 1280, 800 og 480 px til hjemmesiden. Vælg en mappe til upload, eller lad dem ligge under Uden mappe. Billederne kan herefter vælges i Indstillinger eller under Ydelser.
      </p>
      <form ref={formRef} onSubmit={handleUpload} className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[16rem] flex-1">
          <label htmlFor="media-files" className="label text-xs">
            Vælg billeder
          </label>
          <input
            id="media-files"
            name="files"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            required
            disabled={pending}
            className="block w-full cursor-pointer rounded-lg border border-slate-300 text-sm file:mr-3 file:cursor-pointer file:rounded-l-lg file:border-0 file:bg-slate-100 file:px-4 file:py-2.5 file:text-sm file:font-semibold hover:file:bg-slate-200 disabled:opacity-60"
          />
        </div>
        {folders.length > 0 ? (
          <div className="w-full sm:w-52">
            <label htmlFor="upload-folder" className="label text-xs">
              Upload til mappe
            </label>
            <FolderSelect
              id="upload-folder"
              name="folderId"
              folders={folders}
              value={activeUploadFolderId}
              onChange={onUploadFolderChange}
              disabled={pending}
              className="input"
            />
          </div>
        ) : null}
        <button type="submit" disabled={pending} className="btn btn-primary btn-sm">
          {pending ? "Uploader…" : "Upload til Medier"}
        </button>
      </form>
      {error ? (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200 ring-inset">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-xs font-medium text-green-700 ring-1 ring-green-200 ring-inset">
          {notice}
        </p>
      ) : null}
      {orphanCount > 0 ? (
        <form action={deleteOrphanMedia} className="mt-4 border-t border-slate-100 pt-4">
          <ConfirmButton
            message={`Slette alle ${orphanCount} forældreløse filer? Dette kan ikke fortrydes.`}
            className="btn btn-danger btn-sm inline-flex items-center gap-1.5"
          >
            <TrashIcon className="h-3.5 w-3.5" /> Slet alle forældreløse ({orphanCount})
          </ConfirmButton>
        </form>
      ) : null}
    </div>
  );
}

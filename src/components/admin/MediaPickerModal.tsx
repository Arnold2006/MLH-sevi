"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { MediaFolder, MediaPickerFile } from "@/lib/types";
import { UploadIcon, XIcon } from "@/components/icons";
import FolderSelect from "./FolderSelect";
import MediaPicker from "./MediaPicker";

export default function MediaPickerModal({
  files,
  folders = [],
  max,
  selected,
  onSelect,
  onClose,
}: {
  files: MediaPickerFile[];
  folders?: MediaFolder[];
  max: number;
  selected: string[];
  onSelect: (paths: string[]) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const titleId = useId();
  const fileInputId = useId();
  const folderSelectId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const onCloseRef = useRef(onClose);
  const uploadingRef = useRef(false);
  const single = max === 1;

  const [uploadedFiles, setUploadedFiles] = useState<MediaPickerFile[]>([]);
  const [pickerKey, setPickerKey] = useState(0);
  const [draft, setDraft] = useState<string[]>(() => selected.slice(0, max));
  const [uploadFolderId, setUploadFolderId] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploading, startUpload] = useTransition();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    uploadingRef.current = uploading;
  }, [uploading]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (uploadingRef.current) return;
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = [
          ...dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          ),
        ].filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first || document.activeElement === dialogRef.current)
        ) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, []);

  const knownPaths = new Set(files.map((f) => f.path));
  const libraryFiles = [
    ...uploadedFiles.filter((f) => !knownPaths.has(f.path)),
    ...files,
  ];
  const activeUploadFolderId = folders.some((f) => f.id === uploadFolderId)
    ? uploadFolderId
    : "";
  const selectedFolderName =
    folders.find((f) => f.id === activeUploadFolderId)?.name ?? "Uden mappe";

  function toggleDraft(path: string) {
    if (uploading) return;
    if (single) {
      onSelect([path]);
      onClose();
      return;
    }
    setDraft((prev) =>
      prev.includes(path)
        ? prev.filter((p) => p !== path)
        : prev.length < max
          ? [...prev, path]
          : prev
    );
  }

  function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (uploading) return;
    const input = formRef.current?.querySelector<HTMLInputElement>('input[type="file"]');
    const chosen = input?.files ? Array.from(input.files) : [];
    if (chosen.length === 0) {
      setUploadError("Vælg mindst ét billede.");
      return;
    }
    const fd = new FormData();
    for (const f of chosen) fd.append("files", f);
    if (activeUploadFolderId) fd.append("folderId", activeUploadFolderId);
    setUploadError(null);
    setUploadNotice(null);

    startUpload(async () => {
      try {
        const resp = await fetch("/api/admin/media/upload", {
          method: "POST",
          body: fd,
        });
        let res: {
          ok?: boolean;
          error?: string;
          uploaded?: number;
          paths?: string[];
        } = {};
        try {
          res = (await resp.json()) as typeof res;
        } catch {}
        if (!resp.ok || res.error) {
          setUploadError(res.error || "Upload mislykkedes. Tjek forbindelsen og prøv igen.");
          return;
        }
        const paths = res.paths ?? [];
        if (paths.length > 0) {
          const uploaded: MediaPickerFile[] = paths.map((path) => ({
            filename: path.split("/").pop() ?? path,
            path,
            used: false,
            folderId: activeUploadFolderId || null,
          }));
          setUploadedFiles((prev) => [...uploaded, ...prev]);
        }
        const count = res.uploaded ?? paths.length;
        setUploadNotice(
          `${count} billede${count === 1 ? "" : "r"} uploadet til "${selectedFolderName}". Vælg ${
            count === 1 ? "billedet" : "billederne"
          } nedenfor.`
        );
        setPickerKey((k) => k + 1);
        if (input) input.value = "";
        router.refresh();
      } catch {
        setUploadError("Upload mislykkedes. Tjek forbindelsen og prøv igen.");
      }
    });
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !uploading) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-bold text-slate-900">
              {single ? "Vælg billede fra Mediebiblioteket" : "Vælg billeder fra Mediebiblioteket"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {single
                ? "Upload eller vælg et billede fra Mediebiblioteket."
                : `Upload eller vælg op til ${max} billeder fra Mediebiblioteket.`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href="/admin/media"
              target="_blank"
              rel="noreferrer"
              className="text-xs font-medium text-amber-600 underline hover:text-amber-700"
            >
              Åbn Mediebibliotek
            </a>
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              aria-label="Luk Mediebibliotek"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <XIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <UploadIcon className="h-4 w-4 text-amber-600" />
              Upload nye billeder til Mediebiblioteket
            </p>
            <p className="mt-1 text-xs text-slate-500">
              JPG, PNG, WebP eller GIF · op til 6 MB pr. billede · maks. 20 ad gangen. Billederne skaleres automatisk til max. 2048 px på længste led samt 1280, 800 og 480 px til hjemmesiden.
            </p>
            <form
              ref={formRef}
              onSubmit={handleUpload}
              className="mt-3 flex flex-wrap items-end gap-2"
            >
              <div className="min-w-[14rem] flex-1">
                <label htmlFor={fileInputId} className="sr-only">
                  Vælg billeder
                </label>
                <input
                  id={fileInputId}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  required
                  disabled={uploading}
                  className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white text-sm file:mr-3 file:cursor-pointer file:rounded-l-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold hover:file:bg-slate-200 disabled:opacity-60"
                />
              </div>
              {folders.length > 0 ? (
                <div className="w-full sm:w-44">
                  <label htmlFor={folderSelectId} className="sr-only">
                    Upload til mappe
                  </label>
                  <FolderSelect
                    id={folderSelectId}
                    folders={folders}
                    value={activeUploadFolderId}
                    onChange={setUploadFolderId}
                    disabled={uploading}
                    className="input py-1.5 text-xs"
                  />
                </div>
              ) : null}
              <button type="submit" disabled={uploading} className="btn btn-primary btn-sm">
                {uploading ? "Uploader…" : "Upload"}
              </button>
            </form>
            {uploadError ? (
              <p
                role="alert"
                className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200 ring-inset"
              >
                {uploadError}
              </p>
            ) : null}
            {uploadNotice ? (
              <p
                role="status"
                className="mt-2 rounded-md bg-green-50 px-3 py-2 text-xs font-medium text-green-700 ring-1 ring-green-200 ring-inset"
              >
                {uploadNotice}
              </p>
            ) : null}
          </div>

          <div
            aria-busy={uploading || undefined}
            className={uploading ? "pointer-events-none opacity-60" : ""}
          >
            <MediaPicker
              key={pickerKey}
              files={libraryFiles}
              folders={folders}
              max={max}
              selected={single ? selected : draft}
              onToggle={toggleDraft}
              emptyLabel="Ingen billeder i Mediebiblioteket endnu — upload et nyt billede ovenfor."
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <p className="text-xs text-slate-500">
            {single
              ? "Billedet bruges, når du gemmer formularen."
              : `${draft.length}/${max} valgt · husk at gemme formularen bagefter.`}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              className="btn btn-outline btn-sm"
            >
              Annuller
            </button>
            {!single ? (
              <button
                type="button"
                disabled={uploading || (draft.length === 0 && selected.length === 0)}
                onClick={() => {
                  onSelect(draft);
                  onClose();
                }}
                className="btn btn-primary btn-sm"
              >
                {draft.length > 0
                  ? `Vælg ${draft.length} billede${draft.length === 1 ? "" : "r"}`
                  : selected.length > 0
                    ? "Ryd valg"
                    : "Vælg billeder"}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

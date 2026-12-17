"use client";

import { deleteMedia } from "@/app/admin/actions";
import { TrashIcon } from "@/components/icons";
import type { MediaFolder, MediaItem } from "@/lib/types";
import ConfirmButton from "./ConfirmButton";
import FolderSelect from "./FolderSelect";

function fmtSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MediaCard({
  file: f,
  folder,
  folders,
  hasFolders,
  activeFolder,
  isSelected,
  fileBusy,
  copied,
  onToggleSelected,
  onRemoveSelected,
  onCopy,
  onMoveOne,
}: {
  file: MediaItem;
  folder: MediaFolder | null;
  folders: MediaFolder[];
  hasFolders: boolean;
  activeFolder: string;
  isSelected: boolean;
  fileBusy: boolean;
  copied: boolean;
  onToggleSelected: (path: string) => void;
  onRemoveSelected: (path: string) => void;
  onCopy: (path: string) => void;
  onMoveOne: (
    e: React.FormEvent<HTMLFormElement>,
    path: string,
    filename: string
  ) => void;
}) {
  return (
    <div className={`card overflow-hidden ${isSelected ? "ring-2 ring-amber-500" : ""}`}>
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={f.path} alt={f.filename} loading="lazy" className="aspect-[4/3] w-full object-cover" />
        {hasFolders ? (
          <label
            className="absolute top-2 left-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md bg-white/90 shadow-sm ring-1 ring-slate-200"
            title={isSelected ? "Fravælg billede" : "Vælg billede"}
          >
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => onToggleSelected(f.path)}
              aria-label={`Vælg ${f.filename}`}
              className="h-4 w-4 cursor-pointer accent-amber-500"
            />
          </label>
        ) : null}
        {folder && activeFolder === "all" ? (
          <span className="absolute bottom-2 left-2 max-w-[75%] truncate rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white">
            {folder.name}
          </span>
        ) : null}
      </div>
      <div className="space-y-1 p-3">
        <p className="truncate text-xs font-medium text-slate-900" title={f.filename}>{f.filename}</p>
        <p className="text-[11px] text-slate-400">{fmtSize(f.size)} · {new Date(f.mtime).toLocaleDateString("da-DK")} · <span className={f.used ? "text-green-600" : "text-amber-600"}>{f.used ? "I brug" : "Forældreløs"}</span></p>
        <p className="truncate text-[11px] text-slate-400" title={f.path}>{f.path}</p>
        {hasFolders ? (
          <form
            onSubmit={(e) => onMoveOne(e, f.path, f.filename)}
            className="flex items-center gap-1.5 pt-1"
          >
            <input type="hidden" name="paths" value={f.path} />
            <FolderSelect
              key={f.folderId ?? "root"}
              name="folderId"
              folders={folders}
              defaultValue={f.folderId ?? ""}
              ariaLabel={`Flyt ${f.filename} til mappe`}
              disabled={fileBusy}
              className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={fileBusy}
              aria-label={`Flyt ${f.filename}`}
              className="btn btn-outline btn-sm px-2.5"
            >
              Flyt
            </button>
          </form>
        ) : null}
        <div className="flex gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => onCopy(f.path)}
            className="btn btn-outline btn-sm min-w-0 flex-1 justify-center"
          >
            {copied ? "Kopieret!" : "Kopiér sti"}
          </button>
          <form action={deleteMedia} onSubmit={() => onRemoveSelected(f.path)}>
            <input type="hidden" name="path" value={f.path} />
            {f.used ? (
              <button type="button" disabled className="btn btn-danger btn-sm px-2 opacity-40" title="Kan ikke slette — filen er i brug">
                <TrashIcon className="h-3.5 w-3.5" />
              </button>
            ) : (
              <ConfirmButton message={`Slette "${f.filename}"?`} className="btn btn-danger btn-sm px-2">
                <TrashIcon className="h-3.5 w-3.5" />
              </ConfirmButton>
            )}
          </form>
        </div>
        {f.used ? <p className="text-[11px] text-slate-400">Fjern brugen i Indstillinger eller Ydelser før sletning.</p> : null}
      </div>
    </div>
  );
}

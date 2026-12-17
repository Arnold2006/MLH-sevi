"use client";

import { useId, useState } from "react";
import {
  countFilesByFolder,
  folderNames,
  resolveActiveFolder,
  resolveFileFolderId,
} from "@/lib/media-folders-shared";
import type { MediaFolder, MediaPickerFile } from "@/lib/types";
import FolderSelect from "./FolderSelect";

export default function MediaPicker({
  files,
  folders = [],
  max,
  selected,
  onToggle,
  emptyLabel = "Ingen billeder i Mediebiblioteket endnu — upload et nyt billede.",
}: {
  files: MediaPickerFile[];
  folders?: MediaFolder[];
  max: number;
  selected: string[];
  onToggle: (path: string) => void;
  emptyLabel?: string;
}) {
  const [filter, setFilter] = useState<"alle" | "ledig" | "valgt">("alle");
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const folderSelectId = useId();

  const folderIds = new Set(folders.map((f) => f.id));
  const names = folderNames(folders);
  const { counts, rootCount } = countFilesByFolder(files, folderIds);
  const activeFolderFilter = resolveActiveFolder(folderFilter, folderIds);

  const inFolder = files.filter((f) => {
    const folderId = resolveFileFolderId(f.folderId, folderIds);
    if (activeFolderFilter === "all") return true;
    if (activeFolderFilter === "root") return folderId === null;
    return folderId === activeFolderFilter;
  });
  const single = max === 1;
  const visible = single
    ? inFolder
    : inFolder.filter((f) => {
        if (filter === "valgt") return selected.includes(f.path);
        if (filter === "ledig") return !selected.includes(f.path);
        return true;
      });

  if (files.length === 0) return <p className="text-sm text-slate-500">{emptyLabel}</p>;

  const selectedInFolder = inFolder.filter((f) => selected.includes(f.path)).length;
  const showFolderBadge = folders.length > 0 && activeFolderFilter === "all";

  return (
    <div>
      {folders.length > 0 ? (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <label htmlFor={folderSelectId} className="text-xs font-medium text-slate-600">
            Mappe
          </label>
          <FolderSelect
            id={folderSelectId}
            folders={folders}
            value={activeFolderFilter}
            onChange={setFolderFilter}
            includeAll
            allLabel={`Alle mapper (${files.length})`}
            rootLabel={`Uden mappe (${rootCount})`}
            getFolderLabel={(folder) => `${folder.name} (${counts.get(folder.id) ?? 0})`}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
          />
        </div>
      ) : null}
      {single ? (
        <div className="mb-2 flex items-center justify-end">
          <span className="text-xs text-slate-400">
            {selected.length > 0
              ? "Klik på et billede for at skifte"
              : "Klik på et billede for at vælge"}
          </span>
        </div>
      ) : (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {(["alle", "ledig", "valgt"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setFilter(v)}
              className={`rounded-full px-3 py-1 text-xs ${filter === v ? "bg-slate-900 text-white" : "bg-white ring-1 ring-slate-200"}`}
            >
              {v === "alle"
                ? `Alle (${inFolder.length})`
                : v === "valgt"
                  ? `Valgt (${selectedInFolder})`
                  : `Ledige (${inFolder.length - selectedInFolder})`}
            </button>
          ))}
          <span className="ml-auto text-xs text-slate-400">{selected.length}/{max} valgt</span>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {visible.map((f) => {
          const active = selected.includes(f.path);
          const disabled = !single && !active && selected.length >= max;
          const folderId = resolveFileFolderId(f.folderId, folderIds);
          const folderName = showFolderBadge && folderId ? names.get(folderId) : null;
          return (
            <button
              key={f.path}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onToggle(f.path)}
              className={`relative overflow-hidden rounded-lg border-2 ${active ? "border-amber-500 ring-2 ring-amber-500/20" : "border-slate-200"} ${disabled ? "opacity-40" : ""}`}
              title={f.filename}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.path} alt={f.filename} loading="lazy" className="aspect-square w-full object-cover" />
              {active ? <span className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white">{selected.indexOf(f.path) + 1}</span> : null}
              {folderName ? (
                <span className="absolute top-1 left-1 max-w-[70%] truncate rounded bg-black/60 px-1 py-0.5 text-[9px] text-white">
                  {folderName}
                </span>
              ) : null}
              {f.used ? <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 py-0.5 text-[9px] text-white">I brug</span> : null}
            </button>
          );
        })}
      </div>
      {visible.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500">
          {activeFolderFilter !== "all" && inFolder.length === 0
            ? "Ingen billeder i denne mappe."
            : "Ingen billeder i denne visning."}
        </p>
      ) : null}
    </div>
  );
}

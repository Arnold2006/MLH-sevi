"use client";

import { useState, useTransition } from "react";
import { moveMedia } from "@/app/admin/actions";
import { billeder, countFilesByFolder, resolveActiveFolder, resolveFileFolderId } from "@/lib/media-folders-shared";
import type { MediaFolder, MediaItem } from "@/lib/types";
import MediaCard from "./MediaCard";
import MediaFolderPanel from "./MediaFolderPanel";
import MediaSelectionBar from "./MediaSelectionBar";
import MediaUploadCard from "./MediaUploadCard";

const MOVE_ERROR = "Billedet kunne ikke flyttes. Tjek forbindelsen og prøv igen.";

export default function MediaManagerClient({
  files,
  folders,
}: {
  files: MediaItem[];
  folders: MediaFolder[];
}) {
  const [filter, setFilter] = useState<"alle" | "brugt" | "forældreløs">("alle");
  const [copied, setCopied] = useState<string | null>(null);

  const [selectedFolder, setSelectedFolder] = useState<string>("all");
  const [uploadFolderId, setUploadFolderId] = useState<string>("");
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [moveTarget, setMoveTarget] = useState<string>("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileNotice, setFileNotice] = useState<string | null>(null);
  const [fileBusy, startFileTransition] = useTransition();

  const folderById = new Map(folders.map((f) => [f.id, f]));
  const folderIds = new Set(folderById.keys());
  const normalizedFiles: MediaItem[] = files.map((f) => ({
    ...f,
    folderId: resolveFileFolderId(f.folderId, folderIds),
  }));
  const { counts: folderCounts, rootCount } = countFilesByFolder(
    normalizedFiles,
    folderIds
  );

  const activeFolder = resolveActiveFolder(selectedFolder, folderIds);
  const activeFolderLabel =
    activeFolder === "all"
      ? "Alle billeder"
      : activeFolder === "root"
        ? "Uden mappe"
        : folderById.get(activeFolder)?.name ?? "Alle billeder";
  const activeUploadFolderId = folderIds.has(uploadFolderId) ? uploadFolderId : "";
  const activeMoveTarget =
    moveTarget === "" || folderIds.has(moveTarget) ? moveTarget : "";

  const orphans = normalizedFiles.filter((f) => !f.used);
  const visible = normalizedFiles.filter((f) => {
    if (activeFolder === "root" && f.folderId !== null) return false;
    if (
      activeFolder !== "all" &&
      activeFolder !== "root" &&
      f.folderId !== activeFolder
    ) {
      return false;
    }
    if (filter === "brugt") return f.used;
    if (filter === "forældreløs") return !f.used;
    return true;
  });

  const existingSelected = normalizedFiles.filter((f) =>
    selectedPaths.has(f.path)
  );
  const selectedCount = existingSelected.length;
  const allVisibleSelected =
    visible.length > 0 && visible.every((f) => selectedPaths.has(f.path));
  const hasFolders = folders.length > 0;

  function selectFolder(id: string) {
    setSelectedFolder(id);
    setSelectedPaths(new Set());
    setMoveTarget("");
    setUploadFolderId(id === "all" || id === "root" ? "" : id);
    setFileError(null);
    setFileNotice(null);
  }

  function handleFolderCreated(folderId: string) {
    setSelectedFolder(folderId);
    setUploadFolderId(folderId);
    setMoveTarget("");
    setSelectedPaths(new Set());
    setFileError(null);
    setFileNotice(null);
  }

  function handleFolderDeleted(folderId: string) {
    if (selectedFolder === folderId) {
      setSelectedFolder("all");
      setMoveTarget("");
    }
    if (uploadFolderId === folderId) setUploadFolderId("");
    if (moveTarget === folderId) setMoveTarget("");
    setSelectedPaths(new Set());
    setFileError(null);
    setFileNotice(null);
  }

  function toggleSelected(path: string) {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function removeSelected(path: string) {
    setSelectedPaths((prev) => {
      if (!prev.has(path)) return prev;
      const next = new Set(prev);
      next.delete(path);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const f of visible) next.delete(f.path);
      } else {
        for (const f of visible) next.add(f.path);
      }
      return next;
    });
  }

  function handleMoveSelected(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (fileBusy || selectedCount === 0) return;
    const paths = existingSelected.map((f) => f.path);
    const fd = new FormData();
    fd.set("folderId", activeMoveTarget);
    for (const p of paths) fd.append("paths", p);
    setFileError(null);
    setFileNotice(null);
    startFileTransition(async () => {
      try {
        const res = await moveMedia(fd);
        if (res.error) {
          setFileError(res.error);
          return;
        }
        setSelectedPaths(new Set());
        const targetName = activeMoveTarget
          ? folderById.get(activeMoveTarget)?.name ?? "mappen"
          : "Uden mappe";
        setFileNotice(`${billeder(paths.length)} flyttet til "${targetName}".`);
      } catch {
        setFileError(MOVE_ERROR);
      }
    });
  }

  function handleMoveOne(
    e: React.FormEvent<HTMLFormElement>,
    path: string,
    filename: string
  ) {
    e.preventDefault();
    if (fileBusy) return;
    const fd = new FormData(e.currentTarget);
    const target = String(fd.get("folderId") ?? "");
    if (target && !folderIds.has(target)) return;
    setFileError(null);
    setFileNotice(null);
    startFileTransition(async () => {
      try {
        const res = await moveMedia(fd);
        if (res.error) {
          setFileError(res.error);
          return;
        }
        removeSelected(path);
        const targetName = target
          ? folderById.get(target)?.name ?? "mappen"
          : "Uden mappe";
        setFileNotice(
          `"${filename}" er flyttet til ${
            target ? `"${targetName}"` : targetName
          }.`
        );
      } catch {
        setFileError(MOVE_ERROR);
      }
    });
  }

  async function handleCopy(path: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(path);
      } else {
        const ta = document.createElement("textarea");
        ta.value = path;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        if (!ok) throw new Error("copy failed");
      }
      setCopied(path);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setFileError("Kunne ikke kopiere stien. Markér og kopiér manuelt.");
    }
  }

  let emptyMessage = "Ingen filer i denne visning.";
  if (normalizedFiles.length === 0) {
    emptyMessage = "Ingen billeder endnu — upload det første billede ovenfor.";
  } else if (filter === "forældreløs") {
    emptyMessage = "Ingen forældreløse filer i denne visning — godt klaret.";
  } else if (activeFolder === "root" && rootCount === 0) {
    emptyMessage = "Alle billeder ligger i mapper.";
  } else if (
    activeFolder !== "all" &&
    activeFolder !== "root" &&
    (folderCounts.get(activeFolder) ?? 0) === 0
  ) {
    emptyMessage = `Mappen "${
      folderById.get(activeFolder)?.name ?? ""
    }" er tom. Upload direkte til mappen, eller flyt billeder hertil.`;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        <div className="card p-4 text-center">
          <p className="text-2xl font-extrabold text-slate-900">{normalizedFiles.length}</p>
          <p className="text-xs text-slate-500">Filer i alt</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-extrabold text-green-700">{normalizedFiles.length - orphans.length}</p>
          <p className="text-xs text-slate-500">I brug</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-extrabold text-amber-600">{orphans.length}</p>
          <p className="text-xs text-slate-500">Forældreløse</p>
        </div>
      </div>

      <MediaUploadCard
        folders={folders}
        uploadFolderId={activeUploadFolderId}
        onUploadFolderChange={setUploadFolderId}
        orphanCount={orphans.length}
      />

      <MediaFolderPanel
        folders={folders}
        folderCounts={folderCounts}
        totalCount={normalizedFiles.length}
        rootCount={rootCount}
        activeFolder={activeFolder}
        onSelectFolder={selectFolder}
        onFolderCreated={handleFolderCreated}
        onFolderDeleted={handleFolderDeleted}
      />

      <div className="flex flex-wrap items-center gap-2">
        {(["alle", "brugt", "forældreløs"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-4 py-1.5 text-xs font-medium ${filter === f ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
          >
            {f === "alle" ? `Alle (${normalizedFiles.length})` : f === "brugt" ? `I brug (${normalizedFiles.length - orphans.length})` : `Forældreløse (${orphans.length})`}
          </button>
        ))}
        <span className="ml-auto text-xs text-slate-400">
          {activeFolderLabel} · viser {visible.length} af {normalizedFiles.length} billeder
        </span>
      </div>

      {hasFolders ? (
        <MediaSelectionBar
          folders={folders}
          visibleCount={visible.length}
          selectedCount={selectedCount}
          allVisibleSelected={allVisibleSelected}
          moveTarget={activeMoveTarget}
          onMoveTargetChange={setMoveTarget}
          onToggleSelectAll={toggleSelectAllVisible}
          onSubmit={handleMoveSelected}
          busy={fileBusy}
        />
      ) : null}

      {fileError ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200 ring-inset">
          {fileError}
        </p>
      ) : null}
      {fileNotice ? (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-xs font-medium text-green-700 ring-1 ring-green-200 ring-inset">
          {fileNotice}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <p className="card p-10 text-center text-sm text-slate-500">
          {emptyMessage}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((f) => (
            <MediaCard
              key={f.path}
              file={f}
              folder={f.folderId ? folderById.get(f.folderId) ?? null : null}
              folders={folders}
              hasFolders={hasFolders}
              activeFolder={activeFolder}
              isSelected={selectedPaths.has(f.path)}
              fileBusy={fileBusy}
              copied={copied === f.path}
              onToggleSelected={toggleSelected}
              onRemoveSelected={removeSelected}
              onCopy={handleCopy}
              onMoveOne={handleMoveOne}
            />
          ))}
        </div>
      )}
    </div>
  );
}

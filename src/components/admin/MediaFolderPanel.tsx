"use client";

import { useState, useTransition } from "react";
import {
  createMediaFolder,
  deleteMediaFolder,
  renameMediaFolder,
} from "@/app/admin/actions";
import { FolderIcon, ImageIcon, PlusIcon } from "@/components/icons";
import { MAX_MEDIA_FOLDER_NAME } from "@/lib/constants";
import { billeder } from "@/lib/media-folders-shared";
import type { MediaFolder } from "@/lib/types";

function folderButtonClass(active: boolean) {
  return `flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
    active
      ? "border-amber-300 bg-amber-50 text-amber-800"
      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
  }`;
}

const SAVE_ERROR =
  "Mappen kunne ikke gemmes. Tjek forbindelsen og prøv igen.";

export default function MediaFolderPanel({
  folders,
  folderCounts,
  totalCount,
  rootCount,
  activeFolder,
  onSelectFolder,
  onFolderCreated,
  onFolderDeleted,
}: {
  folders: MediaFolder[];
  folderCounts: Map<string, number>;
  totalCount: number;
  rootCount: number;
  activeFolder: string;
  onSelectFolder: (id: string) => void;
  onFolderCreated: (folderId: string) => void;
  onFolderDeleted: (folderId: string) => void;
}) {
  const [newFolderName, setNewFolderName] = useState("");
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editFolderName, setEditFolderName] = useState("");
  const [folderError, setFolderError] = useState<string | null>(null);
  const [folderNotice, setFolderNotice] = useState<string | null>(null);
  const [folderBusy, startFolderTransition] = useTransition();

  function handleSelect(id: string) {
    setFolderError(null);
    onSelectFolder(id);
  }

  function handleCreateFolder(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (folderBusy) return;
    const fd = new FormData();
    fd.set("name", newFolderName);
    setFolderError(null);
    setFolderNotice(null);
    startFolderTransition(async () => {
      try {
        const res = await createMediaFolder(fd);
        if (res.error) {
          setFolderError(res.error);
          return;
        }
        setNewFolderName("");
        setEditingFolderId(null);
        if (res.folderId) {
          onFolderCreated(res.folderId);
          setFolderNotice(
            `Mappen "${res.name}" er oprettet. Upload billeder til mappen, eller flyt billeder hertil.`
          );
        }
      } catch {
        setFolderError(SAVE_ERROR);
      }
    });
  }

  function startRenameFolder(folder: MediaFolder) {
    setEditingFolderId(folder.id);
    setEditFolderName(folder.name);
    setFolderError(null);
    setFolderNotice(null);
  }

  function handleRenameFolder(
    e: React.FormEvent<HTMLFormElement>,
    folderId: string
  ) {
    e.preventDefault();
    if (folderBusy) return;
    const fd = new FormData();
    fd.set("id", folderId);
    fd.set("name", editFolderName);
    setFolderError(null);
    setFolderNotice(null);
    startFolderTransition(async () => {
      try {
        const res = await renameMediaFolder(fd);
        if (res.error) {
          setFolderError(res.error);
          return;
        }
        setEditingFolderId(null);
        setFolderNotice(`Mappen hedder nu "${res.name}".`);
      } catch {
        setFolderError(SAVE_ERROR);
      }
    });
  }

  function handleDeleteFolder(folder: MediaFolder) {
    if (folderBusy) return;
    const count = folderCounts.get(folder.id) ?? 0;
    const message =
      count > 0
        ? `Slette mappen "${folder.name}"? ${billeder(count)} flyttes til Uden mappe og slettes ikke.`
        : `Slette den tomme mappe "${folder.name}"?`;
    if (!confirm(message)) return;
    const fd = new FormData();
    fd.set("id", folder.id);
    setFolderError(null);
    setFolderNotice(null);
    startFolderTransition(async () => {
      try {
        const res = await deleteMediaFolder(fd);
        if (res.error) {
          setFolderError(res.error);
          return;
        }
        if (editingFolderId === folder.id) setEditingFolderId(null);
        onFolderDeleted(folder.id);
        setFolderNotice(
          count > 0
            ? `Mappen "${folder.name}" er slettet. ${billeder(count)} ligger nu under Uden mappe.`
            : `Mappen "${folder.name}" er slettet.`
        );
      } catch {
        setFolderError(SAVE_ERROR);
      }
    });
  }

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <FolderIcon className="h-4 w-4 text-amber-600" /> Mapper
        </h2>
        <p className="text-xs text-slate-400">
          {folders.length === 0
            ? "Ingen mapper endnu"
            : `${folders.length} ${folders.length === 1 ? "mappe" : "mapper"}`}
        </p>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Del billederne ind i mapper. Billederne beholder deres sti, så de bliver ved med at virke på siden. Sletter du en mappe, flyttes billederne til Uden mappe — de slettes ikke.
      </p>

      {folderError ? (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200 ring-inset">
          {folderError}
        </p>
      ) : null}
      {folderNotice ? (
        <p role="status" className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-xs font-medium text-green-700 ring-1 ring-green-200 ring-inset">
          {folderNotice}
        </p>
      ) : null}

      <form onSubmit={handleCreateFolder} className="mt-4 flex flex-wrap gap-2">
        <label htmlFor="new-folder-name" className="sr-only">
          Navn på ny mappe
        </label>
        <input
          id="new-folder-name"
          value={newFolderName}
          onChange={(e) => setNewFolderName(e.target.value)}
          maxLength={MAX_MEDIA_FOLDER_NAME}
          placeholder="Navn på ny mappe, fx Badeværelser"
          disabled={folderBusy}
          className="input min-w-0 flex-1 sm:max-w-sm"
        />
        <button
          type="submit"
          disabled={folderBusy || newFolderName.trim().length === 0}
          className="btn btn-dark btn-sm"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          {folderBusy ? "Vent…" : "Opret mappe"}
        </button>
      </form>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => handleSelect("all")}
          aria-pressed={activeFolder === "all"}
          className={folderButtonClass(activeFolder === "all")}
        >
          <span className="flex items-center gap-2 font-medium">
            <ImageIcon
              className={`h-4 w-4 shrink-0 ${
                activeFolder === "all" ? "text-amber-600" : "text-slate-400"
              }`}
            />
            Alle billeder
          </span>
          <span className="text-xs tabular-nums text-slate-400">
            {totalCount}
          </span>
        </button>
        <button
          type="button"
          onClick={() => handleSelect("root")}
          aria-pressed={activeFolder === "root"}
          className={folderButtonClass(activeFolder === "root")}
        >
          <span className="flex items-center gap-2 font-medium">
            <FolderIcon
              className={`h-4 w-4 shrink-0 ${
                activeFolder === "root" ? "text-amber-600" : "text-slate-400"
              }`}
            />
            Uden mappe
          </span>
          <span className="text-xs tabular-nums text-slate-400">
            {rootCount}
          </span>
        </button>
      </div>

      {folders.length > 0 ? (
        <div className="mt-2 space-y-2">
          {folders.map((folder) => {
            const active = activeFolder === folder.id;
            const count = folderCounts.get(folder.id) ?? 0;
            if (editingFolderId === folder.id) {
              return (
                <form
                  key={folder.id}
                  onSubmit={(e) => handleRenameFolder(e, folder.id)}
                  className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2"
                >
                  <label htmlFor={`rename-folder-${folder.id}`} className="sr-only">
                    Nyt navn til {folder.name}
                  </label>
                  <input
                    id={`rename-folder-${folder.id}`}
                    value={editFolderName}
                    onChange={(e) => setEditFolderName(e.target.value)}
                    maxLength={MAX_MEDIA_FOLDER_NAME}
                    autoFocus
                    disabled={folderBusy}
                    className="input min-w-0 flex-1 px-2.5 py-1.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={folderBusy || editFolderName.trim().length === 0}
                    className="btn btn-primary btn-sm"
                  >
                    Gem
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFolderId(null);
                      setFolderError(null);
                    }}
                    disabled={folderBusy}
                    className="btn btn-outline btn-sm"
                  >
                    Annuller
                  </button>
                </form>
              );
            }
            return (
              <div
                key={folder.id}
                className={`flex items-center gap-1 rounded-lg border p-1 ${
                  active
                    ? "border-amber-300 bg-amber-50"
                    : "border-slate-200 bg-white"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelect(folder.id)}
                  aria-pressed={active}
                  className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm ${
                    active
                      ? "text-amber-800"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FolderIcon
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-amber-600" : "text-slate-400"
                      }`}
                    />
                    <span className="truncate font-medium" title={folder.name}>
                      {folder.name}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400">
                    {count}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => startRenameFolder(folder)}
                  disabled={folderBusy}
                  aria-label={`Omdøb mappen ${folder.name}`}
                  className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                >
                  Omdøb
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteFolder(folder)}
                  disabled={folderBusy}
                  aria-label={`Slet mappen ${folder.name}`}
                  className="rounded-md px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  Slet
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { billeder } from "@/lib/media-folders-shared";
import type { MediaFolder } from "@/lib/types";
import FolderSelect from "./FolderSelect";

export default function MediaSelectionBar({
  folders,
  visibleCount,
  selectedCount,
  allVisibleSelected,
  moveTarget,
  onMoveTargetChange,
  onToggleSelectAll,
  onSubmit,
  busy,
}: {
  folders: MediaFolder[];
  visibleCount: number;
  selectedCount: number;
  allVisibleSelected: boolean;
  moveTarget: string;
  onMoveTargetChange: (folderId: string) => void;
  onToggleSelectAll: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  busy: boolean;
}) {
  const activeMoveTarget = moveTarget === "" || folders.some((f) => f.id === moveTarget)
    ? moveTarget
    : "";

  return (
    <div className="card flex flex-wrap items-center gap-3 p-4">
      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
        <input
          type="checkbox"
          checked={allVisibleSelected}
          onChange={onToggleSelectAll}
          disabled={visibleCount === 0}
          className="h-4 w-4 accent-amber-500"
        />
        Vælg alle viste
      </label>
      <span className="text-xs text-slate-500">
        {selectedCount > 0
          ? `${billeder(selectedCount)} valgt`
          : "Sæt flueben ved billeder for at flytte flere samlet."}
      </span>
      <form onSubmit={onSubmit} className="ml-auto flex flex-wrap items-center gap-2">
        <label htmlFor="bulk-move-folder" className="text-xs font-medium text-slate-600">
          Flyt valgte til
        </label>
        <FolderSelect
          id="bulk-move-folder"
          folders={folders}
          value={activeMoveTarget}
          onChange={onMoveTargetChange}
          disabled={selectedCount === 0 || busy}
          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={selectedCount === 0 || busy}
          className="btn btn-primary btn-sm"
        >
          {busy ? "Flytter…" : "Flyt valgte"}
        </button>
      </form>
    </div>
  );
}

"use client";

import { useState } from "react";
import { MAX_SERVICE_GALLERY } from "@/lib/constants";
import type { MediaFolder, MediaPickerFile } from "@/lib/types";
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "@/components/icons";
import MediaPickerModal from "./MediaPickerModal";

export default function ServiceGalleryField({
  images,
  mediaFiles,
  folders,
}: {
  images: string[];
  mediaFiles: MediaPickerFile[];
  folders?: MediaFolder[];
}) {
  const [selected, setSelected] = useState<string[]>(images);
  const [open, setOpen] = useState(false);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);

  const toggle = (path: string) => {
    setOrderNotice(null);
    setSelected((prev) =>
      prev.includes(path)
        ? prev.filter((x) => x !== path)
        : prev.length < MAX_SERVICE_GALLERY
          ? [...prev, path]
          : prev
    );
  };

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= selected.length) return;
    setSelected((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setOrderNotice(`Billedet er flyttet til plads ${target + 1} af ${selected.length}.`);
  };

  return (
    <div>
      <span className="label">Billeder af udførte opgaver</span>
      <p className="mb-3 text-xs text-slate-500">
        Vælg op til {MAX_SERVICE_GALLERY} billeder i Mediebiblioteket. Du kan uploade nye billeder direkte i vinduet og flytte billederne tidligere eller senere med pilene. De vises i galleriet på ydelsens side i denne rækkefølge.
      </p>

      {selected.length > 0 ? (
        <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {selected.map((src, idx) => (
            <div
              key={src}
              className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" className="aspect-square w-full object-cover" />
              <button
                type="button"
                onClick={() => toggle(src)}
                aria-label={`Fjern billede ${idx + 1} fra galleriet`}
                className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow-sm hover:bg-red-700"
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
              <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => move(idx, -1)}
                  aria-disabled={idx === 0}
                  aria-label={`Flyt billede ${idx + 1} tidligere`}
                  title="Flyt tidligere"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white shadow-sm hover:bg-black/80 aria-disabled:cursor-not-allowed aria-disabled:opacity-30"
                >
                  <ChevronLeftIcon className="h-4 w-4" />
                </button>
                <span className="rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => move(idx, 1)}
                  aria-disabled={idx === selected.length - 1}
                  aria-label={`Flyt billede ${idx + 1} senere`}
                  title="Flyt senere"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white shadow-sm hover:bg-black/80 aria-disabled:cursor-not-allowed aria-disabled:opacity-30"
                >
                  <ChevronRightIcon className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mb-3 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-400">
          Ingen billeder valgt endnu.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn btn-outline btn-sm"
        >
          Vælg billeder
        </button>
        <span className="text-xs text-slate-400">
          {selected.length}/{MAX_SERVICE_GALLERY} valgt
        </span>
      </div>

      {open ? (
        <MediaPickerModal
          files={mediaFiles}
          folders={folders}
          max={MAX_SERVICE_GALLERY}
          selected={selected}
          onClose={() => setOpen(false)}
          onSelect={(paths) => {
            setOrderNotice(null);
            setSelected(paths.slice(0, MAX_SERVICE_GALLERY));
            setOpen(false);
          }}
        />
      ) : null}

      <span role="status" aria-live="polite" className="sr-only">
        {orderNotice}
      </span>

      {selected.map((path) => (
        <input key={path} type="hidden" name="gallery" value={path} />
      ))}
    </div>
  );
}

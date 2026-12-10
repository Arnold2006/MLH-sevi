"use client";

import { useState } from "react";
import Link from "next/link";
import { MAX_SERVICE_GALLERY } from "@/lib/constants";
import { XIcon } from "@/components/icons";
import MediaPicker from "./MediaPicker";

export default function ServiceGalleryField({
  images,
  mediaFiles,
}: {
  images: string[];
  mediaFiles: { path: string; filename: string; used?: boolean }[];
}) {
  const [selected, setSelected] = useState<string[]>(images);
  const [open, setOpen] = useState(false);

  const toggle = (path: string) => {
    setSelected((prev) =>
      prev.includes(path)
        ? prev.filter((x) => x !== path)
        : prev.length < MAX_SERVICE_GALLERY
          ? [...prev, path]
          : prev
    );
  };

  return (
    <div>
      <span className="label">Billeder af udførte opgaver</span>
      <p className="mb-3 text-xs text-slate-500">
        Vælg op til {MAX_SERVICE_GALLERY} billeder fra Mediebiblioteket. De vises i galleriet på ydelsens side.
      </p>

      {selected.length > 0 ? (
        <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {selected.map((src) => (
            <div
              key={src}
              className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" className="aspect-square w-full object-cover" />
              <button
                type="button"
                onClick={() => toggle(src)}
                aria-label="Fjern billede fra galleriet"
                className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow-sm hover:bg-red-700"
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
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
          onClick={() => setOpen((v) => !v)}
          className="btn btn-outline btn-sm"
        >
          {open ? "Luk bibliotek" : "Vælg billeder"}
        </button>
        <Link href="/admin/media" target="_blank" className="text-xs text-amber-600 underline">
          Åbn Mediebibliotek
        </Link>
        <span className="text-xs text-slate-400">
          {selected.length}/{MAX_SERVICE_GALLERY} valgt
        </span>
      </div>

      {open ? (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3">
          <MediaPicker
            files={mediaFiles}
            max={MAX_SERVICE_GALLERY}
            selected={selected}
            onToggle={toggle}
          />
        </div>
      ) : null}

      {selected.map((path) => (
        <input key={path} type="hidden" name="gallery" value={path} />
      ))}
    </div>
  );
}

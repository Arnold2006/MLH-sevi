"use client";

import { useRef, useState, useCallback, useEffect } from "react";
import { ImageIcon } from "@/components/icons";
import { HERO_FRAME_ASPECT, heroImageFitStyle } from "@/lib/image-variants";
import type { MediaFolder, MediaPickerFile } from "@/lib/types";
import MediaPickerModal from "./MediaPickerModal";

function parsePos(raw: string | undefined): [number, number] {
  const m = (raw || "").trim().match(/^(\d{1,3})%?\s+(\d{1,3})%?$/);
  if (!m) return [50, 50];
  const x = Math.max(0, Math.min(100, Number(m[1])));
  const y = Math.max(0, Math.min(100, Number(m[2])));
  return [x, y];
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export default function ImageField({
  name,
  label,
  value,
  positionName,
  positionValue,
  mediaFiles,
  folders,
  compact = false,
  initialAspectRatio,
}: {
  name: string;
  label: string;
  value: string;
  positionName?: string;
  positionValue?: string;
  mediaFiles?: MediaPickerFile[];
  folders?: MediaFolder[];
  compact?: boolean;
  initialAspectRatio?: number | null;
}) {
  const posName = positionName || `${name}Position`;
  const [path, setPath] = useState(value);
  const initialPos = parsePos(positionValue);
  const [pos, setPos] = useState<[number, number]>(initialPos);
  const [brokenPath, setBrokenPath] = useState<string | null>(null);
  const [heroRatio, setHeroRatio] = useState<{ path: string; ratio: number } | null>(
    name === "heroImage" &&
      !compact &&
      initialAspectRatio &&
      Number.isFinite(initialAspectRatio) &&
      initialAspectRatio > 0
      ? { path: value, ratio: initialAspectRatio }
      : null
  );
  const [dragging, setDragging] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const draggingRef = useRef(false);
  const activePointerId = useRef<number | null>(null);
  const cleanupWindowDragRef = useRef<(() => void) | null>(null);
  const files = mediaFiles ?? [];
  const folderList = folders ?? [];

  const posString = `${pos[0]}% ${pos[1]}%`;
  const broken = !!path && brokenPath === path;
  const isHero = name === "heroImage";
  const heroAr =
    heroRatio && heroRatio.path === path ? heroRatio.ratio : HERO_FRAME_ASPECT;
  const heroFillsFrame = Math.abs(heroAr - HERO_FRAME_ASPECT) < 0.01;

  const updateFromPointer = useCallback((clientX: number, clientY: number) => {
    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = clampPercent(((clientX - rect.left) / rect.width) * 100);
    const y = clampPercent(((clientY - rect.top) / rect.height) * 100);
    setPos([x, y]);
  }, []);

  const stopDragging = useCallback((pointerId?: number) => {
    if (pointerId !== undefined && activePointerId.current !== pointerId) return;
    activePointerId.current = null;
    draggingRef.current = false;
    setDragging(false);
    cleanupWindowDragRef.current?.();
    cleanupWindowDragRef.current = null;
  }, []);

  useEffect(
    () => () => {
      cleanupWindowDragRef.current?.();
      cleanupWindowDragRef.current = null;
    },
    []
  );

  // Billedet kan være færdigindlæst før React hydrerer (SSR), så "load" ikke fanges.
  // Mål derfor det allerede indlæste billede, så Hero-rammen får det rigtige forhold.
  useEffect(() => {
    if (!isHero || compact) return;
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setHeroRatio({ path, ratio: img.naturalWidth / img.naturalHeight });
    }
  }, [path, isHero, compact]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (compact) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (activePointerId.current !== null && activePointerId.current !== e.pointerId) return;
    const box = boxRef.current;
    if (!box) return;
    e.preventDefault();
    draggingRef.current = true;
    activePointerId.current = e.pointerId;
    setDragging(true);
    updateFromPointer(e.clientX, e.clientY);

    let captured = false;
    try {
      box.setPointerCapture(e.pointerId);
      captured = box.hasPointerCapture(e.pointerId);
    } catch {}
    if (!captured) {
      // Fallback hvis pointer capture ikke virker: følg pointeren på hele vinduet.
      cleanupWindowDragRef.current?.();
      const pointerId = e.pointerId;
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId || !draggingRef.current) return;
        ev.preventDefault();
        updateFromPointer(ev.clientX, ev.clientY);
      };
      const onEnd = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) stopDragging(pointerId);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd);
      window.addEventListener("pointercancel", onEnd);
      cleanupWindowDragRef.current = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onEnd);
        window.removeEventListener("pointercancel", onEnd);
      };
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateFromPointer(e.clientX, e.clientY);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    const box = boxRef.current;
    if (box) {
      try {
        if (box.hasPointerCapture(e.pointerId)) {
          box.releasePointerCapture(e.pointerId);
        }
      } catch {}
    }
    stopDragging(e.pointerId);
  };

  const onLostPointerCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current === e.pointerId) stopDragging(e.pointerId);
  };

  return (
    <div>
      <span className="label">{label}</span>
      <input type="hidden" name={name} value={path} />
      {!compact ? <input type="hidden" name={posName} value={posString} /> : null}

      {path ? (
        <div
          ref={boxRef}
          onPointerDown={compact ? undefined : onPointerDown}
          onPointerMove={compact ? undefined : onPointerMove}
          onPointerUp={compact ? undefined : onPointerUp}
          onPointerCancel={compact ? undefined : onPointerUp}
          onLostPointerCapture={compact ? undefined : onLostPointerCapture}
          onDragStart={compact ? undefined : (e) => e.preventDefault()}
          className={`relative mb-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${
            compact
              ? "aspect-[4/3] w-40"
              : isHero
                ? `aspect-[4/3] w-full max-w-[480px] [container-type:size] select-none touch-none ${
                    dragging ? "cursor-grabbing ring-2 ring-amber-400" : "cursor-grab"
                  }`
                : `select-none touch-none ${
                    dragging ? "cursor-grabbing ring-2 ring-amber-400" : "cursor-grab"
                  }`
          }`}
          style={
            compact || isHero
              ? undefined
              : { aspectRatio: "4 / 5", maxHeight: 360 }
          }
          title={compact ? undefined : "Træk i billedet for at flytte fokuspunktet"}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={path}
            alt="Forhåndsvisning"
            className={
              isHero && !compact
                ? "pointer-events-none absolute max-h-full max-w-full rounded-lg object-contain shadow-md ring-1 ring-slate-200/70"
                : "pointer-events-none absolute inset-0 h-full w-full object-cover"
            }
            style={
              isHero && !compact
                ? {
                    left: `${pos[0]}%`,
                    top: `${pos[1]}%`,
                    transform: `translate(-${pos[0]}%, -${pos[1]}%)`,
                    ...heroImageFitStyle(heroRatio && heroRatio.path === path ? heroRatio.ratio : null),
                  }
                : { objectPosition: posString }
            }
            draggable={false}
            onError={() => setBrokenPath(path)}
            onLoad={(e) => {
              setBrokenPath((b) => (b === path ? null : b));
              if (isHero && !compact) {
                const { naturalWidth, naturalHeight } = e.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) {
                  setHeroRatio({ path, ratio: naturalWidth / naturalHeight });
                }
              }
            }}
          />
          {broken ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/85 p-3 text-center">
              <p className={`${compact ? "text-[10px]" : "max-w-xs text-xs"} font-medium text-red-600`}>
                Filen findes ikke længere — vælg eller upload et nyt billede.
              </p>
            </div>
          ) : !compact ? (
            <>
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span
                  className={`rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-medium text-white transition-opacity ${
                    dragging ? "opacity-0" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  Træk for at flytte fokuspunktet
                </span>
              </div>
              {dragging ? (
                <>
                  <div
                    className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-white/60"
                    style={{ left: `${pos[0]}%` }}
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 h-px -translate-y-1/2 bg-white/60"
                    style={{ top: `${pos[1]}%` }}
                  />
                </>
              ) : null}
              <div
                className={`pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-amber-500 shadow-lg transition-transform ${
                  dragging ? "scale-125" : "scale-100"
                }`}
                style={{ left: `${pos[0]}%`, top: `${pos[1]}%` }}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-3 py-2">
                <p className="text-[11px] font-medium text-white">
                  {isHero && heroFillsFrame
                    ? "Billedet har samme format som rammen — fokuspunktet ændrer ikke visningen"
                    : "Træk i billedet — fokuspunktet placeres ved krydset"}
                </p>
              </div>
            </>
          ) : null}
        </div>
      ) : compact ? (
        <div className="mb-3 flex aspect-[4/3] w-40 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-300">
          <ImageIcon className="h-8 w-8" />
        </div>
      ) : null}

      {!compact && path ? (
        <div className="mb-3 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <label className="flex items-center gap-3 text-xs">
            <span className="w-14 shrink-0 font-medium text-slate-600">Vandret</span>
            <input
              type="range"
              min={0}
              max={100}
              value={pos[0]}
              onChange={(e) => setPos([Number(e.target.value), pos[1]])}
              className="h-1 w-full accent-amber-500"
            />
            <span className="w-10 text-right tabular-nums text-slate-500">{pos[0]}%</span>
          </label>
          <label className="flex items-center gap-3 text-xs">
            <span className="w-14 shrink-0 font-medium text-slate-600">Lodret</span>
            <input
              type="range"
              min={0}
              max={100}
              value={pos[1]}
              onChange={(e) => setPos([pos[0], Number(e.target.value)])}
              className="h-1 w-full accent-amber-500"
            />
            <span className="w-10 text-right tabular-nums text-slate-500">{pos[1]}%</span>
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPos([50, 50])}
              className="text-xs font-medium text-slate-500 hover:text-slate-700"
            >
              Nulstil til midten
            </button>
            <span className="text-xs text-slate-300">·</span>
            <span className="text-xs text-slate-400">{posString}</span>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setShowPicker(true)}
          className="btn btn-outline btn-sm inline-flex"
        >
          {path ? "Skift billede i Mediebibliotek" : "Vælg fra Mediebibliotek"}
        </button>
        {compact && path ? (
          <button
            type="button"
            onClick={() => setPath("")}
            className="text-xs font-medium text-red-600 hover:text-red-700"
          >
            Fjern billede
          </button>
        ) : null}
        {path ? (
          <span className="truncate text-xs text-slate-400" title={path}>
            {path}
          </span>
        ) : null}
      </div>
      {showPicker ? (
        <MediaPickerModal
          files={files}
          folders={folderList}
          max={1}
          selected={path ? [path] : []}
          onClose={() => setShowPicker(false)}
          onSelect={(paths) => {
            const p = paths[0];
            if (p && p !== path) {
              setPath(p);
              setPos([50, 50]);
            }
            setShowPicker(false);
          }}
        />
      ) : null}
      <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-400">
        <ImageIcon className="h-3 w-3" /> Vælg eller upload i Mediebiblioteket · JPG, PNG, WebP eller GIF · op til 6 MB · skaleres automatisk til max. 2048 px og mindre størrelser
        {compact ? "" : " — træk i billedet for at flytte fokuspunktet, og gem med 'Gem alle ændringer'"}
      </p>
    </div>
  );
}

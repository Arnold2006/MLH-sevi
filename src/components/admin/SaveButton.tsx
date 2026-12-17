"use client";

import { useEffect, useRef, useState } from "react";

let audioCtx: AudioContext | null = null;

function playSaveSound() {
  const AudioCtor =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return;

  try {
    if (!audioCtx || audioCtx.state === "closed") audioCtx = new AudioCtor();
    if (audioCtx.state === "suspended") void audioCtx.resume();

    const ctx = audioCtx;
    const start = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = 0.14;
    master.connect(ctx.destination);

    const notes = [
      { freq: 880, delay: 0, duration: 0.12 },
      { freq: 1174.66, delay: 0.09, duration: 0.18 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = start + note.delay;
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(1, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + note.duration);
      osc.connect(gain).connect(master);
      osc.start(t);
      osc.stop(t + note.duration + 0.02);
    }

    const totalMs = (Math.max(...notes.map((n) => n.delay + n.duration)) + 0.15) * 1000;
    window.setTimeout(() => {
      try {
        master.disconnect();
      } catch {
        // Noden kan allerede være afbrudt.
      }
    }, totalMs);
  } catch {
    // Lyd er valgfri og må ikke blokere gemningen.
  }
}

export default function SaveButton({
  label,
  pendingLabel,
  pending = false,
  form,
  small = false,
  className = "",
}: {
  label: string;
  pendingLabel?: string;
  pending?: boolean;
  form?: string;
  small?: boolean;
  className?: string;
}) {
  const [saved, setSaved] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  return (
    <>
      <button
        type="submit"
        form={form}
        disabled={pending}
        onClick={(e) => {
          const formEl = e.currentTarget.form;
          if (formEl && !formEl.checkValidity()) return;

          playSaveSound();
          setSaved(true);
          if (timer.current !== null) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => {
            setSaved(false);
            timer.current = null;
          }, 1300);
        }}
        className={`btn ${saved ? "bg-green-600 text-white hover:bg-green-600" : "btn-primary"} ${
          small ? "btn-sm" : ""
        } ${className}`}
      >
        {pending ? (pendingLabel ?? label) : label}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {saved ? "Gemt" : ""}
      </span>
    </>
  );
}

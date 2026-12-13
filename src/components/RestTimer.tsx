"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Pause, Play, Plus, RotateCcw, Timer } from "lucide-react";
import { useApp } from "@/lib/app";
import { fmtClock } from "@/lib/calc";
import { cx, IconButton } from "./ui";

/**
 * Rest timer with start / pause / reset. Uses an absolute end time so it stays
 * accurate when the phone locks or the tab is in the background.
 */
export function RestTimer({
  duration, onDurationChange, autoStartKey,
}: {
  duration: number;
  onDurationChange: (seconds: number) => void;
  autoStartKey: number;
}) {
  const { t } = useApp();
  const [endAt, setEndAt] = useState<number | null>(null);
  const [paused, setPaused] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [done, setDone] = useState(false);
  const durationRef = useRef(duration);
  durationRef.current = duration;

  useEffect(() => {
    if (autoStartKey === 0) return;
    setPaused(null);
    setDone(false);
    setNow(Date.now());
    setEndAt(Date.now() + durationRef.current * 1000);
  }, [autoStartKey]);

  useEffect(() => {
    if (endAt === null) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [endAt]);

  const running = endAt !== null;
  const remaining = running ? Math.max(0, (endAt - now) / 1000) : paused ?? duration;

  useEffect(() => {
    if (running && remaining <= 0) {
      setEndAt(null);
      setPaused(null);
      setDone(true);
      try { navigator.vibrate?.([200, 100, 200]); } catch { /* not supported */ }
    }
  }, [running, remaining]);

  const start = () => { setDone(false); setNow(Date.now()); setEndAt(Date.now() + remaining * 1000); };
  const pause = () => { setPaused(remaining); setEndAt(null); };
  const reset = () => { setEndAt(null); setPaused(null); setDone(false); };
  const adjust = (delta: number) => {
    const next = Math.min(900, Math.max(15, duration + delta));
    onDurationChange(next);
    if (running) setEndAt(Math.max(Date.now() + 1000, endAt + (next - duration) * 1000));
    else if (paused !== null) setPaused(Math.max(1, paused + (next - duration)));
  };

  const progress = running || paused !== null ? 1 - remaining / duration : 0;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(58px+env(safe-area-inset-bottom))] z-30 px-3 pb-2 md:bottom-4 md:left-60 md:px-8">
      <div
        role="timer"
        aria-label={t("timer.title")}
        className={cx(
          "pointer-events-auto relative mx-auto flex max-w-3xl items-center gap-1 overflow-hidden rounded-2xl border border-line bg-card/95 px-2 py-1.5 shadow-card backdrop-blur-xl",
          done && "border-accent",
        )}
      >
        <div aria-hidden className="absolute inset-y-0 left-0 bg-accent/15 transition-[width] duration-300" style={{ width: `${Math.min(100, progress * 100)}%` }} />
        <Timer className="relative ml-2 h-5 w-5 shrink-0 text-muted" aria-hidden />
        <div className="relative min-w-0 flex-1 pl-1">
          <p className="text-[26px] font-bold leading-none tabular-nums text-ink">{fmtClock(Math.ceil(remaining))}</p>
          <p className="mt-0.5 truncate text-[11px] font-medium text-muted" aria-live="polite">
            {done ? t("timer.done") : running ? t("timer.resting") : t("timer.rest", { time: fmtClock(duration) })}
          </p>
        </div>
        <IconButton className="relative" label={t("timer.minus")} onClick={() => adjust(-15)}><Minus className="h-5 w-5" /></IconButton>
        <IconButton className="relative" label={t("timer.plus")} onClick={() => adjust(15)}><Plus className="h-5 w-5" /></IconButton>
        <IconButton className="relative" label={t("timer.reset")} onClick={reset}><RotateCcw className="h-5 w-5" /></IconButton>
        <button
          type="button"
          onClick={running ? pause : start}
          aria-label={running ? t("timer.pause") : t("timer.start")}
          className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition active:scale-95"
        >
          {running ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="ml-0.5 h-5 w-5" fill="currentColor" />}
        </button>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { useApp } from "@/lib/app";
import { errMsg, prefillFromRoutine, startWorkout } from "@/lib/data";
import type { Routine, RoutineExercise } from "@/lib/types";
import { Sheet } from "./ui";

export type RoutineWithItems = Routine & { routine_exercises: RoutineExercise[] };

export function routineDays(r: RoutineWithItems): string[] {
  const seen: string[] = [];
  [...r.routine_exercises]
    .sort((a, b) => a.day_label.localeCompare(b.day_label, undefined, { numeric: true }) || a.position - b.position)
    .forEach((x) => { if (!seen.includes(x.day_label)) seen.push(x.day_label); });
  return seen;
}

/** Starts a workout from a routine; asks which training day when the routine has several. */
export function useRoutineStart(onStarted: () => void, onError: (msg: string) => void): {
  begin: (r: RoutineWithItems) => void;
  busyId: string | null;
  element: ReactNode;
} {
  const { t } = useApp();
  const [choosing, setChoosing] = useState<RoutineWithItems | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const run = useCallback(async (r: RoutineWithItems, day: string, multi: boolean) => {
    setBusyId(r.id);
    try {
      const items = r.routine_exercises.filter((x) => x.day_label === day);
      await startWorkout(multi ? `${r.name} · ${day}`.slice(0, 80) : r.name, r.id, prefillFromRoutine(items));
      setChoosing(null);
      onStarted();
    } catch (e) {
      const m = errMsg(e);
      onError(m === "ACTIVE_WORKOUT_EXISTS" ? t("workout.activeExists") : m);
      setChoosing(null);
    } finally {
      setBusyId(null);
    }
  }, [onStarted, onError, t]);

  const begin = useCallback((r: RoutineWithItems) => {
    const days = routineDays(r);
    if (days.length === 0) return onError(t("routines.emptyRoutine"));
    if (days.length === 1) return void run(r, days[0], false);
    setChoosing(r);
  }, [run, onError, t]);

  const element = (
    <Sheet open={!!choosing} onClose={() => setChoosing(null)} title={t("routines.chooseDay")} closeLabel={t("common.close")}>
      <ul className="divide-y divide-line">
        {choosing ? routineDays(choosing).map((d) => (
          <li key={d}>
            <button type="button" disabled={!!busyId} onClick={() => void run(choosing, d, true)}
              className="flex min-h-[60px] w-full items-center justify-between gap-3 text-left disabled:opacity-50">
              <span>
                <span className="block font-semibold text-ink">{d}</span>
                <span className="block text-sm text-muted">
                  {t("routines.nExercises", { n: choosing.routine_exercises.filter((x) => x.day_label === d).length })}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
            </button>
          </li>
        )) : null}
      </ul>
    </Sheet>
  );

  return { begin, busyId, element };
}

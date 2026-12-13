"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronDown, ChevronRight, Dumbbell, Play, Trash2, Trophy } from "lucide-react";
import { useApp } from "@/lib/app";
import { sb } from "@/lib/supabase";
import { deleteWorkout, errMsg, fetchCompletedSets, fetchFinishedWorkouts, getActiveWorkout, startWorkout } from "@/lib/data";
import { durationMinutes, fmtClock, fmtDuration, fmtWeight, volume } from "@/lib/calc";
import type { Workout, WorkoutSet } from "@/lib/types";
import type { TKey } from "@/lib/i18n";
import { PageHeader } from "@/components/AppShell";
import { ActiveWorkout, type WorkoutSummary } from "@/components/ActiveWorkout";
import { useRoutineStart, type RoutineWithItems } from "@/components/StartRoutine";
import { Button, Card, Confirm, cx, Empty, ErrorBanner, SectionTitle, Sheet, Spinner, Stat } from "@/components/ui";

export default function WorkoutPage() {
  const { t, unit, exerciseById, exName, locale } = useApp();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<Workout | null>(null);
  const [routines, setRoutines] = useState<RoutineWithItems[]>([]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [summary, setSummary] = useState<WorkoutSummary | null>(null);
  const [starting, setStarting] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Workout | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [shown, setShown] = useState(15);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [a, r, w, s] = await Promise.all([
        getActiveWorkout(),
        sb().from("routines").select("*, routine_exercises(*)").order("created_at"),
        fetchFinishedWorkouts(),
        fetchCompletedSets(),
      ]);
      if (r.error) throw r.error;
      setActive(a);
      setRoutines((r.data ?? []) as RoutineWithItems[]);
      setWorkouts(w);
      setSets(s);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const routineStart = useRoutineStart(() => void load(), setError);

  const setsByWorkout = useMemo(() => {
    const m = new Map<string, WorkoutSet[]>();
    for (const s of sets) {
      if (!m.has(s.workout_id)) m.set(s.workout_id, []);
      m.get(s.workout_id)!.push(s);
    }
    return m;
  }, [sets]);

  async function quickStart() {
    setStarting(true);
    setError(null);
    try {
      setActive(await startWorkout(t("workout.defaultName"), null));
    } catch (e) {
      const m = errMsg(e);
      setError(m === "ACTIVE_WORKOUT_EXISTS" ? t("workout.activeExists") : m);
      void load();
    } finally {
      setStarting(false);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteWorkout(toDelete.id);
      setToDelete(null);
      await load();
    } catch (e) {
      setError(errMsg(e));
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) return <Spinner label={t("common.loading")} />;

  if (active) {
    return (
      <ActiveWorkout
        workout={active}
        onFinished={(s) => { setSummary(s); setActive(null); setLoading(true); void load(); }}
        onDiscarded={() => { setActive(null); void load(); }}
      />
    );
  }

  const dateFmt = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <PageHeader title={t("nav.workout")} />
      {error ? <div className="mb-4"><ErrorBanner message={error} onRetry={() => void load()} retryLabel={t("common.retry")} /></div> : null}

      <div className="space-y-6">
        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="text-xl font-bold text-ink">{t("workout.startTitle")}</h2>
            <p className="mt-1 text-[15px] text-muted">{t("workout.startHint")}</p>
          </div>
          <Button variant="primary" size="lg" block loading={starting} onClick={() => void quickStart()}>
            <Play className="h-5 w-5" fill="currentColor" aria-hidden />{t("workout.startEmpty")}
          </Button>
          <Link href="/library" className="inline-flex h-11 items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-accent-text hover:bg-elevated">
            <BookOpen className="h-4 w-4" aria-hidden />{t("lib.title")}
          </Link>
        </Card>

        <section>
          <SectionTitle action={<Link href="/routines" className="text-sm font-semibold text-accent-text">{t("common.manage")}</Link>}>
            {t("workout.fromRoutine")}
          </SectionTitle>
          <Card className="py-2">
            {routines.length === 0 ? (
              <Empty title={t("routines.none")} hint={t("routines.noneHint")}
                action={<Link href="/routines" className="font-semibold text-accent-text">{t("routines.create")}</Link>} />
            ) : (
              <ul className="divide-y divide-line">
                {routines.map((r) => (
                  <li key={r.id}>
                    <button type="button" disabled={routineStart.busyId !== null} onClick={() => routineStart.begin(r)}
                      className="flex min-h-[64px] w-full items-center gap-3 text-left disabled:opacity-50">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-elevated text-ink">
                        <Dumbbell className="h-5 w-5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{r.name}</span>
                        <span className="block text-sm text-muted">{t("routines.nExercises", { n: r.routine_exercises.length })}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        <section>
          <SectionTitle>{t("workout.history")}</SectionTitle>
          <Card className="py-2">
            {workouts.length === 0 ? (
              <Empty title={t("workout.noHistory")} hint={t("workout.noHistoryHint")} />
            ) : (
              <ul className="divide-y divide-line">
                {workouts.slice(0, shown).map((w) => {
                  const ws = setsByWorkout.get(w.id) ?? [];
                  const isOpen = open === w.id;
                  const byExercise = new Map<string, WorkoutSet[]>();
                  if (isOpen) {
                    [...ws].sort((a, b) => a.exercise_order - b.exercise_order || a.set_number - b.set_number)
                      .forEach((s) => { if (!byExercise.has(s.exercise_id)) byExercise.set(s.exercise_id, []); byExercise.get(s.exercise_id)!.push(s); });
                  }
                  return (
                    <li key={w.id}>
                      <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : w.id)}
                        className="flex min-h-[64px] w-full items-center gap-3 py-2 text-left">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink">{w.name}</span>
                          <span className="block truncate text-sm text-muted">
                            {dateFmt.format(new Date(w.started_at))} · {fmtDuration(durationMinutes(w))}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block font-semibold tabular-nums text-ink">{fmtWeight(volume(ws), unit, 0)} {unit}</span>
                          <span className="block text-sm text-muted">{t("workout.nSets", { n: ws.length })}</span>
                        </span>
                        <ChevronDown className={cx("h-4 w-4 shrink-0 text-muted transition", isOpen && "rotate-180")} aria-hidden />
                      </button>
                      {isOpen ? (
                        <div className="animate-fade space-y-3 pb-4">
                          {[...byExercise.entries()].map(([id, list]) => (
                            <div key={id}>
                              <p className="text-[15px] font-semibold text-ink">{exName(exerciseById.get(id))}</p>
                              <p className="text-sm tabular-nums text-muted">
                                {list.map((s) => `${fmtWeight(s.weight_kg, unit)} ${unit} × ${s.reps}`).join("  ·  ")}
                              </p>
                            </div>
                          ))}
                          <Button variant="danger" size="sm" onClick={() => setToDelete(w)}>
                            <Trash2 className="h-4 w-4" aria-hidden />{t("workout.delete")}
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {workouts.length > shown ? (
              <Button block variant="ghost" className="my-2" onClick={() => setShown(shown + 15)}>{t("common.showMore")}</Button>
            ) : null}
          </Card>
        </section>
      </div>

      {routineStart.element}

      <Confirm open={!!toDelete} danger loading={deleting} title={t("workout.deleteTitle")} message={t("workout.deleteMsg")}
        confirmLabel={t("common.delete")} cancelLabel={t("common.cancel")} onConfirm={() => void confirmDelete()} onCancel={() => setToDelete(null)} />

      <Sheet open={!!summary} onClose={() => setSummary(null)} title={t("workout.summaryTitle")} closeLabel={t("common.close")}
        footer={<Button variant="primary" block size="lg" onClick={() => setSummary(null)}>{t("common.done")}</Button>}>
        {summary ? (
          <div className="space-y-6">
            <p className="text-muted">{summary.name}</p>
            <div className="grid grid-cols-2 gap-5">
              <Stat label={t("workout.duration")} value={fmtClock(summary.durationSeconds)} />
              <Stat label={t("stats.volume")} value={fmtWeight(summary.volumeKg, unit, 0)} unit={unit} />
              <Stat label={t("stats.sets")} value={String(summary.sets)} />
              <Stat label={t("stats.exercises")} value={String(summary.exercises)} />
            </div>
            {summary.prs.length ? (
              <div>
                <SectionTitle>{t("pr.new")}</SectionTitle>
                <ul className="space-y-2">
                  {summary.prs.map((p, i) => (
                    <li key={i} className="flex items-center gap-3 rounded-2xl bg-accent/10 p-3">
                      <Trophy className="h-5 w-5 shrink-0 text-accent-text" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{exName(exerciseById.get(p.exerciseId))}</span>
                        <span className="block text-sm text-muted">{t(`pr.${p.kind}` as TKey)}</span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-ink">{fmtWeight(p.weight_kg, unit)} {unit} × {p.reps}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </>
  );
}

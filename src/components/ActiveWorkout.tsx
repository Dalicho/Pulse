"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, Trash2, Trophy, X } from "lucide-react";
import { useApp } from "@/lib/app";
import { sb } from "@/lib/supabase";
import { errMsg, num, rebuildPRs } from "@/lib/data";
import {
  completedCount, computeBests, detectPRs, emptyBests, epley1RM, fmtClock, fmtWeight, fromKg, toKg, volume, weightKey,
  type Bests,
} from "@/lib/calc";
import type { Exercise, PRKind, Workout, WorkoutSet } from "@/lib/types";
import type { TKey } from "@/lib/i18n";
import { ExercisePicker } from "./ExerciseLibrary";
import { RestTimer } from "./RestTimer";
import { Button, Card, Confirm, cx, Empty, ErrorBanner, IconButton, NumInput, Spinner } from "./ui";

interface ExerciseHistory {
  bests: Bests;
  last: WorkoutSet[];
  lastDate: string | null;
}

export interface WorkoutSummary {
  name: string;
  durationSeconds: number;
  volumeKg: number;
  sets: number;
  exercises: number;
  prs: { exerciseId: string; kind: PRKind; weight_kg: number; reps: number }[];
}

function useElapsed(startedAt: string): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return Math.max(0, (now - new Date(startedAt).getTime()) / 1000);
}

function readRest(): number {
  try {
    const n = Number(localStorage.getItem("pulse-rest"));
    return n >= 15 && n <= 900 ? n : 90;
  } catch {
    return 90;
  }
}

export function ActiveWorkout({
  workout, onFinished, onDiscarded,
}: {
  workout: Workout;
  onFinished: (summary: WorkoutSummary) => void;
  onDiscarded: () => void;
}) {
  const { t, unit, exerciseById, exName, locale } = useApp();
  const [sets, setSets] = useState<WorkoutSet[] | null>(null);
  const [history, setHistory] = useState<Record<string, ExerciseHistory>>({});
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [confirm, setConfirm] = useState<null | "finish" | "discard" | { removeOrder: number; name: string }>(null);
  const [busy, setBusy] = useState(false);
  const [rest, setRest] = useState(90);
  const [timerKey, setTimerKey] = useState(0);
  const [repsError, setRepsError] = useState<string | null>(null);
  const setsRef = useRef<WorkoutSet[]>([]);
  setsRef.current = sets ?? [];
  const elapsed = useElapsed(workout.started_at);

  useEffect(() => setRest(readRest()), []);
  const changeRest = (s: number) => {
    setRest(s);
    try { localStorage.setItem("pulse-rest", String(s)); } catch { /* ignore */ }
  };

  const fail = useCallback((e: unknown) => setError(errMsg(e)), []);

  const loadHistory = useCallback(async (exerciseId: string) => {
    const { data, error: err } = await sb()
      .from("workout_sets")
      .select("*, workouts!inner(started_at, finished_at)")
      .eq("exercise_id", exerciseId)
      .eq("completed", true)
      .neq("workout_id", workout.id)
      .not("workouts.finished_at", "is", null)
      .order("performed_at", { ascending: false })
      .limit(1000);
    if (err) throw err;
    const rows = (data ?? []).map((r) => num(r as WorkoutSet));
    const lastId = rows[0]?.workout_id;
    const last = rows.filter((r) => r.workout_id === lastId).sort((a, b) => a.set_number - b.set_number);
    const lastDate = rows[0] ? (rows[0] as unknown as { workouts: { started_at: string } }).workouts.started_at : null;
    setHistory((h) => ({ ...h, [exerciseId]: { bests: computeBests(rows), last, lastDate } }));
    return last;
  }, [workout.id]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { data, error: err } = await sb()
        .from("workout_sets").select("*").eq("workout_id", workout.id)
        .order("exercise_order").order("set_number");
      if (err) throw err;
      const rows = (data ?? []).map((r) => num(r as WorkoutSet));
      setSets(rows);
      await Promise.all([...new Set(rows.map((r) => r.exercise_id))].map(loadHistory));
    } catch (e) {
      fail(e);
      setSets((s) => s ?? []);
    }
  }, [workout.id, loadHistory, fail]);

  useEffect(() => { void load(); }, [load]);

  const groups = useMemo(() => {
    const m = new Map<number, WorkoutSet[]>();
    for (const s of sets ?? []) {
      if (!m.has(s.exercise_order)) m.set(s.exercise_order, []);
      m.get(s.exercise_order)!.push(s);
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([order, list]) => ({
      order, exerciseId: list[0].exercise_id, sets: list.sort((a, b) => a.set_number - b.set_number),
    }));
  }, [sets]);

  /** Records broken by each completed set, judged against real history plus earlier sets of this session. */
  const prBySet = useMemo(() => {
    const out = new Map<string, PRKind[]>();
    for (const g of groups) {
      const h = history[g.exerciseId];
      if (!h) continue;
      const running: Bests = h.bests
        ? { maxWeight: h.bests.maxWeight, maxE1rm: h.bests.maxE1rm, repsAtWeight: new Map(h.bests.repsAtWeight) }
        : emptyBests();
      for (const s of g.sets) {
        if (!s.completed || s.reps <= 0) continue;
        const kinds = detectPRs(s, running);
        if (kinds.length) out.set(s.id, kinds);
        running.maxWeight = Math.max(running.maxWeight, s.weight_kg);
        running.maxE1rm = Math.max(running.maxE1rm, epley1RM(s.weight_kg, s.reps));
        const k = weightKey(s.weight_kg);
        running.repsAtWeight.set(k, Math.max(running.repsAtWeight.get(k) ?? 0, s.reps));
      }
    }
    return out;
  }, [groups, history]);

  const patchLocal = (id: string, patch: Partial<WorkoutSet>) =>
    setSets((prev) => (prev ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)));

  async function persist(id: string, extra: Partial<WorkoutSet> = {}) {
    const s = setsRef.current.find((x) => x.id === id);
    if (!s) return;
    const row = { ...s, ...extra };
    const { error: err } = await sb().from("workout_sets").update({
      weight_kg: Math.round(row.weight_kg * 100) / 100, reps: row.reps, completed: row.completed,
      rest_seconds: row.rest_seconds, performed_at: row.performed_at,
    }).eq("id", id);
    if (err) fail(err);
  }

  async function toggle(s: WorkoutSet) {
    setRepsError(null);
    if (!s.completed && s.reps < 1) return setRepsError(s.id);
    const patch: Partial<WorkoutSet> = s.completed
      ? { completed: false }
      : { completed: true, performed_at: new Date().toISOString(), rest_seconds: rest };
    patchLocal(s.id, patch);
    if (!s.completed) setTimerKey((k) => k + 1);
    await persist(s.id, patch);
  }

  async function insertSet(exerciseId: string, order: number, setNumber: number, weight_kg: number, reps: number) {
    const { data, error: err } = await sb().from("workout_sets").insert({
      workout_id: workout.id, exercise_id: exerciseId, exercise_order: order, set_number: setNumber,
      weight_kg: Math.round(weight_kg * 100) / 100, reps, completed: false,
    }).select().single();
    if (err) throw err;
    setSets((prev) => [...(prev ?? []), num(data as WorkoutSet)]);
  }

  async function addSet(g: (typeof groups)[number]) {
    const lastSet = g.sets[g.sets.length - 1];
    const prev = history[g.exerciseId]?.last.find((x) => x.set_number === lastSet.set_number + 1);
    try {
      await insertSet(g.exerciseId, g.order, lastSet.set_number + 1, lastSet.weight_kg || prev?.weight_kg || 0, lastSet.reps || prev?.reps || 0);
    } catch (e) { fail(e); }
  }

  async function addExercise(e: Exercise) {
    setPicker(false);
    const existing = groups.find((g) => g.exerciseId === e.id);
    if (existing) return addSet(existing);
    try {
      const last = history[e.id]?.last ?? (await loadHistory(e.id));
      const order = groups.length ? Math.max(...groups.map((g) => g.order)) + 1 : 0;
      await insertSet(e.id, order, 1, last[0]?.weight_kg ?? 0, last[0]?.reps ?? 0);
    } catch (err) { fail(err); }
  }

  async function removeSet(s: WorkoutSet) {
    const group = setsRef.current.filter((x) => x.exercise_order === s.exercise_order && x.id !== s.id)
      .sort((a, b) => a.set_number - b.set_number);
    setSets((prev) => (prev ?? []).filter((x) => x.id !== s.id)
      .map((x) => (x.exercise_order === s.exercise_order ? { ...x, set_number: group.findIndex((y) => y.id === x.id) + 1 } : x)));
    try {
      const del = await sb().from("workout_sets").delete().eq("id", s.id);
      if (del.error) throw del.error;
      await Promise.all(group.map((x, i) => x.set_number === i + 1 ? null
        : sb().from("workout_sets").update({ set_number: i + 1 }).eq("id", x.id).then(({ error: e }) => { if (e) throw e; })));
    } catch (e) { fail(e); void load(); }
  }

  async function removeExercise(order: number) {
    setConfirm(null);
    setSets((prev) => (prev ?? []).filter((x) => x.exercise_order !== order));
    const { error: err } = await sb().from("workout_sets").delete().eq("workout_id", workout.id).eq("exercise_order", order);
    if (err) { fail(err); void load(); }
  }

  async function discard() {
    setBusy(true);
    const { error: err } = await sb().from("workouts").delete().eq("id", workout.id);
    setBusy(false);
    setConfirm(null);
    if (err) return fail(err);
    onDiscarded();
  }

  async function finish() {
    setBusy(true);
    try {
      const all = setsRef.current;
      const done = all.filter((s) => s.completed);
      const del = await sb().from("workout_sets").delete().eq("workout_id", workout.id).eq("completed", false);
      if (del.error) throw del.error;
      const finishedAt = new Date();
      const upd = await sb().from("workouts").update({ finished_at: finishedAt.toISOString() }).eq("id", workout.id);
      if (upd.error) throw upd.error;
      const exerciseIds = [...new Set(done.map((s) => s.exercise_id))];
      let prWarning = false;
      try { await rebuildPRs(exerciseIds); } catch { prWarning = true; }
      const prs: WorkoutSummary["prs"] = [];
      for (const s of done) for (const kind of prBySet.get(s.id) ?? []) {
        prs.push({ exerciseId: s.exercise_id, kind, weight_kg: s.weight_kg, reps: s.reps });
      }
      if (prWarning) console.warn("personal_records could not be refreshed; they are rebuilt on the next finished workout");
      onFinished({
        name: workout.name,
        durationSeconds: (finishedAt.getTime() - new Date(workout.started_at).getTime()) / 1000,
        volumeKg: volume(done), sets: done.length, exercises: exerciseIds.length, prs,
      });
    } catch (e) {
      fail(e);
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  if (sets === null) return <Spinner label={t("common.loading")} />;

  const doneCount = completedCount(sets);
  const pending = sets.length - doneCount;
  const dateFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });

  return (
    <div className="pb-24">
      <header className="sticky top-0 z-20 -mx-4 mb-4 flex items-center gap-3 bg-bg/90 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl md:-mx-8 md:px-8">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-extrabold tracking-tight text-ink">{workout.name}</h1>
          <p className="text-sm tabular-nums text-muted">
            <span aria-label={t("workout.duration")}>{fmtClock(elapsed)}</span>
            {" · "}{t("workout.setsDone", { n: doneCount })}
            {" · "}{fmtWeight(volume(sets), unit, 0)} {unit}
          </p>
        </div>
        <IconButton label={t("workout.discard")} onClick={() => setConfirm("discard")}><X className="h-5 w-5" /></IconButton>
        <Button variant="primary" onClick={() => setConfirm("finish")}>{t("workout.finish")}</Button>
      </header>

      {error ? <div className="mb-4"><ErrorBanner message={error} onRetry={() => void load()} retryLabel={t("common.retry")} /></div> : null}

      {groups.length === 0 ? (
        <Card>
          <Empty title={t("workout.noExercises")} hint={t("workout.noExercisesHint")}
            action={<Button variant="primary" size="lg" onClick={() => setPicker(true)}><Plus className="h-5 w-5" aria-hidden />{t("workout.addExercise")}</Button>} />
        </Card>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => {
            const ex = exerciseById.get(g.exerciseId);
            const h = history[g.exerciseId];
            return (
              <Card key={g.order} className="px-3 py-4 sm:px-5">
                <div className="mb-1 flex items-start gap-2 pl-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[17px] font-bold text-ink">{exName(ex)}</h2>
                    <p className="truncate text-[13px] text-muted">
                      {h?.last.length && h.lastDate
                        ? `${t("workout.lastTime", { date: dateFmt.format(new Date(h.lastDate)) })}: ${h.last.map((s) => `${fmtWeight(s.weight_kg, unit)}×${s.reps}`).join(", ")}`
                        : h ? t("workout.firstTime") : " "}
                    </p>
                  </div>
                  <IconButton label={t("workout.removeExercise", { name: exName(ex) })}
                    onClick={() => setConfirm({ removeOrder: g.order, name: exName(ex) })}>
                    <Trash2 className="h-[18px] w-[18px]" />
                  </IconButton>
                </div>

                <div className="grid grid-cols-[2.5rem_1fr_1fr_3rem_2.25rem] items-center gap-x-2 px-1 pb-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <span>{t("workout.set")}</span><span>{unit}</span><span>{t("workout.reps")}</span><span className="sr-only">{t("workout.done")}</span><span />
                </div>

                <ul className="space-y-1.5">
                  {g.sets.map((s) => {
                    const prev = h?.last.find((x) => x.set_number === s.set_number);
                    const kinds = prBySet.get(s.id);
                    return (
                      <li key={s.id} className={cx("rounded-2xl px-1 py-1 transition-colors", s.completed && "bg-accent/10")}>
                        <div className="grid grid-cols-[2.5rem_1fr_1fr_3rem_2.25rem] items-center gap-x-2">
                          <div className="text-center">
                            <p className="text-[17px] font-bold tabular-nums text-ink">{s.set_number}</p>
                            <p className="truncate text-[10px] tabular-nums text-muted" title={t("workout.previous")}>
                              {prev ? `${fmtWeight(prev.weight_kg, unit)}×${prev.reps}` : "—"}
                            </p>
                          </div>
                          <NumInput
                            label={t("workout.weightFor", { n: s.set_number, name: exName(ex), unit })}
                            decimals={unit === "kg" ? 2 : 1} max={unit === "kg" ? 1000 : 2200}
                            value={s.weight_kg ? fromKg(s.weight_kg, unit) : null} placeholder="0"
                            onChange={(n) => patchLocal(s.id, { weight_kg: n === null ? 0 : toKg(n, unit) })}
                            onBlur={() => void persist(s.id)}
                          />
                          <NumInput
                            label={t("workout.repsFor", { n: s.set_number, name: exName(ex) })}
                            max={1000} value={s.reps || null} placeholder="0"
                            className={cx(repsError === s.id && "border-danger")}
                            onChange={(n) => { patchLocal(s.id, { reps: n === null ? 0 : Math.round(n) }); if (repsError === s.id) setRepsError(null); }}
                            onBlur={() => void persist(s.id)}
                          />
                          <button
                            type="button" role="checkbox" aria-checked={s.completed}
                            aria-label={t("workout.completeSet", { n: s.set_number, name: exName(ex) })}
                            onClick={() => void toggle(s)}
                            className={cx(
                              "flex h-12 w-12 items-center justify-center rounded-xl transition active:scale-90",
                              s.completed ? "bg-accent text-accent-ink" : "bg-elevated text-muted hover:text-ink",
                            )}
                          >
                            <Check className={cx("h-6 w-6", s.completed && "animate-pop")} strokeWidth={3} />
                          </button>
                          <button type="button" aria-label={t("workout.removeSet", { n: s.set_number, name: exName(ex) })}
                            onClick={() => void removeSet(s)}
                            className="flex h-12 w-9 items-center justify-center rounded-lg text-muted/70 transition hover:text-danger">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        {repsError === s.id ? <p role="alert" className="px-2 pt-1 text-xs text-danger">{t("workout.repsRequired")}</p> : null}
                        {kinds ? (
                          <p className="flex animate-pop flex-wrap items-center gap-x-2 px-2 pt-1 text-xs font-semibold text-accent-text">
                            <Trophy className="h-3.5 w-3.5" aria-hidden />
                            {kinds.map((k) => t(`pr.${k}` as TKey)).join(" · ")}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>

                <Button block variant="ghost" className="mt-2 text-accent-text" onClick={() => void addSet(g)}>
                  <Plus className="h-4 w-4" aria-hidden />{t("workout.addSet")}
                </Button>
              </Card>
            );
          })}
          <Button block size="lg" onClick={() => setPicker(true)}><Plus className="h-5 w-5" aria-hidden />{t("workout.addExercise")}</Button>
        </div>
      )}

      <RestTimer duration={rest} onDurationChange={changeRest} autoStartKey={timerKey} />
      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={(e) => void addExercise(e)} />

      <Confirm
        open={confirm === "finish"} loading={busy}
        danger={doneCount === 0}
        title={doneCount === 0 ? t("workout.nothingTitle") : t("workout.finishTitle")}
        message={doneCount === 0 ? t("workout.nothingMsg")
          : pending > 0 ? t("workout.finishMsgPending", { n: pending }) : t("workout.finishMsg", { n: doneCount })}
        confirmLabel={doneCount === 0 ? t("workout.discard") : t("workout.finish")} cancelLabel={t("common.cancel")}
        onConfirm={() => void (doneCount === 0 ? discard() : finish())} onCancel={() => setConfirm(null)}
      />
      <Confirm
        open={confirm === "discard"} danger loading={busy} title={t("workout.discardTitle")} message={t("workout.discardMsg")}
        confirmLabel={t("workout.discard")} cancelLabel={t("common.cancel")}
        onConfirm={() => void discard()} onCancel={() => setConfirm(null)}
      />
      <Confirm
        open={typeof confirm === "object" && confirm !== null} danger title={t("workout.removeExerciseTitle")}
        message={t("workout.removeExerciseMsg", { name: typeof confirm === "object" && confirm ? confirm.name : "" })}
        confirmLabel={t("common.remove")} cancelLabel={t("common.cancel")}
        onConfirm={() => { if (typeof confirm === "object" && confirm) void removeExercise(confirm.removeOrder); }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

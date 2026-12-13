"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, Trash2, Trophy } from "lucide-react";
import { useApp } from "@/lib/app";
import { sb } from "@/lib/supabase";
import { errMsg, fetchAll, fetchCompletedSets, fetchFinishedWorkouts } from "@/lib/data";
import {
  averageDurationMinutes, bucketize, computeBests, fmtDuration, fmtWeight, fromKg, pctChange, sessionSummaries, toKg,
} from "@/lib/calc";
import type { BodyMetric, Workout, WorkoutSet } from "@/lib/types";
import type { TKey } from "@/lib/i18n";
import { PageHeader } from "@/components/AppShell";
import { BarSeries, LineSeries, type Point } from "@/components/Charts";
import { Button, Card, Confirm, cx, Empty, ErrorBanner, IconButton, NumInput, SectionTitle, Segmented, Spinner, Stat } from "@/components/ui";

type Tab = "overview" | "exercise" | "body";

function Delta({ current, previous, label }: { current: number; previous: number; label: string }) {
  const pct = pctChange(current, previous);
  if (pct === null) return <span>{label}: —</span>;
  const Icon = pct > 0.05 ? ArrowUpRight : pct < -0.05 ? ArrowDownRight : Minus;
  return (
    <span className="inline-flex items-center gap-0.5">
      <Icon className={cx("h-3.5 w-3.5", pct > 0.05 && "text-accent-text")} aria-hidden />
      {pct > 0 ? "+" : ""}{Math.round(pct * 10) / 10}% {label}
    </span>
  );
}

export default function ProgressPage() {
  const { t, unit, locale, exerciseById, exName } = useApp();
  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [body, setBody] = useState<BodyMetric[]>([]);
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [exerciseId, setExerciseId] = useState<string>("");
  const [metric, setMetric] = useState<"weight" | "e1rm" | "volume" | "reps">("weight");
  const [newWeight, setNewWeight] = useState<number | null>(null);
  const [weightErr, setWeightErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<BodyMetric | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "body") setTab("body");
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [w, s, b] = await Promise.all([
        fetchFinishedWorkouts(),
        fetchCompletedSets(),
        fetchAll<BodyMetric>(() => sb().from("body_metrics").select("*").order("measured_at", { ascending: true })),
      ]);
      setWorkouts(w);
      setSets(s);
      setBody(b.map((x) => ({ ...x, weight_kg: Number(x.weight_kg) })));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const setsByWorkout = useMemo(() => {
    const m = new Map<string, WorkoutSet[]>();
    for (const s of sets) {
      if (!m.has(s.workout_id)) m.set(s.workout_id, []);
      m.get(s.workout_id)!.push(s);
    }
    return m;
  }, [sets]);
  const workoutDate = useMemo(() => new Map(workouts.map((w) => [w.id, w.started_at])), [workouts]);

  const shortDate = useMemo(() => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }), [locale]);
  const monthFmt = useMemo(() => new Intl.DateTimeFormat(locale, { month: "short" }), [locale]);
  const fullDate = useMemo(() => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }), [locale]);

  const buckets = useMemo(
    () => bucketize(workouts, setsByWorkout, period, period === "week" ? 12 : 6),
    [workouts, setsByWorkout, period],
  );
  const weekly = useMemo(() => bucketize(workouts, setsByWorkout, "week", 12), [workouts, setsByWorkout]);

  const bucketLabel = useCallback((d: Date) => (period === "week" ? shortDate.format(d) : monthFmt.format(d)), [period, shortDate, monthFmt]);
  const bucketTitle = useCallback(
    (d: Date) => (period === "week" ? t("progress.weekOf", { date: shortDate.format(d) }) : new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(d)),
    [period, shortDate, locale, t],
  );

  /** Exercises that have real history, most-trained first. */
  const trained = useMemo(() => {
    const count = new Map<string, number>();
    for (const s of sets) count.set(s.exercise_id, (count.get(s.exercise_id) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }, [sets]);
  useEffect(() => {
    if (!exerciseId && trained.length) setExerciseId(trained[0]);
  }, [trained, exerciseId]);

  // Only this exercise's sets — exercises are never mixed.
  const exSets = useMemo(() => sets.filter((s) => s.exercise_id === exerciseId), [sets, exerciseId]);
  const sessions = useMemo(() => sessionSummaries(exSets, workoutDate), [exSets, workoutDate]);
  const bests = useMemo(() => computeBests(exSets), [exSets]);

  const allBests = useMemo(() => trained.map((id) => {
    const own = sets.filter((s) => s.exercise_id === id);
    return { id, bests: computeBests(own) };
  }), [trained, sets]);

  async function addWeight(e: FormEvent) {
    e.preventDefault();
    const kg = newWeight === null ? 0 : toKg(newWeight, unit);
    if (kg < 20 || kg > 400) return setWeightErr(t("body.err"));
    setWeightErr(null);
    setSaving(true);
    const { error: err } = await sb().from("body_metrics").insert({ weight_kg: Math.round(kg * 100) / 100 });
    setSaving(false);
    if (err) return setError(err.message);
    setNewWeight(null);
    await load();
  }

  async function removeWeight() {
    if (!toDelete) return;
    const { error: err } = await sb().from("body_metrics").delete().eq("id", toDelete.id);
    setToDelete(null);
    if (err) return setError(err.message);
    await load();
  }

  if (loading) return <Spinner label={t("common.loading")} />;

  const totalSets = sets.length;
  const thisWeek = weekly[weekly.length - 1];
  const lastWeek = weekly[weekly.length - 2];
  const last = sessions[sessions.length - 1];
  const prev = sessions[sessions.length - 2];

  const metricDefs = {
    weight: { label: t("progress.topWeight"), unit, get: (s: (typeof sessions)[number]) => fromKg(s.topWeight, unit) },
    e1rm: { label: t("progress.e1rm"), unit, get: (s: (typeof sessions)[number]) => fromKg(s.bestE1rm, unit) },
    volume: { label: t("stats.volume"), unit, get: (s: (typeof sessions)[number]) => fromKg(s.volume, unit) },
    reps: { label: t("progress.topReps"), unit: t("workout.reps").toLowerCase(), get: (s: (typeof sessions)[number]) => s.topReps },
  } as const;
  const m = metricDefs[metric];
  const exPoints: Point[] = sessions.map((s) => ({ label: shortDate.format(new Date(s.date)), title: fullDate.format(new Date(s.date)), value: m.get(s) }));
  const noData = workouts.length === 0;

  return (
    <>
      <PageHeader title={t("nav.progress")} />
      <div className="mb-5">
        <Segmented<Tab> label={t("nav.progress")} value={tab} onChange={setTab} options={[
          { value: "overview", label: t("progress.overview") },
          { value: "exercise", label: t("progress.exercise") },
          { value: "body", label: t("progress.body") },
        ]} />
      </div>
      {error ? <div className="mb-4"><ErrorBanner message={error} onRetry={() => void load()} retryLabel={t("common.retry")} /></div> : null}

      {tab === "overview" ? (
        noData ? (
          <Card><Empty title={t("progress.noData")} hint={t("progress.noDataHint")} /></Card>
        ) : (
          <div className="space-y-6">
            <Card>
              <div className="grid grid-cols-2 gap-x-4 gap-y-6">
                <Stat label={t("stats.workouts")} value={String(workouts.length)} />
                <Stat label={t("stats.sets")} value={String(totalSets)} />
                <Stat label={t("stats.avgDuration")} value={fmtDuration(averageDurationMinutes(workouts))} />
                <Stat label={t("dash.volumeWeek")} value={fmtWeight(thisWeek.volume, unit, 0)} unit={unit}
                  sub={<Delta current={thisWeek.volume} previous={lastWeek.volume} label={t("progress.vsLastWeek")} />} />
              </div>
            </Card>

            <section>
              <SectionTitle>{t("progress.volumeTitle")}</SectionTitle>
              <Card>
                <div className="mb-4 max-w-[220px]">
                  <Segmented label={t("progress.period")} value={period} onChange={setPeriod}
                    options={[{ value: "week", label: t("progress.weekly") }, { value: "month", label: t("progress.monthly") }]} />
                </div>
                <BarSeries unit={unit} summary={t("progress.volumeTitle")}
                  data={buckets.map((b) => ({ label: bucketLabel(b.start), title: bucketTitle(b.start), value: fromKg(b.volume, unit) }))} />
              </Card>
            </section>

            <section>
              <SectionTitle>{t("progress.frequencyTitle")}</SectionTitle>
              <Card>
                <BarSeries integer unit={t("stats.workouts").toLowerCase()} summary={t("progress.frequencyTitle")}
                  data={buckets.map((b) => ({ label: bucketLabel(b.start), title: bucketTitle(b.start), value: b.workouts }))} />
                <p className="mt-3 text-sm text-muted">
                  {t("progress.avgPerWeek", { n: Math.round((weekly.reduce((a, b) => a + b.workouts, 0) / weekly.length) * 10) / 10 })}
                </p>
              </Card>
            </section>

            <section>
              <SectionTitle>{t("pr.title")}</SectionTitle>
              <Card className="py-2">
                <ul className="divide-y divide-line">
                  {allBests.map(({ id, bests: b }) => (
                    <li key={id}>
                      <button type="button" onClick={() => { setExerciseId(id); setTab("exercise"); window.scrollTo({ top: 0 }); }}
                        className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left">
                        <Trophy className="h-5 w-5 shrink-0 text-accent-text" aria-hidden />
                        <span className="min-w-0 flex-1 truncate font-semibold text-ink">{exName(exerciseById.get(id))}</span>
                        <span className="shrink-0 text-right">
                          <span className="block font-bold tabular-nums text-ink">{fmtWeight(b.maxWeight, unit)} {unit}</span>
                          <span className="block text-xs tabular-nums text-muted">{t("progress.e1rmShort")} {fmtWeight(b.maxE1rm, unit)} {unit}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          </div>
        )
      ) : null}

      {tab === "exercise" ? (
        trained.length === 0 ? (
          <Card><Empty title={t("progress.noData")} hint={t("progress.noDataHint")} /></Card>
        ) : (
          <div className="space-y-6">
            <label className="block">
              <span className="sr-only">{t("progress.selectExercise")}</span>
              <select value={exerciseId} onChange={(e) => setExerciseId(e.target.value)}
                className="h-14 w-full rounded-card border border-transparent bg-card px-4 text-[17px] font-bold text-ink shadow-card outline-none focus:border-accent">
                {trained.map((id) => <option key={id} value={id}>{exName(exerciseById.get(id))}</option>)}
              </select>
            </label>

            <Card>
              <div className="grid grid-cols-3 gap-4">
                <Stat label={t("pr.max_weight")} value={fmtWeight(bests.maxWeight, unit)} unit={unit} />
                <Stat label={t("progress.e1rm")} value={fmtWeight(bests.maxE1rm, unit)} unit={unit} />
                <Stat label={t("progress.sessions")} value={String(sessions.length)} />
              </div>
            </Card>

            <Card>
              <div className="mb-4">
                <Segmented label={t("progress.metric")} value={metric} onChange={setMetric} options={[
                  { value: "weight", label: t("progress.weightShort") },
                  { value: "e1rm", label: t("progress.e1rmShort") },
                  { value: "volume", label: t("stats.volume") },
                  { value: "reps", label: t("workout.reps") },
                ]} />
              </div>
              <p className="mb-2 text-sm font-semibold text-ink">{m.label} <span className="font-normal text-muted">({m.unit})</span></p>
              {sessions.length < 2 ? <p className="mb-2 text-sm text-muted">{t("progress.needTwo")}</p> : null}
              <LineSeries data={exPoints} unit={m.unit} summary={`${exName(exerciseById.get(exerciseId))} — ${m.label}`} />
            </Card>

            {last ? (
              <section>
                <SectionTitle>{t("progress.compare")}</SectionTitle>
                <Card>
                  {prev ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[15px] tabular-nums">
                        <thead>
                          <tr className="text-xs uppercase tracking-wide text-muted">
                            <th className="pb-2 font-semibold" scope="col"><span className="sr-only">{t("progress.metric")}</span></th>
                            <th className="pb-2 text-right font-semibold" scope="col">{shortDate.format(new Date(prev.date))}</th>
                            <th className="pb-2 text-right font-semibold" scope="col">{shortDate.format(new Date(last.date))}</th>
                            <th className="pb-2 text-right font-semibold" scope="col">{t("progress.change")}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {([
                            [t("progress.topSet"), `${fmtWeight(prev.topWeight, unit)} × ${prev.topReps}`, `${fmtWeight(last.topWeight, unit)} × ${last.topReps}`, last.topWeight, prev.topWeight],
                            [t("progress.e1rmShort"), fmtWeight(prev.bestE1rm, unit), fmtWeight(last.bestE1rm, unit), last.bestE1rm, prev.bestE1rm],
                            [t("stats.volume"), fmtWeight(prev.volume, unit, 0), fmtWeight(last.volume, unit, 0), last.volume, prev.volume],
                            [t("stats.sets"), String(prev.sets), String(last.sets), last.sets, prev.sets],
                            [t("progress.totalReps"), String(prev.totalReps), String(last.totalReps), last.totalReps, prev.totalReps],
                          ] as const).map(([label, a, b, cur, pre]) => {
                            const pct = pctChange(cur, pre);
                            return (
                              <tr key={label}>
                                <th scope="row" className="py-2.5 pr-2 font-medium text-muted">{label}</th>
                                <td className="py-2.5 text-right text-muted">{a}</td>
                                <td className="py-2.5 text-right font-semibold text-ink">{b}</td>
                                <td className={cx("py-2.5 text-right font-semibold", pct !== null && pct > 0 ? "text-accent-text" : "text-muted")}>
                                  {pct === null ? "—" : `${pct > 0 ? "+" : ""}${Math.round(pct * 10) / 10}%`}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-sm text-muted">{t("progress.needTwo")}</p>
                  )}
                </Card>
              </section>
            ) : null}

            <section>
              <SectionTitle>{t("progress.history")}</SectionTitle>
              <Card className="py-2">
                <ul className="divide-y divide-line">
                  {[...sessions].reverse().map((s) => {
                    const list = exSets.filter((x) => x.workout_id === s.workoutId).sort((a, b) => a.set_number - b.set_number);
                    return (
                      <li key={s.workoutId} className="py-3">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="font-semibold text-ink">{fullDate.format(new Date(s.date))}</p>
                          <p className="text-sm tabular-nums text-muted">{fmtWeight(s.volume, unit, 0)} {unit}</p>
                        </div>
                        <p className="mt-0.5 text-sm tabular-nums text-muted">{list.map((x) => `${fmtWeight(x.weight_kg, unit)} × ${x.reps}`).join("  ·  ")}</p>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>

            {bests.repsAtWeight.size ? (
              <section>
                <SectionTitle>{t("pr.max_reps_at_weight")}</SectionTitle>
                <Card>
                  <ul className="flex flex-wrap gap-2">
                    {[...bests.repsAtWeight.entries()].sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 12).map(([kg, reps]) => (
                      <li key={kg} className="rounded-full bg-elevated px-3 py-1.5 text-sm font-semibold tabular-nums text-ink">
                        {fmtWeight(Number(kg), unit)} {unit} × {reps}
                      </li>
                    ))}
                  </ul>
                </Card>
              </section>
            ) : null}
          </div>
        )
      ) : null}

      {tab === "body" ? (
        <div className="space-y-6">
          <Card>
            <form onSubmit={addWeight} noValidate className="flex items-end gap-3">
              <label className="min-w-0 flex-1 text-sm font-medium text-muted">
                <span className="mb-1.5 block">{t("body.log")} ({unit})</span>
                <NumInput label={t("body.log")} value={newWeight} onChange={setNewWeight} decimals={1} max={900}
                  className={cx(weightErr && "border-danger")} />
              </label>
              <Button type="submit" variant="primary" className="h-12" loading={saving}>{t("common.save")}</Button>
            </form>
            {weightErr ? <p role="alert" className="mt-2 text-sm text-danger">{weightErr}</p> : null}
          </Card>

          {body.length === 0 ? (
            <Card><Empty title={t("body.none")} hint={t("body.noneHint")} /></Card>
          ) : (
            <>
              <Card>
                <div className="mb-4 grid grid-cols-2 gap-4">
                  <Stat label={t("body.current")} value={fmtWeight(body[body.length - 1].weight_kg, unit)} unit={unit} />
                  <Stat label={t("body.change")} unit={unit}
                    value={body.length > 1 ? `${body[body.length - 1].weight_kg - body[0].weight_kg > 0 ? "+" : ""}${fmtWeight(body[body.length - 1].weight_kg - body[0].weight_kg, unit)}` : "—"}
                    sub={body.length > 1 ? t("body.since", { date: fullDate.format(new Date(body[0].measured_at)) }) : undefined} />
                </div>
                <LineSeries unit={unit} summary={t("body.title")}
                  data={body.map((b) => ({ label: shortDate.format(new Date(b.measured_at)), title: fullDate.format(new Date(b.measured_at)), value: fromKg(b.weight_kg, unit) }))} />
              </Card>
              <Card className="py-2">
                <ul className="divide-y divide-line">
                  {[...body].reverse().slice(0, 30).map((b) => (
                    <li key={b.id} className="flex min-h-[52px] items-center gap-3">
                      <span className="flex-1 text-muted">{fullDate.format(new Date(b.measured_at))}</span>
                      <span className="font-semibold tabular-nums text-ink">{fmtWeight(b.weight_kg, unit)} {unit}</span>
                      <IconButton label={t("common.delete")} onClick={() => setToDelete(b)}><Trash2 className="h-4 w-4" /></IconButton>
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          )}
        </div>
      ) : null}

      <Confirm open={!!toDelete} danger title={t("body.deleteTitle")} message={t("body.deleteMsg")}
        confirmLabel={t("common.delete")} cancelLabel={t("common.cancel")} onConfirm={() => void removeWeight()} onCancel={() => setToDelete(null)} />
    </>
  );
}

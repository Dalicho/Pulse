"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Play, Trophy } from "lucide-react";
import { useApp } from "@/lib/app";
import { sb } from "@/lib/supabase";
import { errMsg, fetchCompletedSets, fetchFinishedWorkouts, getActiveWorkout } from "@/lib/data";
import { dayKey, durationMinutes, fmtDuration, fmtWeight, startOfWeek, volume } from "@/lib/calc";
import type { BodyMetric, PersonalRecord, Workout, WorkoutSet } from "@/lib/types";
import type { TKey } from "@/lib/i18n";
import { PageHeader } from "@/components/AppShell";
import { Card, cx, Empty, ErrorBanner, SectionTitle, Spinner, Stat } from "@/components/ui";

export default function DashboardPage() {
  const { t, unit, profile, locale, exerciseById, exName } = useApp();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<Workout | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [weight, setWeight] = useState<BodyMetric | null>(null);
  const [prs, setPrs] = useState<PersonalRecord[]>([]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [a, w, s, bm, pr] = await Promise.all([
        getActiveWorkout(),
        fetchFinishedWorkouts(),
        fetchCompletedSets(),
        sb().from("body_metrics").select("*").order("measured_at", { ascending: false }).limit(1),
        sb().from("personal_records").select("*").in("kind", ["max_weight", "e1rm"]).order("achieved_at", { ascending: false }).limit(5),
      ]);
      if (bm.error) throw bm.error;
      if (pr.error) throw pr.error;
      setActive(a);
      setWorkouts(w);
      setSets(s);
      setWeight((bm.data?.[0] as BodyMetric) ?? null);
      setPrs((pr.data ?? []) as PersonalRecord[]);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const week = useMemo(() => {
    const start = startOfWeek(new Date());
    const byWorkout = new Map<string, WorkoutSet[]>();
    for (const s of sets) {
      if (!byWorkout.has(s.workout_id)) byWorkout.set(s.workout_id, []);
      byWorkout.get(s.workout_id)!.push(s);
    }
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      return { date: d, key: dayKey(d), volume: 0, workouts: 0 };
    });
    const idx = new Map(days.map((d) => [d.key, d]));
    let count = 0;
    let vol = 0;
    for (const w of workouts) {
      const d = idx.get(dayKey(new Date(w.started_at)));
      if (!d) continue;
      const v = volume(byWorkout.get(w.id) ?? []);
      d.volume += v;
      d.workouts += 1;
      count += 1;
      vol += v;
    }
    return { days, count, vol, byWorkout };
  }, [workouts, sets]);

  if (loading) return <Spinner label={t("common.loading")} />;

  const hour = new Date().getHours();
  const greeting = t(hour < 12 ? "dash.morning" : hour < 19 ? "dash.afternoon" : "dash.evening");
  const maxDay = Math.max(1, ...week.days.map((d) => d.volume));
  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const dayLong = new Intl.DateTimeFormat(locale, { weekday: "long" });
  const dateFmt = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" });
  const todayKey = dayKey(new Date());

  return (
    <>
      <PageHeader subtitle={new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(new Date())}
        title={profile?.name ? `${greeting}, ${profile.name.split(" ")[0]}` : greeting} />
      {error ? <div className="mb-4"><ErrorBanner message={error} onRetry={() => void load()} retryLabel={t("common.retry")} /></div> : null}

      <div className="space-y-6">
        <Link href="/workout"
          className="flex h-16 items-center justify-center gap-3 rounded-card bg-accent text-[17px] font-bold text-accent-ink shadow-card transition active:scale-[0.99]">
          <Play className="h-5 w-5" fill="currentColor" aria-hidden />
          {active ? t("dash.resume", { name: active.name }) : t("dash.start")}
        </Link>

        <Card>
          <h2 className="mb-4 text-[13px] font-semibold uppercase tracking-wide text-muted">{t("dash.thisWeek")}</h2>
          <div className="grid grid-cols-3 gap-3">
            <Stat label={t("stats.workouts")} value={String(week.count)} />
            <Stat label={t("stats.volume")} value={fmtWeight(week.vol, unit, 0)} unit={unit} />
            {weight ? (
              <Stat label={t("dash.bodyWeight")} value={fmtWeight(weight.weight_kg, unit)} unit={unit} />
            ) : (
              <Stat label={t("dash.bodyWeight")} value="—" sub={<Link href="/progress?tab=body" className="font-semibold text-accent-text">{t("dash.addWeight")}</Link>} />
            )}
          </div>

          <div className="mt-6" role="img" aria-label={t("dash.weekAria", { n: week.count })}>
            <div className="flex h-24 items-end gap-2">
              {week.days.map((d) => (
                <div key={d.key} className="flex h-full flex-1 items-end" title={`${dayLong.format(d.date)}: ${fmtWeight(d.volume, unit, 0)} ${unit}`}>
                  <div
                    className={cx("w-full rounded-t-[4px] rounded-b-[2px]", d.workouts ? "bg-accent" : "bg-elevated")}
                    style={{ height: d.workouts ? `${Math.max(12, (d.volume / maxDay) * 100)}%` : "6px" }}
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              {week.days.map((d) => (
                <span key={d.key} className={cx("flex-1 text-center text-xs font-semibold", d.key === todayKey ? "text-ink" : "text-muted")}>
                  {dayFmt.format(d.date)}
                </span>
              ))}
            </div>
          </div>
        </Card>

        <section>
          <SectionTitle action={<Link href="/workout" className="text-sm font-semibold text-accent-text">{t("common.seeAll")}</Link>}>
            {t("dash.recent")}
          </SectionTitle>
          <Card className="py-2">
            {workouts.length === 0 ? (
              <Empty title={t("workout.noHistory")} hint={t("workout.noHistoryHint")} />
            ) : (
              <ul className="divide-y divide-line">
                {workouts.slice(0, 4).map((w) => {
                  const ws = week.byWorkout.get(w.id) ?? [];
                  return (
                    <li key={w.id} className="flex min-h-[60px] items-center gap-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{w.name}</span>
                        <span className="block truncate text-sm text-muted">{dateFmt.format(new Date(w.started_at))} · {fmtDuration(durationMinutes(w))}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-semibold tabular-nums text-ink">{fmtWeight(volume(ws), unit, 0)} {unit}</span>
                        <span className="block text-sm text-muted">{t("workout.nSets", { n: ws.length })}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </section>

        <section>
          <SectionTitle action={<Link href="/progress" className="inline-flex items-center text-sm font-semibold text-accent-text">{t("nav.progress")}<ChevronRight className="h-4 w-4" aria-hidden /></Link>}>
            {t("pr.title")}
          </SectionTitle>
          <Card className="py-2">
            {prs.length === 0 ? (
              <Empty icon={<Trophy className="h-6 w-6" aria-hidden />} title={t("pr.none")} hint={t("pr.noneHint")} />
            ) : (
              <ul className="divide-y divide-line">
                {prs.map((p) => (
                  <li key={p.id} className="flex min-h-[60px] items-center gap-3 py-2">
                    <Trophy className="h-5 w-5 shrink-0 text-accent-text" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{exName(exerciseById.get(p.exercise_id))}</span>
                      <span className="block truncate text-sm text-muted">{t(`pr.${p.kind}` as TKey)} · {dateFmt.format(new Date(p.achieved_at))}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-bold tabular-nums text-ink">{fmtWeight(Number(p.value), unit)} {unit}</span>
                      {p.kind === "e1rm" ? <span className="block text-xs tabular-nums text-muted">{fmtWeight(Number(p.weight_kg), unit)} × {p.reps}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      </div>
    </>
  );
}

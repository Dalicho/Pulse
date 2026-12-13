import type { PRKind, Unit, Workout, WorkoutSet } from "./types";

export const KG_PER_LB = 0.45359237;

/** Convert a stored kg value to the display unit. */
export function fromKg(kg: number, unit: Unit): number {
  return unit === "kg" ? kg : kg / KG_PER_LB;
}

/** Convert a value typed in the display unit to kg for storage. */
export function toKg(value: number, unit: Unit): number {
  return unit === "kg" ? value : value * KG_PER_LB;
}

export function round(n: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

/** Format a kg value in the display unit without trailing zeros. */
export function fmtWeight(kg: number, unit: Unit, decimals = 1): string {
  return String(round(fromKg(kg, unit), decimals));
}

/** Epley estimated one-rep max. A single rep is the lift itself. */
export function epley1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

type SetLike = Pick<WorkoutSet, "weight_kg" | "reps" | "completed">;

/**
 * Volume = Σ (weight × reps) over completed sets. For identical sets this
 * equals weight × reps × number of completed sets.
 */
export function volume(sets: SetLike[]): number {
  let total = 0;
  for (const s of sets) if (s.completed) total += Number(s.weight_kg) * s.reps;
  return total;
}

export function completedCount(sets: SetLike[]): number {
  return sets.reduce((n, s) => n + (s.completed ? 1 : 0), 0);
}

export function durationMinutes(w: Pick<Workout, "started_at" | "finished_at">): number | null {
  if (!w.finished_at) return null;
  return (new Date(w.finished_at).getTime() - new Date(w.started_at).getTime()) / 60000;
}

export function averageDurationMinutes(workouts: Pick<Workout, "started_at" | "finished_at">[]): number | null {
  const ds = workouts.map(durationMinutes).filter((d): d is number => d !== null);
  if (!ds.length) return null;
  return ds.reduce((a, b) => a + b, 0) / ds.length;
}

/** Monday 00:00 local time of the week containing `d`. */
export function startOfWeek(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - dow);
  return x;
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export interface Bucket {
  key: string;
  start: Date;
  volume: number;
  workouts: number;
  sets: number;
}

/**
 * Group finished workouts into the last `count` weeks or months (oldest first),
 * including empty periods so charts show real gaps as zero.
 */
export function bucketize(
  workouts: Pick<Workout, "id" | "started_at" | "finished_at">[],
  setsByWorkout: Map<string, SetLike[]>,
  period: "week" | "month",
  count: number,
  now: Date = new Date(),
): Bucket[] {
  const startFn = period === "week" ? startOfWeek : startOfMonth;
  const buckets: Bucket[] = [];
  const cursor = startFn(now);
  for (let i = 0; i < count; i++) {
    const start = new Date(cursor);
    buckets.unshift({ key: dayKey(start), start, volume: 0, workouts: 0, sets: 0 });
    if (period === "week") cursor.setDate(cursor.getDate() - 7);
    else cursor.setMonth(cursor.getMonth() - 1);
  }
  const index = new Map(buckets.map((b) => [b.key, b]));
  for (const w of workouts) {
    if (!w.finished_at) continue;
    const b = index.get(dayKey(startFn(new Date(w.started_at))));
    if (!b) continue;
    const sets = setsByWorkout.get(w.id) ?? [];
    b.workouts += 1;
    b.volume += volume(sets);
    b.sets += completedCount(sets);
  }
  return buckets;
}

export interface Bests {
  maxWeight: number;
  maxE1rm: number;
  /** key: weight in kg rounded to 2 decimals → best reps at that weight */
  repsAtWeight: Map<string, number>;
}

export const weightKey = (kg: number) => Number(kg).toFixed(2);

export function emptyBests(): Bests {
  return { maxWeight: 0, maxE1rm: 0, repsAtWeight: new Map() };
}

/** Bests for ONE exercise. Callers must pass sets of a single exercise only. */
export function computeBests(sets: SetLike[]): Bests {
  const b = emptyBests();
  for (const s of sets) {
    if (!s.completed || s.reps <= 0) continue;
    const w = Number(s.weight_kg);
    if (w > b.maxWeight) b.maxWeight = w;
    const e = epley1RM(w, s.reps);
    if (e > b.maxE1rm) b.maxE1rm = e;
    const k = weightKey(w);
    if (s.reps > (b.repsAtWeight.get(k) ?? 0)) b.repsAtWeight.set(k, s.reps);
  }
  return b;
}

/**
 * Which records does `set` break relative to `prior` bests of the same exercise?
 * A record means beating an earlier best, so the very first set of an exercise
 * sets the baseline and is not flagged. Likewise "max reps at weight" only counts
 * when that weight has been lifted before.
 */
export function detectPRs(set: Pick<WorkoutSet, "weight_kg" | "reps">, prior: Bests): PRKind[] {
  const out: PRKind[] = [];
  const w = Number(set.weight_kg);
  if (set.reps <= 0) return out;
  if (prior.maxWeight > 0 && w > prior.maxWeight) out.push("max_weight");
  const e = epley1RM(w, set.reps);
  if (prior.maxE1rm > 0 && e > prior.maxE1rm + 1e-9) out.push("e1rm");
  const prevReps = prior.repsAtWeight.get(weightKey(w));
  if (prevReps !== undefined && set.reps > prevReps) out.push("max_reps_at_weight");
  return out;
}

export interface SessionSummary {
  workoutId: string;
  date: string;
  topWeight: number;
  topReps: number;
  bestE1rm: number;
  volume: number;
  sets: number;
  totalReps: number;
}

/** Per-workout summary for ONE exercise, oldest first. */
export function sessionSummaries(
  sets: (SetLike & Pick<WorkoutSet, "workout_id">)[],
  workoutDate: Map<string, string>,
): SessionSummary[] {
  const by = new Map<string, SessionSummary>();
  for (const s of sets) {
    if (!s.completed) continue;
    const date = workoutDate.get(s.workout_id);
    if (!date) continue;
    let x = by.get(s.workout_id);
    if (!x) {
      x = { workoutId: s.workout_id, date, topWeight: 0, topReps: 0, bestE1rm: 0, volume: 0, sets: 0, totalReps: 0 };
      by.set(s.workout_id, x);
    }
    const w = Number(s.weight_kg);
    if (w > x.topWeight || (w === x.topWeight && s.reps > x.topReps)) {
      x.topWeight = w;
      x.topReps = s.reps;
    }
    x.bestE1rm = Math.max(x.bestE1rm, epley1RM(w, s.reps));
    x.volume += w * s.reps;
    x.sets += 1;
    x.totalReps += s.reps;
  }
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function pctChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return ((current - previous) / previous) * 100;
}

export function fmtDuration(minutes: number | null): string {
  if (minutes === null) return "—";
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

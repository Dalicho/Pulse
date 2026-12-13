import { sb } from "./supabase";
import { computeBests, epley1RM, weightKey } from "./calc";
import type { RoutineExercise, Workout, WorkoutSet } from "./types";

const PAGE = 1000;

/** Fetch every row of a query, paging past PostgREST's row limit. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchAll<T>(build: () => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export const num = (s: WorkoutSet): WorkoutSet => ({ ...s, weight_kg: Number(s.weight_kg) });

export async function getActiveWorkout(): Promise<Workout | null> {
  const { data, error } = await sb()
    .from("workouts").select("*").is("finished_at", null).order("started_at", { ascending: false }).limit(1);
  if (error) throw error;
  return (data?.[0] as Workout) ?? null;
}

export async function fetchFinishedWorkouts(): Promise<Workout[]> {
  return fetchAll<Workout>(() =>
    sb().from("workouts").select("*").not("finished_at", "is", null).order("started_at", { ascending: false }),
  );
}

/** Completed sets belonging to finished workouts only. */
export async function fetchCompletedSets(): Promise<WorkoutSet[]> {
  const rows = await fetchAll<WorkoutSet>(() =>
    sb().from("workout_sets")
      .select("*, workouts!inner(finished_at)")
      .eq("completed", true)
      .not("workouts.finished_at", "is", null)
      .order("performed_at", { ascending: true }),
  );
  return rows.map(num);
}

export interface PrefillSet {
  exercise_id: string;
  exercise_order: number;
  set_number: number;
  weight_kg: number;
  reps: number;
}

/** Create a workout (optionally pre-filled). Fails clearly if one is already in progress. */
export async function startWorkout(name: string, routineId: string | null, prefill: PrefillSet[] = []): Promise<Workout> {
  const active = await getActiveWorkout();
  if (active) throw new Error("ACTIVE_WORKOUT_EXISTS");
  const { data, error } = await sb()
    .from("workouts").insert({ name, routine_id: routineId }).select().single();
  if (error) throw error;
  const workout = data as Workout;
  if (prefill.length) {
    const { error: e2 } = await sb().from("workout_sets").insert(
      prefill.map((p) => ({ ...p, workout_id: workout.id, completed: false })),
    );
    if (e2) {
      await sb().from("workouts").delete().eq("id", workout.id);
      throw e2;
    }
  }
  return workout;
}

export function prefillFromRoutine(items: RoutineExercise[]): PrefillSet[] {
  const out: PrefillSet[] = [];
  [...items].sort((a, b) => a.position - b.position).forEach((it, order) => {
    for (let n = 1; n <= it.target_sets; n++) {
      out.push({
        exercise_id: it.exercise_id,
        exercise_order: order,
        set_number: n,
        weight_kg: Number(it.suggested_weight_kg ?? 0),
        reps: it.target_reps,
      });
    }
  });
  return out;
}

/**
 * Rebuild personal_records for the given exercises from the real set history.
 * Each exercise is computed on its own — records never mix exercises.
 */
export async function rebuildPRs(exerciseIds: string[]): Promise<void> {
  const ids = [...new Set(exerciseIds)];
  if (!ids.length) return;
  const rows = await fetchAll<WorkoutSet>(() =>
    sb().from("workout_sets")
      .select("*, workouts!inner(finished_at)")
      .eq("completed", true)
      .in("exercise_id", ids)
      .not("workouts.finished_at", "is", null)
      .order("performed_at", { ascending: true }),
  );
  const sets = rows.map(num);
  const records: Record<string, unknown>[] = [];
  for (const id of ids) {
    const own = sets.filter((s) => s.exercise_id === id && s.reps > 0);
    if (!own.length) continue;
    const bests = computeBests(own);
    const rec = (kind: string, s: WorkoutSet, value: number, ref = 0) => records.push({
      exercise_id: id, kind, ref_weight_kg: ref, value: Math.round(value * 100) / 100,
      weight_kg: s.weight_kg, reps: s.reps, workout_id: s.workout_id, achieved_at: s.performed_at,
    });
    // earliest set that reached each best = the date the record was achieved
    const mw = own.find((s) => s.weight_kg === bests.maxWeight);
    if (mw && bests.maxWeight > 0) rec("max_weight", mw, bests.maxWeight);
    const e1 = own.find((s) => Math.abs(epley1RM(s.weight_kg, s.reps) - bests.maxE1rm) < 1e-9);
    if (e1 && bests.maxE1rm > 0) rec("e1rm", e1, bests.maxE1rm);
    for (const [k, reps] of bests.repsAtWeight) {
      const s = own.find((x) => weightKey(x.weight_kg) === k && x.reps === reps);
      if (s) rec("max_reps_at_weight", s, reps, Number(k));
    }
  }
  const del = await sb().from("personal_records").delete().in("exercise_id", ids);
  if (del.error) throw del.error;
  for (let i = 0; i < records.length; i += 500) {
    const { error } = await sb().from("personal_records").insert(records.slice(i, i + 500));
    if (error) throw error;
  }
}

/** Delete a workout and bring personal records back in line with what remains. */
export async function deleteWorkout(workoutId: string): Promise<void> {
  const { data, error } = await sb().from("workout_sets").select("exercise_id").eq("workout_id", workoutId);
  if (error) throw error;
  const ids = (data ?? []).map((r: { exercise_id: string }) => r.exercise_id);
  const del = await sb().from("workouts").delete().eq("id", workoutId);
  if (del.error) throw del.error;
  await rebuildPRs(ids);
}

export function errMsg(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

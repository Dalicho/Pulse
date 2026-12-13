export type Unit = "kg" | "lb";
export type Theme = "system" | "light" | "dark";
export type Locale = "en" | "es";

export const MUSCLE_GROUPS = [
  "chest", "back", "shoulders", "biceps", "triceps",
  "quadriceps", "hamstrings", "glutes", "calves", "abs",
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EQUIPMENT = [
  "barbell", "dumbbell", "machine", "cable", "bodyweight", "kettlebell", "band", "other",
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const CATEGORIES = ["compound", "isolation"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Profile {
  id: string;
  name: string | null;
  age: number | null;
  height_cm: number | null;
  goals: string | null;
  unit: Unit;
  theme: Theme;
  locale: Locale;
}

export interface Exercise {
  id: string;
  user_id: string | null;
  name: string;
  name_es: string | null;
  muscle_group: MuscleGroup;
  equipment: Equipment;
  category: Category;
  instructions: string | null;
  instructions_es: string | null;
  image_url: string | null;
}

export interface Routine {
  id: string;
  name: string;
  created_at: string;
}

export interface RoutineExercise {
  id: string;
  routine_id: string;
  exercise_id: string;
  day_label: string;
  position: number;
  target_sets: number;
  target_reps: number;
  suggested_weight_kg: number | null;
}

export interface Workout {
  id: string;
  routine_id: string | null;
  name: string;
  started_at: string;
  finished_at: string | null;
}

export interface WorkoutSet {
  id: string;
  workout_id: string;
  exercise_id: string;
  exercise_order: number;
  set_number: number;
  weight_kg: number;
  reps: number;
  completed: boolean;
  rest_seconds: number | null;
  performed_at: string;
}

export interface BodyMetric {
  id: string;
  weight_kg: number;
  measured_at: string;
}

export type PRKind = "max_weight" | "max_reps_at_weight" | "e1rm";

export interface PersonalRecord {
  id: string;
  exercise_id: string;
  kind: PRKind;
  ref_weight_kg: number;
  value: number;
  weight_kg: number;
  reps: number;
  workout_id: string | null;
  achieved_at: string;
}

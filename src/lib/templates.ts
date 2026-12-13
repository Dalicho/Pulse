/** Sample routines. Exercises are matched by their catalog (English) name. */
export interface TemplateItem {
  exercise: string;
  sets: number;
  reps: number;
}
export interface RoutineTemplate {
  key: "push" | "pull" | "legs" | "upper" | "lower";
  items: TemplateItem[];
}

export const ROUTINE_TEMPLATES: RoutineTemplate[] = [
  {
    key: "push",
    items: [
      { exercise: "Barbell Bench Press", sets: 4, reps: 8 },
      { exercise: "Overhead Press", sets: 3, reps: 8 },
      { exercise: "Incline Dumbbell Press", sets: 3, reps: 10 },
      { exercise: "Lateral Raise", sets: 3, reps: 15 },
      { exercise: "Triceps Pushdown", sets: 3, reps: 12 },
    ],
  },
  {
    key: "pull",
    items: [
      { exercise: "Deadlift", sets: 3, reps: 5 },
      { exercise: "Pull-Up", sets: 3, reps: 8 },
      { exercise: "Barbell Row", sets: 3, reps: 10 },
      { exercise: "Face Pull", sets: 3, reps: 15 },
      { exercise: "Barbell Curl", sets: 3, reps: 12 },
    ],
  },
  {
    key: "legs",
    items: [
      { exercise: "Back Squat", sets: 4, reps: 6 },
      { exercise: "Romanian Deadlift", sets: 3, reps: 10 },
      { exercise: "Leg Press", sets: 3, reps: 12 },
      { exercise: "Lying Leg Curl", sets: 3, reps: 12 },
      { exercise: "Standing Calf Raise", sets: 4, reps: 15 },
    ],
  },
  {
    key: "upper",
    items: [
      { exercise: "Barbell Bench Press", sets: 4, reps: 8 },
      { exercise: "Barbell Row", sets: 4, reps: 8 },
      { exercise: "Dumbbell Shoulder Press", sets: 3, reps: 10 },
      { exercise: "Lat Pulldown", sets: 3, reps: 10 },
      { exercise: "Dumbbell Curl", sets: 3, reps: 12 },
      { exercise: "Triceps Pushdown", sets: 3, reps: 12 },
    ],
  },
  {
    key: "lower",
    items: [
      { exercise: "Back Squat", sets: 4, reps: 8 },
      { exercise: "Hip Thrust", sets: 3, reps: 10 },
      { exercise: "Leg Extension", sets: 3, reps: 12 },
      { exercise: "Seated Leg Curl", sets: 3, reps: 12 },
      { exercise: "Seated Calf Raise", sets: 3, reps: 15 },
      { exercise: "Hanging Leg Raise", sets: 3, reps: 12 },
    ],
  },
];

-- PULSE — initial schema
-- Run once in Supabase: SQL Editor → paste → Run (or `supabase db push`).

create extension if not exists "pgcrypto";

-- ───────────────────────────── profiles ─────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text check (name is null or char_length(name) <= 80),
  age int check (age is null or age between 10 and 110),
  height_cm numeric(5,1) check (height_cm is null or height_cm between 80 and 260),
  goals text check (goals is null or char_length(goals) <= 500),
  unit text not null default 'kg' check (unit in ('kg', 'lb')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  locale text not null default 'en' check (locale in ('en', 'es')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Create a profile row automatically for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, locale)
  values (
    new.id,
    nullif(left(new.raw_user_meta_data ->> 'name', 80), ''),
    case when new.raw_user_meta_data ->> 'locale' in ('en', 'es')
         then new.raw_user_meta_data ->> 'locale' else 'en' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────────── body_metrics ─────────────────────────
create table public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  weight_kg numeric(5,2) not null check (weight_kg between 20 and 400),
  measured_at timestamptz not null default now()
);
create index body_metrics_user_idx on public.body_metrics (user_id, measured_at desc);

-- ───────────────────────────── exercises ────────────────────────────
-- user_id IS NULL  → shared catalog entry (read-only for everyone)
-- user_id = a user → that user's custom exercise (private)
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  name_es text check (name_es is null or char_length(name_es) <= 80),
  muscle_group text not null check (muscle_group in
    ('chest','back','shoulders','biceps','triceps','quadriceps','hamstrings','glutes','calves','abs')),
  equipment text not null check (equipment in
    ('barbell','dumbbell','machine','cable','bodyweight','kettlebell','band','other')),
  category text not null check (category in ('compound','isolation')),
  instructions text check (instructions is null or char_length(instructions) <= 2000),
  instructions_es text check (instructions_es is null or char_length(instructions_es) <= 2000),
  image_url text check (image_url is null or image_url ~* '^https://'),
  created_at timestamptz not null default now()
);
create unique index exercises_catalog_name_idx on public.exercises (lower(name)) where user_id is null;
create index exercises_user_idx on public.exercises (user_id);

create table public.exercise_favorites (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

-- ───────────────────────────── routines ─────────────────────────────
create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index routines_user_idx on public.routines (user_id);

create table public.routine_exercises (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  day_label text not null default 'Day 1' check (char_length(day_label) between 1 and 40),
  position int not null default 0 check (position >= 0),
  target_sets int not null default 3 check (target_sets between 1 and 20),
  target_reps int not null default 10 check (target_reps between 1 and 200),
  suggested_weight_kg numeric(6,2) check (suggested_weight_kg is null or suggested_weight_kg between 0 and 1000)
);
create index routine_exercises_routine_idx on public.routine_exercises (routine_id, day_label, position);

-- ───────────────────────────── workouts ─────────────────────────────
create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  routine_id uuid references public.routines (id) on delete set null,
  name text not null check (char_length(name) between 1 and 80),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  check (finished_at is null or finished_at >= started_at)
);
create index workouts_user_idx on public.workouts (user_id, started_at desc);
-- At most one in-progress workout per user.
create unique index workouts_one_active_idx on public.workouts (user_id) where finished_at is null;

create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id),
  exercise_order int not null default 0 check (exercise_order >= 0),
  set_number int not null check (set_number between 1 and 100),
  weight_kg numeric(6,2) not null default 0 check (weight_kg between 0 and 1000),
  reps int not null default 0 check (reps between 0 and 1000),
  completed boolean not null default false,
  rest_seconds int check (rest_seconds is null or rest_seconds between 0 and 3600),
  performed_at timestamptz not null default now()
);
create index workout_sets_workout_idx on public.workout_sets (workout_id, exercise_order, set_number);
create index workout_sets_user_exercise_idx on public.workout_sets (user_id, exercise_id, performed_at desc);

-- ───────────────────────────── personal_records ─────────────────────
-- kind = max_weight          → value = kg,   ref_weight_kg = 0
-- kind = e1rm (Epley)        → value = kg,   ref_weight_kg = 0
-- kind = max_reps_at_weight  → value = reps, ref_weight_kg = the weight
create table public.personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  kind text not null check (kind in ('max_weight', 'max_reps_at_weight', 'e1rm')),
  ref_weight_kg numeric(6,2) not null default 0,
  value numeric(8,2) not null check (value >= 0),
  weight_kg numeric(6,2) not null,
  reps int not null,
  workout_id uuid references public.workouts (id) on delete set null,
  achieved_at timestamptz not null,
  unique (user_id, exercise_id, kind, ref_weight_kg)
);
create index personal_records_user_idx on public.personal_records (user_id, achieved_at desc);

-- ───────────────────────────── updated_at ───────────────────────────
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger routines_touch before update on public.routines
  for each row execute function public.touch_updated_at();

-- ───────────────────────────── Row Level Security ───────────────────
alter table public.profiles enable row level security;
alter table public.body_metrics enable row level security;
alter table public.exercises enable row level security;
alter table public.exercise_favorites enable row level security;
alter table public.routines enable row level security;
alter table public.routine_exercises enable row level security;
alter table public.workouts enable row level security;
alter table public.workout_sets enable row level security;
alter table public.personal_records enable row level security;

create policy "profiles: own row" on public.profiles
  for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "body_metrics: own rows" on public.body_metrics
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Catalog is readable by every signed-in user; custom exercises only by their owner.
create policy "exercises: read catalog and own" on public.exercises
  for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
create policy "exercises: insert own" on public.exercises
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "exercises: update own" on public.exercises
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "exercises: delete own" on public.exercises
  for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "favorites: own rows" on public.exercise_favorites
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "routines: own rows" on public.routines
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Child rows must belong to the user AND hang off a parent the user owns.
create policy "routine_exercises: own rows" on public.routine_exercises
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.routines r where r.id = routine_id and r.user_id = (select auth.uid()))
  );

create policy "workouts: own rows" on public.workouts
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "workout_sets: own rows" on public.workout_sets
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.workouts w where w.id = workout_id and w.user_id = (select auth.uid()))
  );

create policy "personal_records: own rows" on public.personal_records
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────────────────────── Shared exercise catalog ──────────────
insert into public.exercises (user_id, name, name_es, muscle_group, equipment, category, instructions, instructions_es) values
(null,'Barbell Bench Press','Press de banca con barra','chest','barbell','compound','Lie on the bench with feet flat. Lower the bar to mid-chest under control, then press up until the elbows are extended.','Acuéstate en el banco con los pies apoyados. Baja la barra al centro del pecho con control y empuja hasta extender los codos.'),
(null,'Incline Dumbbell Press','Press inclinado con mancuernas','chest','dumbbell','compound','Set the bench to 30–45°. Press the dumbbells up from chest level and lower them slowly.','Ajusta el banco a 30–45°. Empuja las mancuernas desde el pecho y bájalas despacio.'),
(null,'Dumbbell Bench Press','Press de banca con mancuernas','chest','dumbbell','compound','Lie flat, press both dumbbells up over the chest and lower until the upper arms are parallel to the floor.','Acostado, empuja ambas mancuernas sobre el pecho y baja hasta que los brazos queden paralelos al suelo.'),
(null,'Cable Fly','Aperturas en polea','chest','cable','isolation','With a slight bend in the elbows, bring the handles together in front of the chest and return slowly.','Con los codos ligeramente flexionados, junta las manijas frente al pecho y regresa despacio.'),
(null,'Chest Dip','Fondos para pecho','chest','bodyweight','compound','Lean the torso forward, lower until the shoulders are just below the elbows, then press up.','Inclina el torso hacia adelante, baja hasta que los hombros queden bajo los codos y empuja.'),
(null,'Push-Up','Flexiones','chest','bodyweight','compound','Keep the body in a straight line. Lower the chest to the floor and press back up.','Mantén el cuerpo en línea recta. Baja el pecho al suelo y empuja.'),
(null,'Pec Deck','Contractora de pecho','chest','machine','isolation','Bring the arms together in front of the chest, squeeze, and return under control.','Junta los brazos frente al pecho, aprieta y regresa con control.'),
(null,'Deadlift','Peso muerto','back','barbell','compound','Hinge at the hips with a neutral spine, grip the bar, and stand up by driving through the floor.','Flexiona la cadera con la espalda neutra, agarra la barra y levántate empujando el suelo.'),
(null,'Pull-Up','Dominadas','back','bodyweight','compound','Hang with an overhand grip and pull until the chin clears the bar. Lower fully.','Cuélgate con agarre prono y sube hasta pasar la barbilla sobre la barra. Baja por completo.'),
(null,'Lat Pulldown','Jalón al pecho','back','cable','compound','Pull the bar to the upper chest, driving the elbows down, then return slowly.','Jala la barra al pecho superior llevando los codos hacia abajo y regresa despacio.'),
(null,'Barbell Row','Remo con barra','back','barbell','compound','Hinge forward with a flat back and row the bar to the lower ribs.','Inclínate con la espalda recta y lleva la barra a las costillas inferiores.'),
(null,'Seated Cable Row','Remo sentado en polea','back','cable','compound','Sit tall and pull the handle to the abdomen, squeezing the shoulder blades together.','Siéntate erguido y jala la manija al abdomen juntando los omóplatos.'),
(null,'Dumbbell Row','Remo con mancuerna','back','dumbbell','compound','Support one hand on a bench and row the dumbbell toward the hip.','Apoya una mano en el banco y lleva la mancuerna hacia la cadera.'),
(null,'Face Pull','Face pull','back','cable','isolation','Pull the rope toward the face with elbows high, rotating the hands outward.','Jala la cuerda hacia la cara con los codos altos, rotando las manos hacia afuera.'),
(null,'Overhead Press','Press militar','shoulders','barbell','compound','Press the bar from the upper chest to overhead, keeping the core braced.','Empuja la barra desde el pecho superior hasta arriba de la cabeza con el abdomen firme.'),
(null,'Dumbbell Shoulder Press','Press de hombros con mancuernas','shoulders','dumbbell','compound','Press the dumbbells overhead from shoulder height and lower under control.','Empuja las mancuernas desde los hombros hasta arriba y baja con control.'),
(null,'Lateral Raise','Elevaciones laterales','shoulders','dumbbell','isolation','Raise the dumbbells out to the sides until the arms are parallel to the floor.','Eleva las mancuernas a los lados hasta que los brazos queden paralelos al suelo.'),
(null,'Rear Delt Fly','Pájaros','shoulders','dumbbell','isolation','Hinge forward and raise the dumbbells out to the sides, leading with the elbows.','Inclínate y eleva las mancuernas a los lados guiando con los codos.'),
(null,'Cable Lateral Raise','Elevación lateral en polea','shoulders','cable','isolation','Raise the handle across the body out to the side until shoulder height.','Eleva la manija hacia el lado hasta la altura del hombro.'),
(null,'Barbell Curl','Curl con barra','biceps','barbell','isolation','Curl the bar toward the shoulders with the elbows fixed at the sides.','Flexiona la barra hacia los hombros con los codos fijos a los lados.'),
(null,'Dumbbell Curl','Curl con mancuernas','biceps','dumbbell','isolation','Curl the dumbbells while rotating the palms upward.','Flexiona las mancuernas girando las palmas hacia arriba.'),
(null,'Hammer Curl','Curl martillo','biceps','dumbbell','isolation','Curl the dumbbells with a neutral grip, palms facing each other.','Flexiona las mancuernas con agarre neutro, palmas enfrentadas.'),
(null,'Preacher Curl','Curl predicador','biceps','machine','isolation','Rest the arms on the pad and curl, lowering fully each rep.','Apoya los brazos en el cojín y flexiona, bajando por completo.'),
(null,'Cable Curl','Curl en polea','biceps','cable','isolation','Curl the bar toward the shoulders keeping constant tension.','Flexiona la barra hacia los hombros manteniendo la tensión.'),
(null,'Triceps Pushdown','Extensión de tríceps en polea','triceps','cable','isolation','Push the bar down until the elbows are fully extended, keeping them at the sides.','Empuja la barra hacia abajo hasta extender los codos, manteniéndolos a los lados.'),
(null,'Skull Crusher','Press francés','triceps','barbell','isolation','Lower the bar toward the forehead by bending the elbows, then extend.','Baja la barra hacia la frente flexionando los codos y extiende.'),
(null,'Overhead Triceps Extension','Extensión de tríceps sobre la cabeza','triceps','dumbbell','isolation','Lower the dumbbell behind the head and extend the elbows overhead.','Baja la mancuerna detrás de la cabeza y extiende los codos.'),
(null,'Close-Grip Bench Press','Press de banca agarre cerrado','triceps','barbell','compound','Bench press with hands shoulder-width apart and elbows close to the body.','Press de banca con las manos al ancho de los hombros y los codos pegados.'),
(null,'Triceps Dip','Fondos para tríceps','triceps','bodyweight','compound','Keep the torso upright, lower until the elbows reach 90°, then press up.','Mantén el torso erguido, baja hasta 90° en los codos y empuja.'),
(null,'Back Squat','Sentadilla con barra','quadriceps','barbell','compound','With the bar on the upper back, sit down and back until the hips are below parallel, then stand.','Con la barra en la espalda alta, baja hasta romper el paralelo y levántate.'),
(null,'Front Squat','Sentadilla frontal','quadriceps','barbell','compound','Hold the bar on the front of the shoulders with elbows high and squat upright.','Sostén la barra al frente de los hombros con los codos altos y baja erguido.'),
(null,'Leg Press','Prensa de piernas','quadriceps','machine','compound','Lower the platform until the knees reach about 90°, then press without locking out hard.','Baja la plataforma hasta unos 90° en las rodillas y empuja sin bloquear.'),
(null,'Leg Extension','Extensión de piernas','quadriceps','machine','isolation','Extend the knees until the legs are straight, pause, and lower slowly.','Extiende las rodillas hasta estirar las piernas, pausa y baja despacio.'),
(null,'Bulgarian Split Squat','Sentadilla búlgara','quadriceps','dumbbell','compound','Rear foot on a bench, lower the back knee toward the floor and drive up through the front leg.','Pie trasero en el banco, baja la rodilla trasera y sube con la pierna delantera.'),
(null,'Walking Lunge','Zancadas caminando','quadriceps','dumbbell','compound','Step forward and lower until both knees reach 90°, then step through.','Da un paso y baja hasta 90° en ambas rodillas, luego avanza.'),
(null,'Romanian Deadlift','Peso muerto rumano','hamstrings','barbell','compound','With soft knees, hinge at the hips and lower the bar along the legs until the hamstrings stretch.','Con rodillas semiflexionadas, flexiona la cadera y baja la barra por las piernas.'),
(null,'Lying Leg Curl','Curl femoral acostado','hamstrings','machine','isolation','Curl the pad toward the glutes and lower under control.','Flexiona el rodillo hacia los glúteos y baja con control.'),
(null,'Seated Leg Curl','Curl femoral sentado','hamstrings','machine','isolation','Curl the pad down and back, pausing at full contraction.','Flexiona el rodillo hacia abajo y atrás, pausando en la contracción.'),
(null,'Good Morning','Buenos días','hamstrings','barbell','compound','Bar on the upper back, hinge forward with a neutral spine and return.','Barra en la espalda alta, inclínate con la espalda neutra y regresa.'),
(null,'Hip Thrust','Hip thrust','glutes','barbell','compound','Upper back on a bench, drive the hips up until the torso is parallel to the floor.','Espalda alta en el banco, eleva la cadera hasta quedar paralelo al suelo.'),
(null,'Glute Bridge','Puente de glúteos','glutes','bodyweight','isolation','Lying on the floor, drive the hips up and squeeze the glutes at the top.','Acostado, eleva la cadera y aprieta los glúteos arriba.'),
(null,'Cable Kickback','Patada de glúteo en polea','glutes','cable','isolation','Kick the leg straight back against the cable without arching the lower back.','Lleva la pierna hacia atrás contra la polea sin arquear la espalda baja.'),
(null,'Hip Abduction','Abducción de cadera','glutes','machine','isolation','Push the knees apart against the pads and return slowly.','Separa las rodillas contra los cojines y regresa despacio.'),
(null,'Standing Calf Raise','Elevación de talones de pie','calves','machine','isolation','Rise onto the toes as high as possible, pause, and lower to a full stretch.','Sube sobre las puntas lo más alto posible, pausa y baja al estiramiento completo.'),
(null,'Seated Calf Raise','Elevación de talones sentado','calves','machine','isolation','With knees bent, raise the heels and lower slowly.','Con las rodillas flexionadas, eleva los talones y baja despacio.'),
(null,'Plank','Plancha','abs','bodyweight','isolation','Hold a straight line from head to heels on forearms and toes. Log seconds as repetitions.','Mantén una línea recta de cabeza a talones sobre antebrazos y pies. Registra los segundos como repeticiones.'),
(null,'Hanging Leg Raise','Elevación de piernas colgado','abs','bodyweight','isolation','Hang from a bar and raise the legs to hip height without swinging.','Cuélgate de la barra y eleva las piernas a la altura de la cadera sin balanceo.'),
(null,'Cable Crunch','Crunch en polea','abs','cable','isolation','Kneel and crunch the rope down by flexing the spine.','De rodillas, lleva la cuerda hacia abajo flexionando la columna.'),
(null,'Crunch','Crunch abdominal','abs','bodyweight','isolation','Curl the shoulders off the floor and lower slowly.','Despega los hombros del suelo y baja despacio.'),
(null,'Ab Wheel Rollout','Rueda abdominal','abs','other','compound','Roll forward with a braced core as far as you can control, then pull back.','Rueda hacia adelante con el abdomen firme hasta donde controles y regresa.');

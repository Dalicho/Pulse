# PULSE — Strength & Workout Tracker

Log gym workouts, track sets/reps/weight, build routines, and follow strength progression and personal records.
Next.js (App Router) · React · TypeScript · Tailwind CSS · Supabase (Postgres + Auth + RLS) · Recharts · Lucide · PWA · English/Spanish.

## Setup

1. **Create a Supabase project** at <https://supabase.com>.
2. **Run the schema**: Supabase → SQL Editor → paste the contents of `supabase/migrations/0001_init.sql` → Run.
   It creates all tables, foreign keys, Row Level Security policies, the profile-on-signup trigger and the shared exercise catalog (50 exercises).
3. **Environment variables** — copy `.env.example` to `.env.local` and fill in (Supabase → Project Settings → API):

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR-ANON-PUBLIC-KEY
   ```

   Only the public anon key is used; never put the `service_role` key in this app.
4. **Auth settings** (Supabase → Authentication):
   - Email provider enabled (default). If "Confirm email" is on, new users must click the email link before signing in.
   - URL Configuration → set **Site URL** to your deployed URL (and `http://localhost:3000` for local dev).
5. **Run**

   ```bash
   npm install
   npm run dev        # http://localhost:3000
   npm run build && npm start
   ```

Without the two variables the app shows a setup screen instead of pretending to work.

## Deploy (Vercel)

Import the repo in Vercel, add the two environment variables, deploy. The PWA is installable from the browser menu
(iOS: Share → Add to Home Screen; Android/Chrome: Install app). The service worker caches only the app shell — workout data always goes to Supabase, so logging requires a connection.

## What has and hasn't been verified

- `npm test` — unit tests for volume, Epley 1RM, PR detection, week/month bucketing, unit conversion.
- The SQL migration and RLS policies were executed against an embedded Postgres with two users (data isolation, read-only catalog, constraints).
- The full UI flow was run in a headless browser against that database through a stand-in API.
- **Not verified:** a real hosted Supabase project (no credentials were available). Run through sign-up → log a workout → refresh once after connecting yours.

## Data model

`profiles`, `body_metrics`, `exercises` (+ `exercise_favorites`), `routines`, `routine_exercises`, `workouts`, `workout_sets`, `personal_records`.
All weights are stored in kilograms; pounds are a display conversion. Every user-owned table has RLS restricting rows to `auth.uid()`; catalog exercises (`user_id is null`) are readable by all signed-in users and writable by none.

## Calculations

- **Volume** = Σ weight × reps over completed sets (= weight × reps × sets for identical sets). Only finished workouts count.
- **Estimated 1RM** = Epley: `weight × (1 + reps / 30)`; a single rep is the lift itself.
- **Personal records** per exercise: max weight, best estimated 1RM, most reps at a given weight. Rebuilt from real set history whenever a workout is finished or deleted. The first set ever logged for an exercise sets the baseline and is not announced as a record.
- Weeks start on Monday, in the device's time zone.

## Structure

```
supabase/migrations/0001_init.sql   schema, RLS, catalog seed
src/lib/        supabase client, app context (auth/profile/i18n/theme), calc + tests, data helpers
src/components/ app shell, UI kit, exercise library, active workout, rest timer, charts
src/app/        dashboard (/), workout, routines, progress, profile, library, login
public/         manifest, service worker, icons
```

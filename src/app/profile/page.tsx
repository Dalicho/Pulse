"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { BookOpen, ChevronRight, Download, LogOut } from "lucide-react";
import { useApp } from "@/lib/app";
import { sb } from "@/lib/supabase";
import { errMsg, fetchAll } from "@/lib/data";
import { fmtWeight, fromKg, toKg } from "@/lib/calc";
import type { BodyMetric, Locale, Theme, Unit } from "@/lib/types";
import { PageHeader } from "@/components/AppShell";
import { Button, Card, Confirm, ErrorBanner, Field, NumInput, SectionTitle, Segmented } from "@/components/ui";

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export default function ProfilePage() {
  const { t, profile, unit, theme, locale, session, setTheme, setLocale, updateProfile, exerciseById } = useApp();
  const [name, setName] = useState(profile?.name ?? "");
  const [age, setAge] = useState(profile?.age ? String(profile.age) : "");
  const [height, setHeight] = useState(profile?.height_cm ? String(profile.height_cm) : "");
  const [goals, setGoals] = useState(profile?.goals ?? "");
  const [errors, setErrors] = useState<{ age?: string; height?: string }>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [weight, setWeight] = useState<BodyMetric | null>(null);
  const [newWeight, setNewWeight] = useState<number | null>(null);
  const [weightErr, setWeightErr] = useState<string | null>(null);
  const [weightBusy, setWeightBusy] = useState(false);

  const [pw, setPw] = useState("");
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [pwOk, setPwOk] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);

  const [exporting, setExporting] = useState<null | "json" | "csv">(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);

  async function loadWeight() {
    const { data } = await sb().from("body_metrics").select("*").order("measured_at", { ascending: false }).limit(1);
    setWeight((data?.[0] as BodyMetric) ?? null);
  }
  useEffect(() => { void loadWeight(); }, []);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    const errs: typeof errors = {};
    const a = age.trim() === "" ? null : Number(age);
    const h = height.trim() === "" ? null : Number(height.replace(",", "."));
    if (a !== null && (!Number.isInteger(a) || a < 10 || a > 110)) errs.age = t("profile.err.age");
    if (h !== null && (!Number.isFinite(h) || h < 80 || h > 260)) errs.height = t("profile.err.height");
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setError(null);
    try {
      await updateProfile({ name: name.trim() || null, age: a, height_cm: h, goals: goals.trim() || null });
      setSaved(true);
    } catch (e2) {
      setError(errMsg(e2));
    } finally {
      setSaving(false);
    }
  }

  async function saveWeight(e: FormEvent) {
    e.preventDefault();
    const kg = newWeight === null ? 0 : toKg(newWeight, unit);
    if (kg < 20 || kg > 400) return setWeightErr(t("body.err"));
    setWeightErr(null);
    setWeightBusy(true);
    const { error: err } = await sb().from("body_metrics").insert({ weight_kg: Math.round(kg * 100) / 100 });
    setWeightBusy(false);
    if (err) return setError(err.message);
    setNewWeight(null);
    await loadWeight();
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setPwOk(false);
    if (pw.length < 8) return setPwErr(t("auth.err.password"));
    setPwErr(null);
    setPwBusy(true);
    const { error: err } = await sb().auth.updateUser({ password: pw });
    setPwBusy(false);
    if (err) return setPwErr(err.message);
    setPw("");
    setPwOk(true);
  }

  async function exportData(kind: "json" | "csv") {
    setExporting(kind);
    setError(null);
    try {
      const all = <T,>(table: string, order: string) => fetchAll<T>(() => sb().from(table).select("*").order(order));
      const stamp = new Date().toISOString().slice(0, 10);
      if (kind === "csv") {
        type Row = { workout_id: string; exercise_id: string; set_number: number; weight_kg: number; reps: number; completed: boolean; rest_seconds: number | null; performed_at: string };
        const [workouts, sets] = await Promise.all([
          all<{ id: string; name: string; started_at: string; finished_at: string | null }>("workouts", "started_at"),
          all<Row>("workout_sets", "performed_at"),
        ]);
        const w = new Map(workouts.map((x) => [x.id, x]));
        const header = ["workout", "started_at", "finished_at", "exercise", "set_number", "weight_kg", "reps", "completed", "rest_seconds", "performed_at"];
        const lines = sets.map((s) => [
          w.get(s.workout_id)?.name, w.get(s.workout_id)?.started_at, w.get(s.workout_id)?.finished_at,
          exerciseById.get(s.exercise_id)?.name ?? s.exercise_id, s.set_number, s.weight_kg, s.reps, s.completed, s.rest_seconds, s.performed_at,
        ].map(csvCell).join(","));
        download(`pulse-sets-${stamp}.csv`, [header.join(","), ...lines].join("\n"), "text/csv;charset=utf-8");
      } else {
        const [workouts, workout_sets, routines, routine_exercises, personal_records, body_metrics, exercises] = await Promise.all([
          all("workouts", "started_at"), all("workout_sets", "performed_at"), all("routines", "created_at"),
          all("routine_exercises", "position"), all("personal_records", "achieved_at"), all("body_metrics", "measured_at"),
          fetchAll(() => sb().from("exercises").select("*").eq("user_id", session!.user.id).order("name")),
        ]);
        download(`pulse-export-${stamp}.json`, JSON.stringify({
          exported_at: new Date().toISOString(), profile, custom_exercises: exercises,
          routines, routine_exercises, workouts, workout_sets, personal_records, body_metrics,
        }, null, 2), "application/json");
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setExporting(null);
    }
  }

  async function wipe() {
    setWiping(true);
    setError(null);
    try {
      // RLS limits every statement to the signed-in user's rows.
      for (const table of ["personal_records", "workouts", "routines", "body_metrics"]) {
        const { error: err } = await sb().from(table).delete().not("id", "is", null);
        if (err) throw err;
      }
      setWeight(null);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setWiping(false);
      setConfirmWipe(false);
    }
  }

  return (
    <>
      <PageHeader title={t("nav.profile")} />
      {error ? <div className="mb-4"><ErrorBanner message={error} /></div> : null}

      <div className="space-y-6">
        <section>
          <SectionTitle>{t("profile.personal")}</SectionTitle>
          <Card>
            <form onSubmit={saveProfile} noValidate className="space-y-4">
              <Field label={t("profile.name")} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("profile.age")} value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, ""))} inputMode="numeric" error={errors.age} />
                <Field label={t("profile.height")} value={height} onChange={(e) => setHeight(e.target.value)} inputMode="decimal" suffix="cm" error={errors.height} />
              </div>
              <label className="block text-sm font-medium text-muted">
                <span className="mb-1.5 block">{t("profile.goals")}</span>
                <textarea value={goals} onChange={(e) => setGoals(e.target.value)} maxLength={500} rows={3} placeholder={t("profile.goalsPh")}
                  className="w-full rounded-xl border border-transparent bg-elevated p-3.5 text-[16px] text-ink outline-none placeholder:text-muted/70 focus:border-accent" />
              </label>
              <div className="flex items-center gap-3">
                <Button type="submit" variant="primary" loading={saving}>{t("common.save")}</Button>
                {saved ? <span role="status" className="text-sm font-medium text-accent-text">{t("common.saved")}</span> : null}
              </div>
            </form>
          </Card>
        </section>

        <section>
          <SectionTitle>{t("dash.bodyWeight")}</SectionTitle>
          <Card>
            <p className="mb-4 text-[30px] font-bold leading-none tabular-nums text-ink">
              {weight ? fmtWeight(Number(weight.weight_kg), unit) : "—"}
              <span className="ml-1 text-base font-semibold text-muted">{unit}</span>
            </p>
            <form onSubmit={saveWeight} noValidate className="flex items-end gap-3">
              <label className="min-w-0 flex-1 text-sm font-medium text-muted">
                <span className="mb-1.5 block">{t("body.log")} ({unit})</span>
                <NumInput label={t("body.log")} value={newWeight} onChange={setNewWeight} decimals={1} max={900}
                  placeholder={weight ? String(Math.round(fromKg(Number(weight.weight_kg), unit) * 10) / 10) : undefined} />
              </label>
              <Button type="submit" className="h-12" loading={weightBusy}>{t("common.save")}</Button>
            </form>
            {weightErr ? <p role="alert" className="mt-2 text-sm text-danger">{weightErr}</p> : null}
            <Link href="/progress?tab=body" className="mt-3 inline-flex h-11 items-center gap-1 text-sm font-semibold text-accent-text">
              {t("body.title")}<ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          </Card>
        </section>

        <section>
          <SectionTitle>{t("profile.preferences")}</SectionTitle>
          <Card className="space-y-5">
            <div>
              <p className="mb-2 text-sm font-medium text-muted">{t("profile.unit")}</p>
              <Segmented<Unit> label={t("profile.unit")} value={unit}
                onChange={(u) => void updateProfile({ unit: u }).catch((e) => setError(errMsg(e)))}
                options={[{ value: "kg", label: t("profile.kg") }, { value: "lb", label: t("profile.lb") }]} />
              <p className="mt-2 text-xs text-muted">{t("profile.unitHint")}</p>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-muted">{t("profile.theme")}</p>
              <Segmented<Theme> label={t("profile.theme")} value={theme} onChange={setTheme} options={[
                { value: "system", label: t("profile.themeSystem") },
                { value: "light", label: t("profile.themeLight") },
                { value: "dark", label: t("profile.themeDark") },
              ]} />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-muted">{t("profile.language")}</p>
              <Segmented<Locale> label={t("profile.language")} value={locale} onChange={setLocale}
                options={[{ value: "en", label: "English" }, { value: "es", label: "Español" }]} />
            </div>
          </Card>
        </section>

        <Link href="/library" className="flex min-h-[64px] items-center gap-3 rounded-card bg-card px-5 shadow-card">
          <BookOpen className="h-5 w-5 text-muted" aria-hidden />
          <span className="flex-1 font-semibold text-ink">{t("lib.title")}</span>
          <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
        </Link>

        <section>
          <SectionTitle>{t("profile.data")}</SectionTitle>
          <Card className="space-y-3">
            <p className="text-sm text-muted">{t("profile.exportHint")}</p>
            <div className="flex flex-wrap gap-3">
              <Button loading={exporting === "json"} disabled={exporting !== null} onClick={() => void exportData("json")}>
                <Download className="h-4 w-4" aria-hidden />{t("profile.exportJson")}
              </Button>
              <Button loading={exporting === "csv"} disabled={exporting !== null} onClick={() => void exportData("csv")}>
                <Download className="h-4 w-4" aria-hidden />{t("profile.exportCsv")}
              </Button>
            </div>
          </Card>
        </section>

        <section>
          <SectionTitle>{t("profile.account")}</SectionTitle>
          <Card className="space-y-5">
            <div>
              <p className="text-sm font-medium text-muted">{t("auth.email")}</p>
              <p className="break-all font-semibold text-ink">{session?.user.email}</p>
            </div>
            <form onSubmit={changePassword} noValidate className="space-y-3">
              <Field label={t("profile.newPassword")} type="password" autoComplete="new-password" value={pw}
                onChange={(e) => setPw(e.target.value)} error={pwErr} />
              <div className="flex items-center gap-3">
                <Button type="submit" loading={pwBusy}>{t("profile.changePassword")}</Button>
                {pwOk ? <span role="status" className="text-sm font-medium text-accent-text">{t("common.saved")}</span> : null}
              </div>
            </form>
            <div className="flex flex-wrap gap-3 border-t border-line pt-5">
              <Button onClick={() => void sb().auth.signOut()}><LogOut className="h-4 w-4" aria-hidden />{t("auth.signout")}</Button>
              <Button variant="danger" onClick={() => setConfirmWipe(true)}>{t("profile.wipe")}</Button>
            </div>
          </Card>
        </section>
      </div>

      <Confirm open={confirmWipe} danger loading={wiping} title={t("profile.wipeTitle")} message={t("profile.wipeMsg")}
        confirmLabel={t("profile.wipeConfirm")} cancelLabel={t("common.cancel")} onConfirm={() => void wipe()} onCancel={() => setConfirmWipe(false)} />
    </>
  );
}

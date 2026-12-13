"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Pencil, Play, Plus, Trash2, X } from "lucide-react";
import { useApp } from "@/lib/app";
import { sb } from "@/lib/supabase";
import { errMsg } from "@/lib/data";
import { fromKg, toKg } from "@/lib/calc";
import { ROUTINE_TEMPLATES, type RoutineTemplate } from "@/lib/templates";
import type { Exercise } from "@/lib/types";
import type { TKey } from "@/lib/i18n";
import { PageHeader } from "@/components/AppShell";
import { ExercisePicker } from "@/components/ExerciseLibrary";
import { routineDays, useRoutineStart, type RoutineWithItems } from "@/components/StartRoutine";
import { Button, Card, Confirm, Empty, ErrorBanner, Field, IconButton, NumInput, SectionTitle, Sheet, Spinner } from "@/components/ui";

interface DraftItem {
  key: string;
  exercise_id: string;
  target_sets: number;
  target_reps: number;
  suggested_weight_kg: number | null;
}
interface DraftDay {
  key: string;
  label: string;
  items: DraftItem[];
}
interface Draft {
  id: string | null;
  name: string;
  days: DraftDay[];
}

let seq = 0;
const k = () => `k${++seq}`;

function toDraft(r: RoutineWithItems): Draft {
  return {
    id: r.id,
    name: r.name,
    days: routineDays(r).map((label) => ({
      key: k(),
      label,
      items: r.routine_exercises.filter((x) => x.day_label === label).sort((a, b) => a.position - b.position).map((x) => ({
        key: k(), exercise_id: x.exercise_id, target_sets: x.target_sets, target_reps: x.target_reps,
        suggested_weight_kg: x.suggested_weight_kg === null ? null : Number(x.suggested_weight_kg),
      })),
    })),
  };
}

function RoutineEditor({ initial, onClose, onSaved }: { initial: Draft; onClose: () => void; onSaved: () => void }) {
  const { t, unit, exerciseById, exName } = useApp();
  const [draft, setDraft] = useState<Draft>(initial);
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const editDay = (dayKey: string, fn: (d: DraftDay) => DraftDay) =>
    setDraft((d) => ({ ...d, days: d.days.map((x) => (x.key === dayKey ? fn(x) : x)) }));
  const editItem = (dayKey: string, itemKey: string, patch: Partial<DraftItem>) =>
    editDay(dayKey, (d) => ({ ...d, items: d.items.map((i) => (i.key === itemKey ? { ...i, ...patch } : i)) }));
  const move = (dayKey: string, index: number, dir: -1 | 1) =>
    editDay(dayKey, (d) => {
      const items = [...d.items];
      const j = index + dir;
      if (j < 0 || j >= items.length) return d;
      [items[index], items[j]] = [items[j], items[index]];
      return { ...d, items };
    });

  function addExercise(e: Exercise) {
    if (!pickFor) return;
    editDay(pickFor, (d) => ({
      ...d, items: [...d.items, { key: k(), exercise_id: e.id, target_sets: 3, target_reps: 10, suggested_weight_kg: null }],
    }));
    setPickFor(null);
  }

  async function save() {
    const name = draft.name.trim();
    setNameErr(name ? null : t("validation.required"));
    setError(null);
    if (!name) return;
    const days = draft.days.filter((d) => d.items.length > 0);
    if (days.length === 0) return setError(t("routines.err.noExercises"));
    const labels = days.map((d) => d.label.trim());
    if (labels.some((l) => !l)) return setError(t("routines.err.dayName"));
    if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) return setError(t("routines.err.dayDup"));

    setBusy(true);
    try {
      let id = draft.id;
      if (id) {
        const u = await sb().from("routines").update({ name }).eq("id", id);
        if (u.error) throw u.error;
        const del = await sb().from("routine_exercises").delete().eq("routine_id", id);
        if (del.error) throw del.error;
      } else {
        const ins = await sb().from("routines").insert({ name }).select().single();
        if (ins.error) throw ins.error;
        id = ins.data.id as string;
      }
      const rows = days.flatMap((d) => d.items.map((it, position) => ({
        routine_id: id, exercise_id: it.exercise_id, day_label: d.label.trim(), position,
        target_sets: Math.min(20, Math.max(1, it.target_sets || 1)),
        target_reps: Math.min(200, Math.max(1, it.target_reps || 1)),
        suggested_weight_kg: it.suggested_weight_kg === null ? null : Math.round(it.suggested_weight_kg * 100) / 100,
      })));
      const insItems = await sb().from("routine_exercises").insert(rows);
      if (insItems.error) throw insItems.error;
      onSaved();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Sheet open onClose={onClose} tall title={draft.id ? t("routines.edit") : t("routines.new")} closeLabel={t("common.close")}
        footer={<Button variant="primary" size="lg" block loading={busy} onClick={() => void save()}>{t("common.save")}</Button>}>
        <div className="space-y-5">
          <Field label={t("routines.name")} value={draft.name} maxLength={80} error={nameErr}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })} />

          {draft.days.map((day) => (
            <div key={day.key} className="rounded-2xl border border-line p-3">
              <div className="flex items-end gap-2">
                <Field className="min-w-0 flex-1" label={t("routines.day")} value={day.label} maxLength={40}
                  onChange={(e) => editDay(day.key, (d) => ({ ...d, label: e.target.value }))} />
                {draft.days.length > 1 ? (
                  <IconButton label={t("routines.removeDay", { name: day.label })}
                    onClick={() => setDraft({ ...draft, days: draft.days.filter((d) => d.key !== day.key) })}>
                    <Trash2 className="h-[18px] w-[18px]" />
                  </IconButton>
                ) : null}
              </div>

              <ul className="mt-3 space-y-3">
                {day.items.map((it, i) => {
                  const name = exName(exerciseById.get(it.exercise_id));
                  return (
                    <li key={it.key} className="rounded-xl bg-elevated/50 p-2.5">
                      <div className="flex items-center gap-1">
                        <p className="min-w-0 flex-1 truncate pl-1 font-semibold text-ink">{name}</p>
                        <IconButton className="h-9 w-9" label={t("routines.moveUp", { name })} disabled={i === 0} onClick={() => move(day.key, i, -1)}>
                          <ArrowUp className="h-4 w-4" />
                        </IconButton>
                        <IconButton className="h-9 w-9" label={t("routines.moveDown", { name })} disabled={i === day.items.length - 1} onClick={() => move(day.key, i, 1)}>
                          <ArrowDown className="h-4 w-4" />
                        </IconButton>
                        <IconButton className="h-9 w-9" label={t("routines.removeExercise", { name })}
                          onClick={() => editDay(day.key, (d) => ({ ...d, items: d.items.filter((x) => x.key !== it.key) }))}>
                          <X className="h-4 w-4" />
                        </IconButton>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {([
                          ["routines.sets", it.target_sets, (n: number | null) => editItem(day.key, it.key, { target_sets: Math.round(n ?? 0) }), 0, 20],
                          ["routines.reps", it.target_reps, (n: number | null) => editItem(day.key, it.key, { target_reps: Math.round(n ?? 0) }), 0, 200],
                        ] as const).map(([key, value, onChange, dec, max]) => (
                          <label key={key} className="block text-center text-[11px] font-semibold uppercase tracking-wide text-muted">
                            {t(key)}
                            <NumInput className="mt-1 bg-card" label={`${t(key)} — ${name}`} value={value || null} onChange={onChange} decimals={dec} max={max} />
                          </label>
                        ))}
                        <label className="block text-center text-[11px] font-semibold uppercase tracking-wide text-muted">
                          {t("routines.weight")} ({unit})
                          <NumInput className="mt-1 bg-card" label={`${t("routines.weight")} — ${name}`} placeholder="—"
                            decimals={unit === "kg" ? 2 : 1} max={unit === "kg" ? 1000 : 2200}
                            value={it.suggested_weight_kg === null ? null : fromKg(it.suggested_weight_kg, unit)}
                            onChange={(n) => editItem(day.key, it.key, { suggested_weight_kg: n === null ? null : toKg(n, unit) })} />
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <Button block variant="ghost" className="mt-2 text-accent-text" onClick={() => setPickFor(day.key)}>
                <Plus className="h-4 w-4" aria-hidden />{t("workout.addExercise")}
              </Button>
            </div>
          ))}

          <Button block onClick={() => setDraft({
            ...draft, days: [...draft.days, { key: k(), label: `${t("routines.day")} ${draft.days.length + 1}`, items: [] }],
          })}>
            <Plus className="h-4 w-4" aria-hidden />{t("routines.addDay")}
          </Button>

          {error ? <ErrorBanner message={error} /> : null}
        </div>
      </Sheet>
      <ExercisePicker open={pickFor !== null} onClose={() => setPickFor(null)} onPick={addExercise} />
    </>
  );
}

export default function RoutinesPage() {
  const { t, exercises } = useApp();
  const router = useRouter();
  const [routines, setRoutines] = useState<RoutineWithItems[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [toDelete, setToDelete] = useState<RoutineWithItems | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await sb().from("routines").select("*, routine_exercises(*)").order("created_at");
    if (err) {
      setError(err.message);
      setRoutines((r) => r ?? []);
      return;
    }
    setRoutines((data ?? []) as RoutineWithItems[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const routineStart = useRoutineStart(() => router.push("/workout"), setError);

  async function createWithItems(name: string, items: { exercise_id: string; day_label: string; position: number; target_sets: number; target_reps: number; suggested_weight_kg: number | null }[]) {
    const ins = await sb().from("routines").insert({ name }).select().single();
    if (ins.error) throw ins.error;
    if (items.length) {
      const res = await sb().from("routine_exercises").insert(items.map((x) => ({ ...x, routine_id: ins.data.id })));
      if (res.error) {
        await sb().from("routines").delete().eq("id", ins.data.id);
        throw res.error;
      }
    }
  }

  async function duplicate(r: RoutineWithItems) {
    setBusy(r.id);
    setError(null);
    try {
      await createWithItems(`${r.name} ${t("routines.copySuffix")}`.slice(0, 80), r.routine_exercises.map((x) => ({
        exercise_id: x.exercise_id, day_label: x.day_label, position: x.position, target_sets: x.target_sets,
        target_reps: x.target_reps, suggested_weight_kg: x.suggested_weight_kg,
      })));
      await load();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(null); }
  }

  async function addTemplate(tpl: RoutineTemplate) {
    setBusy(tpl.key);
    setError(null);
    try {
      const catalog = new Map(exercises.filter((e) => e.user_id === null).map((e) => [e.name, e.id]));
      const items = tpl.items.flatMap((it, position) => {
        const id = catalog.get(it.exercise);
        return id ? [{ exercise_id: id, day_label: `${t("routines.day")} 1`, position, target_sets: it.sets, target_reps: it.reps, suggested_weight_kg: null }] : [];
      });
      if (!items.length) throw new Error(t("routines.err.catalog"));
      await createWithItems(t(`template.${tpl.key}` as TKey), items);
      await load();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(null); }
  }

  async function remove() {
    if (!toDelete) return;
    setBusy(toDelete.id);
    const { error: err } = await sb().from("routines").delete().eq("id", toDelete.id);
    setBusy(null);
    setToDelete(null);
    if (err) return setError(err.message);
    await load();
  }

  if (routines === null) return <Spinner label={t("common.loading")} />;

  return (
    <>
      <PageHeader title={t("nav.routines")} action={
        <Button variant="primary" onClick={() => setEditing({ id: null, name: "", days: [{ key: k(), label: `${t("routines.day")} 1`, items: [] }] })}>
          <Plus className="h-4 w-4" aria-hidden />{t("routines.new")}
        </Button>
      } />
      {error ? <div className="mb-4"><ErrorBanner message={error} /></div> : null}

      <div className="space-y-6">
        {routines.length === 0 ? (
          <Card><Empty title={t("routines.none")} hint={t("routines.noneHint")} /></Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {routines.map((r) => {
              const days = routineDays(r);
              return (
                <Card key={r.id} className="flex flex-col gap-4">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-bold text-ink">{r.name}</h2>
                    <p className="text-sm text-muted">
                      {days.length > 1 ? `${t("routines.nDays", { n: days.length })} · ` : ""}
                      {t("routines.nExercises", { n: r.routine_exercises.length })}
                    </p>
                  </div>
                  <div className="mt-auto flex items-center gap-1">
                    <Button variant="primary" className="flex-1" loading={routineStart.busyId === r.id} onClick={() => routineStart.begin(r)}>
                      <Play className="h-4 w-4" fill="currentColor" aria-hidden />{t("routines.start")}
                    </Button>
                    <IconButton label={`${t("routines.edit")}: ${r.name}`} onClick={() => setEditing(toDraft(r))}><Pencil className="h-[18px] w-[18px]" /></IconButton>
                    <IconButton label={`${t("routines.duplicate")}: ${r.name}`} disabled={busy === r.id} onClick={() => void duplicate(r)}><Copy className="h-[18px] w-[18px]" /></IconButton>
                    <IconButton label={`${t("common.delete")}: ${r.name}`} onClick={() => setToDelete(r)}><Trash2 className="h-[18px] w-[18px]" /></IconButton>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        <section>
          <SectionTitle>{t("routines.templates")}</SectionTitle>
          <Card className="py-2">
            <ul className="divide-y divide-line">
              {ROUTINE_TEMPLATES.map((tpl) => (
                <li key={tpl.key} className="flex min-h-[64px] items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">{t(`template.${tpl.key}` as TKey)}</span>
                    <span className="block text-sm text-muted">{t("routines.nExercises", { n: tpl.items.length })}</span>
                  </span>
                  <Button size="sm" loading={busy === tpl.key} onClick={() => void addTemplate(tpl)}>
                    <Plus className="h-4 w-4" aria-hidden />{t("common.add")}
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>

      {editing ? <RoutineEditor key={editing.id ?? "new"} initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} /> : null}
      {routineStart.element}
      <Confirm open={!!toDelete} danger loading={busy === toDelete?.id} title={t("routines.deleteTitle")}
        message={t("routines.deleteMsg", { name: toDelete?.name ?? "" })}
        confirmLabel={t("common.delete")} cancelLabel={t("common.cancel")} onConfirm={() => void remove()} onCancel={() => setToDelete(null)} />
    </>
  );
}

"use client";

import { useMemo, useState, type FormEvent } from "react";
import { ChevronDown, Plus, Search, Star, Trash2 } from "lucide-react";
import { useApp } from "@/lib/app";
import { sb } from "@/lib/supabase";
import { errMsg } from "@/lib/data";
import { CATEGORIES, EQUIPMENT, MUSCLE_GROUPS, type Category, type Equipment, type Exercise, type MuscleGroup } from "@/lib/types";
import type { TKey } from "@/lib/i18n";
import { Button, Confirm, cx, Empty, ErrorBanner, Field, IconButton, Sheet } from "./ui";

const selectCls =
  "h-12 w-full rounded-xl border border-transparent bg-elevated px-3 text-[16px] text-ink outline-none focus:border-accent";

function CreateExerciseForm({ onDone }: { onDone: (e: Exercise) => void }) {
  const { t, session, reloadExercises } = useApp();
  const [name, setName] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup>("chest");
  const [equipment, setEquipment] = useState<Equipment>("barbell");
  const [category, setCategory] = useState<Category>("compound");
  const [instructions, setInstructions] = useState("");
  const [image, setImage] = useState("");
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [imgErr, setImgErr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    const img = image.trim();
    setNameErr(n ? null : t("validation.required"));
    setImgErr(img && !/^https:\/\/\S+$/i.test(img) ? t("lib.imageErr") : null);
    if (!n || (img && !/^https:\/\/\S+$/i.test(img))) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: err } = await sb().from("exercises").insert({
        user_id: session!.user.id, name: n, muscle_group: muscle, equipment, category,
        instructions: instructions.trim() || null, image_url: img || null,
      }).select().single();
      if (err) throw err;
      await reloadExercises();
      onDone(data as Exercise);
    } catch (e2) {
      setError(errMsg(e2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label={t("lib.name")} value={name} onChange={(e) => setName(e.target.value)} error={nameErr} maxLength={80} autoFocus />
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-muted">
          <span className="mb-1.5 block">{t("lib.muscle")}</span>
          <select className={selectCls} value={muscle} onChange={(e) => setMuscle(e.target.value as MuscleGroup)}>
            {MUSCLE_GROUPS.map((m) => <option key={m} value={m}>{t(`muscle.${m}` as TKey)}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-muted">
          <span className="mb-1.5 block">{t("lib.equipment")}</span>
          <select className={selectCls} value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment)}>
            {EQUIPMENT.map((m) => <option key={m} value={m}>{t(`equipment.${m}` as TKey)}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium text-muted">
        <span className="mb-1.5 block">{t("lib.category")}</span>
        <select className={selectCls} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
          {CATEGORIES.map((m) => <option key={m} value={m}>{t(`category.${m}` as TKey)}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium text-muted">
        <span className="mb-1.5 block">{t("lib.instructions")}</span>
        <textarea
          value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={2000} rows={3}
          className="w-full rounded-xl border border-transparent bg-elevated p-3.5 text-[16px] text-ink outline-none focus:border-accent"
        />
      </label>
      <Field label={t("lib.image")} value={image} onChange={(e) => setImage(e.target.value)} error={imgErr} placeholder="https://" inputMode="url" />
      {error ? <ErrorBanner message={error} /> : null}
      <Button type="submit" variant="primary" block loading={busy}>{t("lib.create")}</Button>
    </form>
  );
}

export function ExerciseLibrary({ onPick, pickLabel }: { onPick?: (e: Exercise) => void; pickLabel?: string }) {
  const { t, exercises, favorites, toggleFavorite, exName, locale, reloadExercises } = useApp();
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | "all">("all");
  const [equipment, setEquipment] = useState<Equipment | "all">("all");
  const [onlyFav, setOnlyFav] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<Exercise | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return exercises
      .filter((e) => muscle === "all" || e.muscle_group === muscle)
      .filter((e) => equipment === "all" || e.equipment === equipment)
      .filter((e) => !onlyFav || favorites.has(e.id))
      .filter((e) => !needle || e.name.toLowerCase().includes(needle) || (e.name_es ?? "").toLowerCase().includes(needle))
      .sort((a, b) => exName(a).localeCompare(exName(b), locale));
  }, [exercises, q, muscle, equipment, onlyFav, favorites, exName, locale]);

  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    setError(null);
    const { error: err } = await sb().from("exercises").delete().eq("id", toDelete.id);
    setBusy(false);
    setToDelete(null);
    if (err) return setError(err.code === "23503" ? t("lib.deleteInUse") : err.message);
    await reloadExercises().catch(() => {});
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("lib.search")} aria-label={t("lib.search")}
            className="h-12 w-full rounded-xl border border-transparent bg-elevated pl-10 pr-3 text-[16px] text-ink outline-none placeholder:text-muted/70 focus:border-accent"
          />
        </div>
        <IconButton label={t("lib.favoritesOnly")} aria-pressed={onlyFav} onClick={() => setOnlyFav(!onlyFav)}
          className={cx("h-12 w-12 rounded-xl bg-elevated", onlyFav && "text-accent-text")}>
          <Star className="h-5 w-5" fill={onlyFav ? "currentColor" : "none"} />
        </IconButton>
      </div>

      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="group" aria-label={t("lib.muscle")}>
        {(["all", ...MUSCLE_GROUPS] as const).map((m) => (
          <button key={m} type="button" aria-pressed={muscle === m} onClick={() => setMuscle(m)}
            className={cx("h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold transition",
              muscle === m ? "bg-ink text-bg" : "bg-elevated text-muted hover:text-ink")}>
            {m === "all" ? t("common.all") : t(`muscle.${m}` as TKey)}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <select aria-label={t("lib.equipment")} className={cx(selectCls, "h-11 flex-1 text-sm")} value={equipment}
          onChange={(e) => setEquipment(e.target.value as Equipment | "all")}>
          <option value="all">{t("lib.allEquipment")}</option>
          {EQUIPMENT.map((m) => <option key={m} value={m}>{t(`equipment.${m}` as TKey)}</option>)}
        </select>
        <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" aria-hidden />{t("lib.custom")}</Button>
      </div>

      {error ? <ErrorBanner message={error} /> : null}

      {list.length === 0 ? (
        <Empty title={t("lib.empty")} hint={t("lib.emptyHint")} />
      ) : (
        <ul className="divide-y divide-line">
          {list.map((e) => {
            const isOpen = open === e.id;
            const instr = locale === "es" && e.instructions_es ? e.instructions_es : e.instructions;
            return (
              <li key={e.id} className="py-1">
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setOpen(isOpen ? null : e.id)} aria-expanded={isOpen}
                    className="flex min-h-[56px] min-w-0 flex-1 items-center gap-2 py-2 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{exName(e)}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {t(`muscle.${e.muscle_group}` as TKey)} · {t(`equipment.${e.equipment}` as TKey)}
                        {e.user_id ? ` · ${t("lib.customTag")}` : ""}
                      </span>
                    </span>
                    <ChevronDown className={cx("h-4 w-4 shrink-0 text-muted transition", isOpen && "rotate-180")} aria-hidden />
                  </button>
                  <IconButton label={favorites.has(e.id) ? t("lib.unfavorite") : t("lib.favorite")} aria-pressed={favorites.has(e.id)}
                    onClick={() => void toggleFavorite(e.id)} className={cx(favorites.has(e.id) && "text-accent-text")}>
                    <Star className="h-5 w-5" fill={favorites.has(e.id) ? "currentColor" : "none"} />
                  </IconButton>
                  {onPick ? (
                    <Button variant="primary" size="sm" onClick={() => onPick(e)} aria-label={`${pickLabel ?? t("common.add")}: ${exName(e)}`}>
                      {pickLabel ?? t("common.add")}
                    </Button>
                  ) : null}
                </div>
                {isOpen ? (
                  <div className="animate-fade space-y-3 pb-4 text-[15px] text-muted">
                    <p><span className="font-medium text-ink">{t("lib.category")}:</span> {t(`category.${e.category}` as TKey)}</p>
                    <p>{instr || t("lib.noInstructions")}</p>
                    {e.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={e.image_url} alt={exName(e)} loading="lazy" className="max-h-56 w-full rounded-xl object-cover" />
                    ) : null}
                    {e.user_id ? (
                      <Button variant="danger" size="sm" onClick={() => setToDelete(e)}>
                        <Trash2 className="h-4 w-4" aria-hidden />{t("common.delete")}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Sheet open={creating} onClose={() => setCreating(false)} title={t("lib.newExercise")} closeLabel={t("common.close")}>
        <CreateExerciseForm onDone={(e) => { setCreating(false); setOpen(e.id); setQ(""); setMuscle("all"); setEquipment("all"); }} />
      </Sheet>
      <Confirm open={!!toDelete} danger loading={busy} title={t("lib.deleteTitle")}
        message={t("lib.deleteMsg", { name: toDelete ? exName(toDelete) : "" })}
        confirmLabel={t("common.delete")} cancelLabel={t("common.cancel")} onConfirm={() => void remove()} onCancel={() => setToDelete(null)} />
    </div>
  );
}

export function ExercisePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (e: Exercise) => void }) {
  const { t } = useApp();
  return (
    <Sheet open={open} onClose={onClose} title={t("lib.title")} closeLabel={t("common.close")} tall>
      <ExerciseLibrary onPick={onPick} />
    </Sheet>
  );
}

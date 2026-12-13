"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, sb } from "./supabase";
import { dict, type TKey } from "./i18n";
import type { Exercise, Locale, Profile, Theme, Unit } from "./types";

interface AppState {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  unit: Unit;
  locale: Locale;
  theme: Theme;
  exercises: Exercise[];
  exerciseById: Map<string, Exercise>;
  favorites: Set<string>;
  loadError: string | null;
  t: (key: TKey, vars?: Record<string, string | number>) => string;
  exName: (e: Exercise | undefined) => string;
  setLocale: (l: Locale) => void;
  setTheme: (t: Theme) => void;
  updateProfile: (patch: Partial<Omit<Profile, "id">>) => Promise<void>;
  reloadExercises: () => Promise<void>;
  toggleFavorite: (exerciseId: string) => Promise<void>;
  reload: () => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

function applyTheme(theme: Theme) {
  const dark =
    theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#101114" : "#F5F5F7");
}

function readLocal<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable — preference lives in the profile row */
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [locale, setLocaleState] = useState<Locale>("en");
  const [theme, setThemeState] = useState<Theme>("system");
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);

  // device-level preferences (used before sign-in and to avoid a flash)
  useEffect(() => {
    const browserEs = typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("es");
    setLocaleState(readLocal<Locale>("pulse-locale", ["en", "es"], browserEs ? "es" : "en"));
    setThemeState(readLocal<Theme>("pulse-theme", ["system", "light", "dark"], "system"));
  }, []);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (!isConfigured) {
      setReady(true);
      return;
    }
    sb().auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setReady(true);
    });
    const { data: sub } = sb().auth.onAuthStateChange((_event, s) => {
      setSession((prev) => (prev?.user.id === s?.user.id && prev?.access_token === s?.access_token ? prev : s));
      if (!s) {
        setProfile(null);
        setExercises([]);
        setFavorites(new Set());
        setReady(true);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;

  const reloadExercises = useCallback(async () => {
    const [ex, fav] = await Promise.all([
      sb().from("exercises").select("*").order("name"),
      sb().from("exercise_favorites").select("exercise_id"),
    ]);
    if (ex.error) throw ex.error;
    if (fav.error) throw fav.error;
    setExercises((ex.data ?? []) as Exercise[]);
    setFavorites(new Set((fav.data ?? []).map((r: { exercise_id: string }) => r.exercise_id)));
  }, []);

  const reload = useCallback(async () => {
    if (!userId) return;
    setLoadError(null);
    try {
      let { data, error } = await sb().from("profiles").select("*").eq("id", userId).maybeSingle();
      if (error) throw error;
      if (!data) {
        // trigger normally creates it; this covers users created before the migration ran
        const ins = await sb().from("profiles").insert({ id: userId }).select().single();
        if (ins.error) throw ins.error;
        data = ins.data;
      }
      const p = data as Profile;
      setProfile({ ...p, height_cm: p.height_cm === null ? null : Number(p.height_cm) });
      setLocaleState(p.locale);
      setThemeState(p.theme);
      writeLocal("pulse-locale", p.locale);
      writeLocal("pulse-theme", p.theme);
      await reloadExercises();
    } catch (e) {
      setLoadError(e && typeof e === "object" && "message" in e ? String(e.message) : String(e));
    } finally {
      setReady(true);
    }
  }, [userId, reloadExercises]);

  useEffect(() => {
    if (userId) void reload();
  }, [userId, reload]);

  const updateProfile = useCallback(
    async (patch: Partial<Omit<Profile, "id">>) => {
      if (!userId) return;
      const { data, error } = await sb().from("profiles").update(patch).eq("id", userId).select().single();
      if (error) throw error;
      const p = data as Profile;
      setProfile({ ...p, height_cm: p.height_cm === null ? null : Number(p.height_cm) });
    },
    [userId],
  );

  const setLocale = useCallback(
    (l: Locale) => {
      setLocaleState(l);
      writeLocal("pulse-locale", l);
      if (userId) void updateProfile({ locale: l }).catch(() => {});
    },
    [userId, updateProfile],
  );

  const setTheme = useCallback(
    (t: Theme) => {
      setThemeState(t);
      writeLocal("pulse-theme", t);
      if (userId) void updateProfile({ theme: t }).catch(() => {});
    },
    [userId, updateProfile],
  );

  const toggleFavorite = useCallback(
    async (exerciseId: string) => {
      const has = favorites.has(exerciseId);
      const next = new Set(favorites);
      if (has) next.delete(exerciseId);
      else next.add(exerciseId);
      setFavorites(next);
      const q = has
        ? sb().from("exercise_favorites").delete().eq("exercise_id", exerciseId)
        : sb().from("exercise_favorites").insert({ exercise_id: exerciseId });
      const { error } = await q;
      if (error) setFavorites(favorites); // roll back
    },
    [favorites],
  );

  const t = useCallback(
    (key: TKey, vars?: Record<string, string | number>) => {
      let s: string = dict[locale][key] ?? dict.en[key] ?? key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
      return s;
    },
    [locale],
  );

  const exName = useCallback(
    (e: Exercise | undefined) => (e ? (locale === "es" && e.name_es ? e.name_es : e.name) : "—"),
    [locale],
  );

  const exerciseById = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);

  const value: AppState = {
    ready, session, profile, unit: profile?.unit ?? "kg", locale, theme, exercises, exerciseById, favorites,
    loadError, t, exName, setLocale, setTheme, updateProfile, reloadExercises, toggleFavorite, reload,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

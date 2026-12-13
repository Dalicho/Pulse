"use client";

import { useState, type FormEvent } from "react";
import { Activity } from "lucide-react";
import { useApp } from "@/lib/app";
import { sb } from "@/lib/supabase";
import { Button, ErrorBanner, Field, Segmented } from "@/components/ui";
import type { Locale } from "@/lib/types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const { t, locale, setLocale } = useApp();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setNotice(null);
    const errs: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) errs.email = t("auth.err.email");
    if (password.length < 8) errs.password = t("auth.err.password");
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { data, error } = await sb().auth.signUp({
          email: email.trim(),
          password,
          options: { data: { name: name.trim(), locale }, emailRedirectTo: `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/` },
        });
        if (error) throw error;
        if (!data.session) setNotice(t("auth.confirmEmail"));
      }
    } catch (err) {
      const msg = err && typeof err === "object" && "message" in err ? String(err.message) : String(err);
      setFormError(/invalid login credentials/i.test(msg) ? t("auth.err.credentials") : msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-8 flex flex-col items-center gap-4 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-[#101114] shadow-card">
          <Activity className="h-8 w-8 text-accent" strokeWidth={3} aria-hidden />
        </span>
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">PULSE</h1>
          <p className="mt-1 text-muted">{t("auth.tagline")}</p>
        </div>
      </div>

      <Segmented
        label={t("auth.mode")}
        value={mode}
        onChange={(m) => { setMode(m); setFormError(null); setNotice(null); }}
        options={[{ value: "signin", label: t("auth.signin") }, { value: "signup", label: t("auth.signup") }]}
      />

      <form onSubmit={submit} noValidate className="mt-5 space-y-4">
        {mode === "signup" ? (
          <Field label={t("profile.name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} />
        ) : null}
        <Field label={t("auth.email")} type="email" inputMode="email" autoComplete="email" autoCapitalize="none"
          value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} required />
        <Field label={t("auth.password")} type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"}
          value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} required />
        {formError ? <ErrorBanner message={formError} /> : null}
        {notice ? <p role="status" className="rounded-2xl bg-accent/15 p-4 text-sm text-ink">{notice}</p> : null}
        <Button type="submit" variant="primary" size="lg" block loading={busy}>
          {mode === "signin" ? t("auth.signin") : t("auth.createAccount")}
        </Button>
      </form>

      <div className="mx-auto mt-8 w-40">
        <Segmented<Locale> label={t("profile.language")} value={locale} onChange={setLocale}
          options={[{ value: "en", label: "English" }, { value: "es", label: "Español" }]} />
      </div>
    </main>
  );
}

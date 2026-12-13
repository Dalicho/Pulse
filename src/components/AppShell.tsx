"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Activity, Dumbbell, LayoutDashboard, ListChecks, TrendingUp, User } from "lucide-react";
import { useApp } from "@/lib/app";
import { isConfigured } from "@/lib/supabase";
import type { TKey } from "@/lib/i18n";
import { cx, ErrorBanner, Spinner } from "./ui";

const NAV: { href: string; key: TKey; icon: typeof Activity }[] = [
  { href: "/", key: "nav.dashboard", icon: LayoutDashboard },
  { href: "/workout", key: "nav.workout", icon: Dumbbell },
  { href: "/routines", key: "nav.routines", icon: ListChecks },
  { href: "/progress", key: "nav.progress", icon: TrendingUp },
  { href: "/profile", key: "nav.profile", icon: User },
];

function Logo() {
  return (
    <span className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-ink">
      <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#101114]">
        <Activity className="h-[18px] w-[18px] text-accent" strokeWidth={3} aria-hidden />
      </span>
      PULSE
    </span>
  );
}

function SetupScreen() {
  const { t } = useApp();
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-5 p-6">
      <Logo />
      <h1 className="text-2xl font-bold">{t("setup.title")}</h1>
      <p className="text-muted">{t("setup.body")}</p>
      <ol className="list-decimal space-y-2 pl-5 text-[15px] text-ink">
        <li>{t("setup.step1")}</li>
        <li>{t("setup.step2")} <code className="rounded bg-elevated px-1.5 py-0.5 text-sm">supabase/migrations/0001_init.sql</code></li>
        <li>{t("setup.step3")}</li>
      </ol>
      <pre className="overflow-x-auto rounded-2xl bg-card p-4 text-[13px] leading-relaxed shadow-card">
{`NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...`}
      </pre>
      <p className="text-sm text-muted">{t("setup.note")}</p>
    </main>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { ready, session, t, loadError, reload, profile } = useApp();
  const rawPath = usePathname();
  const pathname = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath;
  const router = useRouter();
  const isLogin = pathname === "/login";

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/sw.js`).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!ready || !isConfigured) return;
    if (!session && !isLogin) router.replace("/login");
    if (session && isLogin) router.replace("/");
  }, [ready, session, isLogin, router]);

  if (!isConfigured) return <SetupScreen />;
  if (!ready) return <Spinner label={t("common.loading")} />;
  if (isLogin) return session ? <Spinner label={t("common.loading")} /> : <>{children}</>;
  if (!session) return <Spinner label={t("common.loading")} />;
  if (loadError) {
    return (
      <main className="mx-auto max-w-lg space-y-4 p-6">
        <Logo />
        <ErrorBanner message={`${t("error.load")} ${loadError}`} onRetry={() => void reload()} retryLabel={t("common.retry")} />
        <p className="text-sm text-muted">{t("error.schemaHint")}</p>
      </main>
    );
  }
  if (!profile) return <Spinner label={t("common.loading")} />;

  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="min-h-dvh md:pl-60">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-full focus:bg-card focus:px-4 focus:py-2">
        {t("nav.skip")}
      </a>

      {/* Desktop / tablet sidebar */}
      <nav aria-label={t("nav.main")} className="fixed inset-y-0 left-0 hidden w-60 flex-col gap-1 border-r border-line bg-card/60 p-4 md:flex">
        <div className="px-2 pb-6 pt-2"><Logo /></div>
        {NAV.map(({ href, key, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={active(href) ? "page" : undefined}
            className={cx(
              "flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold transition",
              active(href) ? "bg-elevated text-ink" : "text-muted hover:bg-elevated/60 hover:text-ink",
            )}
          >
            <Icon className={cx("h-5 w-5", active(href) && "text-accent-text")} aria-hidden />
            {t(key)}
          </Link>
        ))}
      </nav>

      <main id="main" className="mx-auto w-full max-w-3xl px-4 pb-28 pt-[max(1.25rem,env(safe-area-inset-top))] md:px-8 md:pb-12 md:pt-10">
        {children}
      </main>

      {/* Mobile tab bar */}
      <nav aria-label={t("nav.main")} className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/90 backdrop-blur-xl md:hidden">
        <ul className="mx-auto flex max-w-lg">
          {NAV.map(({ href, key, icon: Icon }) => (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active(href) ? "page" : undefined}
                className={cx(
                  "flex h-[58px] flex-col items-center justify-center gap-1 text-[10.5px] font-semibold transition",
                  active(href) ? "text-accent-text" : "text-muted",
                )}
              >
                <Icon className="h-[22px] w-[22px]" aria-hidden />
                {t(key)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="mb-6 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {subtitle ? <p className="text-[13px] font-semibold uppercase tracking-wide text-muted">{subtitle}</p> : null}
        <h1 className="truncate text-[32px] font-extrabold leading-tight tracking-tight text-ink">{title}</h1>
      </div>
      {action}
    </header>
  );
}

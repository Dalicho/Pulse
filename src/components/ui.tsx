"use client";

import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx("rounded-card bg-card p-5 shadow-card", className)}>{children}</section>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{children}</h2>
      {action}
    </div>
  );
}

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  size?: "md" | "lg" | "sm";
  loading?: boolean;
  block?: boolean;
}
export function Button({ variant = "secondary", size = "md", loading, block, className, children, disabled, ...rest }: BtnProps) {
  const v: Record<BtnVariant, string> = {
    primary: "bg-accent text-accent-ink hover:brightness-95",
    secondary: "bg-elevated text-ink hover:brightness-95",
    ghost: "text-ink hover:bg-elevated",
    danger: "bg-danger/10 text-danger hover:bg-danger/15",
  };
  const s = { sm: "h-9 px-3 text-sm", md: "h-11 px-4 text-[15px]", lg: "h-14 px-6 text-[17px]" }[size];
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={cx(
        "inline-flex select-none items-center justify-center gap-2 rounded-full font-semibold transition active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100",
        v[variant], s, block && "w-full", className,
      )}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx(
        "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-elevated hover:text-ink active:scale-95 disabled:opacity-40",
        className,
      )}
    >
      {children}
    </button>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | null;
  suffix?: string;
}
export function Field({ label, error, suffix, className, id, ...rest }: FieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className={className}>
      <label htmlFor={fid} className="mb-1.5 block text-sm font-medium text-muted">{label}</label>
      <div className="relative">
        <input
          id={fid}
          {...rest}
          aria-invalid={!!error}
          aria-describedby={error ? `${fid}-err` : undefined}
          className={cx(
            "h-12 w-full rounded-xl border bg-elevated px-3.5 text-[16px] text-ink outline-none transition placeholder:text-muted/70 focus:border-accent",
            error ? "border-danger" : "border-transparent", suffix && "pr-12",
          )}
        />
        {suffix ? <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-muted">{suffix}</span> : null}
      </div>
      {error ? <p id={`${fid}-err`} className="mt-1 text-sm text-danger">{error}</p> : null}
    </div>
  );
}

/** Numeric input that keeps a text draft so typing "82." or clearing the field feels natural. */
export function NumInput({
  value, onChange, onBlur, decimals = 0, label, className, min = 0, max = 9999, placeholder,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  onBlur?: () => void;
  decimals?: number;
  label: string;
  className?: string;
  min?: number;
  max?: number;
  placeholder?: string;
}) {
  const fmt = (n: number | null) => (n === null ? "" : String(Math.round(n * 10 ** decimals) / 10 ** decimals));
  const [draft, setDraft] = useState(fmt(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, decimals]);
  return (
    <input
      aria-label={label}
      inputMode={decimals ? "decimal" : "numeric"}
      autoComplete="off"
      placeholder={placeholder}
      value={draft}
      onFocus={(e) => {
        focused.current = true;
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(",", ".");
        if (!/^\d*\.?\d*$/.test(raw)) return;
        setDraft(raw);
        if (raw === "" || raw === ".") return onChange(null);
        const n = Number(raw);
        if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
      }}
      onBlur={() => {
        focused.current = false;
        setDraft(fmt(value));
        onBlur?.();
      }}
      className={cx(
        "h-12 w-full min-w-0 rounded-xl border border-transparent bg-elevated text-center text-[19px] font-semibold tabular-nums text-ink outline-none transition placeholder:font-normal placeholder:text-muted/60 focus:border-accent",
        className,
      )}
    />
  );
}

export function Segmented<T extends string>({
  value, onChange, options, label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex w-full rounded-full bg-elevated p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            "h-9 flex-1 rounded-full px-3 text-sm font-semibold transition",
            value === o.value ? "bg-card text-ink shadow-card" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-16 text-muted">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function ErrorBanner({ message, onRetry, retryLabel }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl bg-danger/10 p-4 text-sm text-danger">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 break-words">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="shrink-0 font-semibold underline">{retryLabel}</button>
      ) : null}
    </div>
  );
}

export function Empty({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      {icon ? <div className="mb-1 text-muted">{icon}</div> : null}
      <p className="font-semibold text-ink">{title}</p>
      {hint ? <p className="max-w-xs text-sm text-muted">{hint}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function Stat({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[13px] font-medium text-muted">{label}</p>
      <p className="mt-1 whitespace-nowrap text-2xl font-bold leading-none tracking-tight tabular-nums text-ink sm:text-[30px]">
        {value}
        {unit ? <span className="ml-1 text-sm font-semibold text-muted sm:text-base">{unit}</span> : null}
      </p>
      {sub ? <div className="mt-1.5 text-xs text-muted">{sub}</div> : null}
    </div>
  );
}

/** Bottom sheet on phones, centered dialog on larger screens. */
export function Sheet({
  open, onClose, title, children, footer, closeLabel, tall,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  closeLabel: string;
  tall?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-fade bg-black/40" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cx(
          "relative flex w-full animate-rise flex-col rounded-t-[1.75rem] bg-card shadow-2xl outline-none sm:max-w-lg sm:rounded-[1.75rem]",
          tall ? "h-[92dvh] sm:h-[85dvh]" : "max-h-[92dvh]",
        )}
      >
        <header className="flex shrink-0 items-center justify-between gap-2 pl-5 pr-2 pt-3">
          <h2 className="truncate text-lg font-bold text-ink">{title}</h2>
          <IconButton label={closeLabel} onClick={onClose}><X className="h-5 w-5" /></IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2">{children}</div>
        {footer ? <footer className="shrink-0 border-t border-line px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function Confirm({
  open, title, message, confirmLabel, cancelLabel, onConfirm, onCancel, danger, loading,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
  loading?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6">
      <div className="absolute inset-0 animate-fade bg-black/40" onClick={onCancel} aria-hidden />
      <div role="alertdialog" aria-modal="true" aria-label={title} className="relative w-full max-w-sm animate-rise rounded-[1.5rem] bg-card p-6 shadow-2xl">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">{message}</p>
        <div className="mt-6 flex gap-3">
          <Button block onClick={onCancel} autoFocus>{cancelLabel}</Button>
          <Button block variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

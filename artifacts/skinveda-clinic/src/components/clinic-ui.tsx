import type { ButtonHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { AlertTriangle, CheckCircle2, LoaderCircle } from "lucide-react";

export type ApiRow = Record<string, unknown>;

export function rows(value: unknown): ApiRow[] {
  if (!value || typeof value !== "object" || !("items" in value)) return [];
  const items = (value as { items?: unknown }).items;
  return Array.isArray(items) ? items as ApiRow[] : [];
}

export function record(value: unknown): ApiRow {
  return value && typeof value === "object" ? value as ApiRow : {};
}

export function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function number(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function money(paise: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);
}

export function todayString(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export function displayDate(value: unknown): string {
  const date = text(value);
  const [year, month, day] = date.split("-");
  return year && month && day ? `${day}/${month}/${year}` : date || "—";
}

export function errorMessage(error: unknown, fallback = "The request could not be completed."): string {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    const message = error.message;
    const marker = ": ";
    const index = message.indexOf(marker);
    return index >= 0 && message.slice(0, index).includes("HTTP") ? message.slice(index + marker.length) : message;
  }
  return fallback;
}

export function PageTitle({
  eyebrow,
  title,
  detail,
  action,
}: {
  eyebrow: string;
  title: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4 rise-in">
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-[.16em] text-primary">{eyebrow}</p>
        <h1 className="font-display text-3xl font-bold tracking-[-.04em] text-foreground md:text-[38px]">{title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{detail}</p>
      </div>
      {action}
    </div>
  );
}

export function Panel({ title, detail, action, children, className = "" }: {
  title?: string;
  detail?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel p-5 md:p-6 ${className}`}>
      {(title || detail || action) && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-lg font-bold tracking-[-.02em]">{title}</h2>}
            {detail && <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block text-[11px] font-semibold text-foreground">{label}</span>
      {children}
    </label>
  );
}

export function Select({ value, onChange, children, className = "", ...props }: {
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange" | "className">) {
  return (
    <select {...props} value={value} onChange={(event) => onChange(event.target.value)} className={`input-control ${className}`}>
      {children}
    </select>
  );
}

export function Button({ children, variant = "secondary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) {
  const style = variant === "primary" ? "button-primary" : variant === "danger" ? "button-danger" : "button-secondary";
  return <button {...props} className={`${style} ${props.className ?? ""}`}>{children}</button>;
}

export function Notice({ children, type = "info" }: { children: ReactNode; type?: "info" | "success" | "error" | "warning" }) {
  const tone = type === "error" ? "notice-error" : type === "success" ? "notice-success" : type === "warning" ? "notice-warning" : "notice-info";
  const Icon = type === "success" ? CheckCircle2 : type === "warning" || type === "error" ? AlertTriangle : null;
  return <div className={`notice ${tone}`} role={type === "error" ? "alert" : "status"}>{Icon && <Icon size={16} className="shrink-0" />}{children}</div>;
}

export function StatusPill({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  const color = normalized === "paid" || normalized === "completed" || normalized === "active"
    ? "pill-good"
    : normalized === "cancelled" || normalized === "expired" || normalized === "no-show"
      ? "pill-bad"
      : normalized === "partial" || normalized === "waiting" || normalized === "in consultation"
        ? "pill-warn"
        : "pill-neutral";
  return <span className={`status-pill ${color}`}>{value}</span>;
}

export function LoadingBlock({ label = "Loading records" }: { label?: string }) {
  return <div className="flex min-h-28 items-center justify-center gap-2 text-xs text-muted-foreground"><LoaderCircle size={16} className="animate-spin" />{label}</div>;
}

export function ErrorNotice({ error, fallback }: { error: unknown; fallback: string }) {
  return <Notice type="error">{errorMessage(error, fallback)}</Notice>;
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="rounded-xl border border-dashed border-[#d8d9d0] bg-[#fbfaf7] px-5 py-8 text-center"><p className="text-sm font-semibold">{title}</p><p className="mx-auto mt-2 max-w-md text-xs leading-5 text-muted-foreground">{detail}</p></div>;
}

export function DemoTag({ value }: { value: unknown }) {
  return value === true ? <span className="demo-tag">DEMO</span> : null;
}


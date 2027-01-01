import { Children, isValidElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, LoaderCircle } from "lucide-react";
import {
  Select as Dropdown,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { toast } from "../hooks/use-toast";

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

export function patientDisplayName(value: unknown, fallback = "Patient"): string {
  const patient = record(value);
  const name = text(patient.name).trim();
  const title = text(patient.title).trim();
  return [title, name].filter(Boolean).join(" ") || fallback;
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
  title,
  detail,
  action,
}: {
  eyebrow?: string;
  title: string;
  detail?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">{title}</h1>
        {detail && <p className="mt-1 text-base text-muted-foreground">{detail}</p>}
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
    <section className={`panel ${className}`}>
      {(title || detail || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-xl font-semibold text-foreground">{title}</h2>}
            {detail && <p className="mt-0.5 text-sm text-muted-foreground">{detail}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, children, className = "" }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block text-sm font-medium text-foreground">{label}</span>
      {children}
    </label>
  );
}

const EMPTY_DROPDOWN_VALUE = "__skinveda_empty_option__";

type SelectOptionProps = {
  value?: string;
  disabled?: boolean;
  children?: ReactNode;
};

export function Select({
  value,
  onChange,
  children,
  className = "",
  disabled = false,
  required,
  name,
  ...triggerProps
}: {
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "value" | "onChange" | "className" | "children" | "disabled">) {
  const options = Children.toArray(children).flatMap((child) => {
    if (!isValidElement(child) || child.type !== "option") return [];
    const option = child.props as SelectOptionProps;
    const label = option.children;
    const optionValue = option.value ?? (typeof label === "string" || typeof label === "number" ? String(label) : "");
    return [{ value: optionValue, label, disabled: option.disabled ?? false }];
  });
  const hasEmptyOption = options.some((option) => option.value === "");
  const activeValue = value === "" && hasEmptyOption ? EMPTY_DROPDOWN_VALUE : value || undefined;

  return (
    <Dropdown
      value={activeValue}
      onValueChange={(selected) => onChange(selected === EMPTY_DROPDOWN_VALUE ? "" : selected)}
      disabled={disabled}
      required={required}
      name={name}
    >
      <SelectTrigger {...triggerProps} className={`clinic-select-trigger ${className}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="clinic-select-content" position="popper">
        {options.map((option, index) => (
          <SelectItem
            key={`${option.value}-${index}`}
            value={option.value === "" ? EMPTY_DROPDOWN_VALUE : option.value}
            disabled={option.disabled}
            className="clinic-select-item"
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Dropdown>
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

export function notifySuccess(message: string) {
  toast({ title: message, variant: "success", duration: 5000 });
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
  return <div className="flex min-h-28 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle size={18} className="animate-spin" />{label}</div>;
}

export function ErrorNotice({ error, fallback }: { error: unknown; fallback: string }) {
  return <Notice type="error">{errorMessage(error, fallback)}</Notice>;
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="rounded-xl border border-dashed border-border bg-white px-6 py-10 text-center"><p className="text-base font-semibold">{title}</p><p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">{detail}</p></div>;
}

export function DemoTag({ value }: { value: unknown }) {
  return null;
}

export function demoSuffix(value: unknown): string {
  return "";
}


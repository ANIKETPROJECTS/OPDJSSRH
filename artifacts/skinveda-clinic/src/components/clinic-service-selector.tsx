import { ChevronDown, X } from "lucide-react";
import { Button, money, number, record, text, type ApiRow } from "@/components/clinic-ui";

export function ClinicServiceSelector({
  services,
  selectedIds,
  onToggle,
  onRemove,
  disabled = false,
  compact = false,
  testId = "clinic-service",
}: {
  services: ApiRow[];
  selectedIds: string[];
  onToggle: (id: string, selected: boolean) => void;
  onRemove: (id: string) => void;
  disabled?: boolean;
  compact?: boolean;
  testId?: string;
}) {
  const active = services.map(record).filter((service) => service.active !== false);
  const consultations = active.filter((service) => text(service.category) === "consultation");
  const procedures = active.filter((service) => text(service.category) !== "consultation");
  const selectedProcedures = procedures.filter((service) => selectedIds.includes(text(service.id)));
  const selectedProcedureTotal = selectedProcedures.reduce((total, service) => {
    const fee = number(service.feePaise);
    return total + fee + Math.round(fee * number(service.gstPercent) / 100);
  }, 0);

  const option = (service: ApiRow) => {
    const id = text(service.id);
    const fee = number(service.feePaise);
    const total = fee + Math.round(fee * number(service.gstPercent) / 100);
    const category = text(service.category) === "consultation" ? "Consultation" : "Procedure";
    const selected = selectedIds.includes(id);
    const compactLabelClass = "inline-flex min-h-10 min-w-[130px] max-w-[152px] flex-none cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-2 text-xs transition";
    const regularLabelClass = "flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition";
    return <label key={id} title={`${category}: ${text(service.name)}, ${money(total)}`} className={`${compact ? compactLabelClass : regularLabelClass} ${selected ? "border-[#b8d2c1] bg-[#edf5ef] text-[#254f43]" : "border-[#e5eae4] bg-white hover:bg-[#f7faf6]"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}>
      <input
        type="checkbox"
        className="h-4 w-4 accent-[#28675c]"
        checked={selected}
        disabled={disabled}
        aria-label={`${category}: ${text(service.name)}, ${money(total)}`}
        data-testid={`${testId}-checkbox-${id}`}
        onChange={(event) => onToggle(id, event.target.checked)}
      />
      <span className={compact ? "min-w-0 flex-1 truncate font-semibold" : "min-w-0 flex-1"}>
        {compact
          ? text(service.name)
          : <><span className="block truncate font-medium">{text(service.name)}</span><span className="text-[10px] font-bold uppercase tracking-wide text-[#77887d]">{category} · GST {number(service.gstPercent)}%</span></>}
      </span>
      <span className="shrink-0 font-mono text-xs font-semibold text-primary">{money(total)}</span>
    </label>;
  };

  const selectedServiceRows = selectedIds.map((id) => {
    const service = services.map(record).find((item) => text(item.id) === id);
    if (!service) return { id, name: "Unavailable service", category: "Service", total: null, inactive: true };
    const fee = number(service.feePaise);
    return {
      id,
      name: text(service.name, "Unavailable service"),
      category: text(service.category) === "consultation" ? "Consultation" : "Procedure",
      total: fee + Math.round(fee * number(service.gstPercent) / 100),
      inactive: service.active === false,
    };
  });

  return <div className={compact ? "flex max-w-full flex-wrap items-center gap-1.5" : "space-y-3"} data-testid={`${testId}-selector`}>
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Consultation and procedure services">
      {consultations.map(option)}
      <details className="relative">
        <summary
          className={`flex min-h-10 min-w-[130px] cursor-pointer list-none items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition hover:bg-[#f6f8f4] [&::-webkit-details-marker]:hidden ${selectedProcedures.length ? "border-[#b8d2c1] bg-[#edf5ef] text-[#254f43]" : "border-[#dfe7df] bg-white text-[#31483e]"} ${disabled ? "pointer-events-none opacity-60" : ""}`}
          aria-label={`Choose procedures, ${selectedProcedures.length} selected`}
          data-testid={`${testId}-procedure-dropdown`}
        >
          <span>Procedures{selectedProcedures.length ? ` (${selectedProcedures.length})` : ""}</span>
          {selectedProcedures.length > 0 && <span className="font-mono text-xs">{money(selectedProcedureTotal)}</span>}
          <ChevronDown size={15} aria-hidden="true" />
        </summary>
        <div className="absolute right-0 top-full z-50 mt-2 max-h-64 w-[min(22rem,calc(100vw-2rem))] space-y-1 overflow-y-auto rounded-xl border border-[#dfe7df] bg-white p-2 shadow-xl">
          {procedures.length ? procedures.map(option) : <p className="p-3 text-sm text-muted-foreground">No active procedures in Clinic Settings.</p>}
        </div>
      </details>
      {consultations.length === 0 && procedures.length === 0 && <p className="text-xs text-muted-foreground">No active services in Clinic Settings.</p>}
    </div>

    {selectedServiceRows.length > 0 && <ul className={`flex flex-wrap gap-2 ${compact ? "max-w-full" : ""}`} data-testid={`${testId}-selected-services`}>
      {selectedServiceRows.map((item) => <li key={item.id} className={`inline-flex min-h-9 max-w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${item.inactive ? "border-[#eddfb8] bg-[#fffaf0] text-amber-900" : "border-[#e3e9e2] bg-white text-[#334b40]"}`} data-testid={`${testId}-selected-${item.id}`}>
        <span className="truncate">{item.category} · {item.name}{item.total === null ? "" : ` · ${money(item.total)}`}{item.inactive ? " · inactive" : ""}</span>
        <Button type="button" variant="secondary" className="!min-h-6 !px-1.5" aria-label={`Remove ${item.name}`} disabled={disabled} data-testid={`${testId}-remove-${item.id}`} onClick={() => onRemove(item.id)}><X size={13} /></Button>
      </li>)}
    </ul>}
  </div>;
}

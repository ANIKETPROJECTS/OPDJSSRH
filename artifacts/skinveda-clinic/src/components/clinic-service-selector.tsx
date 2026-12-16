import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { money, number, record, text, type ApiRow } from "@/components/clinic-ui";

export function displayServiceName(value: unknown): string {
  const name = text(value);
  return name.trim().toLocaleLowerCase() === "consultation" ? "Consultation" : name;
}

export function ClinicServiceSelector({
  services,
  selectedIds,
  onToggle,
  disabled = false,
  compact = false,
  showPrices = true,
  keepOpenOnSelect = false,
  testId = "clinic-service",
}: {
  services: ApiRow[];
  selectedIds: string[];
  onToggle: (id: string, selected: boolean) => void;
  disabled?: boolean;
  compact?: boolean;
  showPrices?: boolean;
  keepOpenOnSelect?: boolean;
  testId?: string;
}) {
  const [proceduresOpen, setProceduresOpen] = useState(false);
  const proceduresRef = useRef<HTMLDetailsElement>(null);
  const active = services.map(record).filter((service) => service.active !== false);
  const consultations = active.filter((service) => text(service.category) === "consultation");
  const procedures = active.filter((service) => text(service.category) !== "consultation");
  const selectedProcedures = procedures.filter((service) => selectedIds.includes(text(service.id)));

  useEffect(() => {
    if (!proceduresOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !proceduresRef.current?.contains(event.target)) setProceduresOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [proceduresOpen]);

  const option = (service: ApiRow, closeOnSelect = false) => {
    const id = text(service.id);
    const fee = number(service.feePaise);
    const total = fee + Math.round(fee * number(service.gstPercent) / 100);
    const category = text(service.category) === "consultation" ? "Consultation" : "Procedure";
    const name = text(service.name);
    const displayName = displayServiceName(name);
    const accessibleLabel = showPrices ? `${category}: ${displayName}, ${money(total)}` : `${category}: ${displayName}`;
    const selected = selectedIds.includes(id);
    const compactLabelClass = "inline-flex h-[46px] w-[180px] flex-none cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[15px] font-semibold transition";
    const regularLabelClass = "flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition";
    const dropdownLabelClass = "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md border border-transparent px-3 py-2 text-sm transition";
    const labelClass = closeOnSelect ? dropdownLabelClass : compact ? compactLabelClass : regularLabelClass;
    const selectedClass = selected
      ? closeOnSelect ? "bg-[#edf5ef] text-[#254f43]" : "border-[#b8d2c1] bg-[#edf5ef] text-[#254f43]"
      : closeOnSelect ? "hover:bg-[#f7faf6]" : "border-[#e5eae4] bg-white hover:bg-[#f7faf6]";
    return <label key={id} title={accessibleLabel} className={`${labelClass} ${selectedClass} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}>
      <input
        type="checkbox"
        className="h-4 w-4 accent-[#28675c]"
        checked={selected}
        disabled={disabled}
        aria-label={accessibleLabel}
        data-testid={`${testId}-checkbox-${id}`}
        onChange={(event) => {
          onToggle(id, event.target.checked);
          if (closeOnSelect && !keepOpenOnSelect) setProceduresOpen(false);
        }}
      />
      <span className={compact ? "min-w-0 flex-1 truncate font-semibold" : "min-w-0 flex-1"}>
        {compact
          ? displayName
          : showPrices
            ? <><span className="block truncate text-xs font-medium leading-4">{displayName}</span><span className="text-[9px] font-semibold uppercase leading-3 tracking-wide text-[#77887d]">{category} · GST {number(service.gstPercent)}%</span></>
            : <span className="block truncate text-xs font-medium leading-4">{displayName}</span>}
      </span>
      {showPrices && <span className="shrink-0 font-mono text-[11px] font-semibold text-primary">{money(total)}</span>}
    </label>;
  };

  return <div className={compact ? "flex max-w-full flex-wrap items-center gap-1.5" : "space-y-3"} data-testid={`${testId}-selector`}>
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Consultation and procedure services">
      {!compact && !showPrices && consultations.length > 0 && <span className="w-full text-xs font-semibold text-muted-foreground">Consultation</span>}
      {consultations.map((service) => option(service))}
      <details
        ref={proceduresRef}
        className={`relative shrink-0 ${compact ? "w-[180px]" : "w-[190px]"}`}
        open={proceduresOpen}
        onToggle={(event) => setProceduresOpen(event.currentTarget.open)}
      >
        <summary
          className={`flex h-[46px] w-full min-w-0 cursor-pointer list-none items-center gap-2 overflow-hidden rounded-lg border px-3 py-2 text-[15px] font-semibold transition hover:bg-[#f6f8f4] [&::-webkit-details-marker]:hidden ${selectedProcedures.length ? "border-[#b8d2c1] bg-[#edf5ef] text-[#254f43]" : "border-[#dfe7df] bg-white text-[#31483e]"} ${disabled ? "pointer-events-none opacity-60" : ""}`}
          aria-label={`Procedure menu, ${selectedProcedures.length} selected`}
          data-testid={`${testId}-procedure-dropdown`}
        >
          <span className="min-w-0 flex-1 truncate">{showPrices ? "Procedures" : "Procedure"}{selectedProcedures.length ? ` (${selectedProcedures.length})` : ""}</span>
          <ChevronDown className={`shrink-0 transition-transform ${proceduresOpen ? "rotate-180" : ""}`} size={15} aria-hidden="true" />
        </summary>
        <div role="group" aria-label="Available procedures" className="absolute left-0 top-full z-50 mt-2 max-h-64 w-[min(20rem,calc(100vw-2rem))] space-y-1 overflow-y-auto rounded-xl border border-[#dfe7df] bg-white p-2 shadow-xl">
          {procedures.length ? procedures.map((service) => option(service, true)) : <p className="p-3 text-sm text-muted-foreground">No active procedures in Clinic Settings.</p>}
        </div>
      </details>
      {consultations.length === 0 && procedures.length === 0 && <p className="text-xs text-muted-foreground">No active services in Clinic Settings.</p>}
    </div>
  </div>;
}

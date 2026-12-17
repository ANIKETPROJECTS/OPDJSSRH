import { useEffect, useState } from "react";
import { Plus, Search, Star, X } from "lucide-react";
import closeIcon from "@assets/close_(1)_1797383078698.png";
import writingIcon from "@assets/wirte_1797382793476.png";
import { Button, Field, demoSuffix, type ApiRow } from "./clinic-ui";
import { ClinicDropdown } from "./clinic-dropdown";

export type RxItemDraft = {
  medicineId: string | null;
  medicineName: string;
  dose: string;
  frequency: string;
  timing: string;
  duration: string;
  quantity: number;
  instructions: string;
};

export const emptyRxItem = (): RxItemDraft => ({
  medicineId: null,
  medicineName: "",
  dose: "",
  frequency: "1-0-0",
  timing: "",
  duration: "7 days",
  quantity: 7,
  instructions: "",
});

const FAVORITES_KEY = "skinveda:prescription:favorite-medicines:v1";
const RECENTS_KEY = "skinveda:prescription:recent-medicines:v1";
const FREQUENCIES = ["1-0-0", "0-0-1", "1-0-1", "1-1-0", "0-1-0", "1-1-1", "SOS", "Once daily", "Twice daily", "Three times daily"];
const TIMINGS = ["Before food", "After food", "Morning", "Evening", "At bedtime"];
const DURATIONS = ["3 days", "5 days", "7 days", "15 days", "1 month"];
const DOSE_SUGGESTIONS = ["1 tablet", "1 capsule", "5 ml", "Apply thin layer", "As directed"];
const DOSE_OPTIONS = [
  { value: "", label: "Choose dose" },
  ...DOSE_SUGGESTIONS.map((dose) => ({ value: dose, label: dose })),
  { value: "custom", label: "Custom…" },
];
const TIMING_OPTIONS = [
  { value: "", label: "Timing" },
  ...TIMINGS.map((timing) => ({ value: timing, label: timing })),
  { value: "custom", label: "Other…" },
];
const DURATION_OPTIONS = [
  ...DURATIONS.map((duration) => ({ value: duration, label: duration })),
  { value: "custom", label: "Custom…" },
];

function readIds(key: string): string[] {
  try {
    const saved = window.localStorage.getItem(key);
    const parsed: unknown = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string").slice(0, 30) : [];
  } catch {
    return [];
  }
}

function quantityFrom(frequency: string, duration: string): number {
  const weeks = duration.match(/(\d+)\s*weeks?/i);
  const months = duration.match(/(\d+)\s*months?/i);
  const days = weeks ? Number(weeks[1]) * 7 : months ? Number(months[1]) * 30 : Number(duration.match(/\d+/)?.[0] ?? 1);
  const schedule = frequency.match(/\d+\s*-\s*\d+\s*-\s*\d+/)?.[0];
  const doses = schedule ? schedule.split("-").reduce((sum, part) => sum + Number(part.trim()), 0)
    : /three|3 times/i.test(frequency) ? 3 : /twice|2 times/i.test(frequency) ? 2 : 1;
  return Math.max(1, Math.min(10000, days * doses));
}

function rowLabel(medicine: ApiRow): string {
  const name = typeof medicine.name === "string" ? medicine.name : "Medicine";
  const genericName = typeof medicine.genericName === "string" ? medicine.genericName : "";
  return genericName && genericName.toLowerCase() !== name.toLowerCase() ? `${name} · ${genericName}` : name;
}

export function PrescriptionMedicineEditor({
  items,
  medicines,
  medicinesLoading = false,
  medicinesError = false,
  onRetry,
  onChange,
}: {
  items: RxItemDraft[];
  medicines: ApiRow[];
  medicinesLoading?: boolean;
  medicinesError?: boolean;
  onRetry?: () => void;
  onChange: (items: RxItemDraft[]) => void;
}) {
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => readIds(FAVORITES_KEY));
  const [recentIds, setRecentIds] = useState<string[]>(() => readIds(RECENTS_KEY));
  const [activePickerIndex, setActivePickerIndex] = useState<number | null>(null);
  const [searchByIndex, setSearchByIndex] = useState<Record<number, string>>({});
  const [instructionsOpen, setInstructionsOpen] = useState<Record<number, boolean>>({});
  const [customTimingOpen, setCustomTimingOpen] = useState<Record<number, boolean>>({});
  const [customDoseOpen, setCustomDoseOpen] = useState<Record<number, boolean>>({});

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(favoriteIds));
    } catch {
      // The editor still works when browser storage is unavailable.
    }
  }, [favoriteIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENTS_KEY, JSON.stringify(recentIds));
    } catch {
      // Recent medicines remain available in component state for this session.
    }
  }, [recentIds]);

  function updateItem(index: number, key: keyof RxItemDraft, value: string | number | null) {
    onChange(items.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const next = { ...item, [key]: value } as RxItemDraft;
      if (key === "frequency" || key === "duration") {
        next.quantity = quantityFrom(next.frequency, next.duration);
      }
      return next;
    }));
  }

  function chooseMedicine(index: number, medicine: ApiRow) {
    const id = typeof medicine._id === "string" ? medicine._id : "";
    if (!id) return;
    onChange(items.map((item, itemIndex) => itemIndex === index
      ? { ...item, medicineId: id, medicineName: String(medicine.name ?? "") }
      : item));
    setRecentIds((current) => [id, ...current.filter((value) => value !== id)].slice(0, 12));
    setSearchByIndex((current) => ({ ...current, [index]: "" }));
    setActivePickerIndex(null);
  }

  function toggleFavorite(id: string) {
    setFavoriteIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [id, ...current]);
  }

  function removeItem(index: number) {
    const remaining = items.filter((_, itemIndex) => itemIndex !== index);
    onChange(remaining.length ? remaining : [emptyRxItem()]);
    setActivePickerIndex(null);
    setSearchByIndex({});
    setInstructionsOpen({});
    setCustomTimingOpen({});
    setCustomDoseOpen({});
  }

  function addItem() {
    onChange([...items, emptyRxItem()]);
    setActivePickerIndex(null);
  }

  return <section className="space-y-3" aria-labelledby="prescription-medicines-title">
    <div className="flex items-center justify-between gap-3">
      <h3 id="prescription-medicines-title" className="text-base font-semibold">Medicines</h3>
      <Button type="button" data-testid="button-add-prescription-medicine" onClick={addItem}><Plus size={14} />Add medicine</Button>
    </div>

    {items.map((item, index) => {
      const itemId = `prescription-medicine-${index}`;
      const query = (activePickerIndex === index ? searchByIndex[index] ?? "" : item.medicineName).trim().toLowerCase();
      const matching = medicines.filter((medicine) => {
        const fields = [medicine.name, medicine.genericName, medicine.category]
          .map((value) => typeof value === "string" ? value.toLowerCase() : "");
        return !query || fields.some((value) => value.includes(query));
      });
      const favorites = matching.filter((medicine) => favoriteIds.includes(String(medicine._id)));
      const recent = matching.filter((medicine) => !favoriteIds.includes(String(medicine._id)) && recentIds.includes(String(medicine._id)));
      const groupedIds = new Set([...favorites, ...recent].map((medicine) => String(medicine._id)));
      const others = matching.filter((medicine) => !groupedIds.has(String(medicine._id)));
      const isCustomDose = Boolean(customDoseOpen[index]) || Boolean(item.dose && !DOSE_SUGGESTIONS.includes(item.dose));
      const isCustomDuration = !DURATIONS.includes(item.duration);
      const isCustomTiming = Boolean(customTimingOpen[index]) || Boolean(item.timing && !TIMINGS.includes(item.timing));
      const rowStarted = Boolean(item.medicineName || item.dose.trim() || item.timing.trim() || item.instructions.trim())
        || item.quantity !== 7 || item.frequency !== "1-0-0" || item.duration !== "7 days";

      return <article key={index} className="prescription-medicine-card" data-testid={`row-prescription-medicine-${index}`}>
        <div className="prescription-medicine-card-head">
          <div className="min-w-0">
            <p className="prescription-medicine-title">Medicine {index + 1}</p>
            {item.medicineName && <p className="prescription-medicine-selected-name">{item.medicineName}</p>}
          </div>
          <div className="prescription-medicine-card-actions">
            <button type="button" className={`icon-button ${instructionsOpen[index] || item.instructions ? "text-primary" : ""}`} aria-label={`${instructionsOpen[index] ? "Hide" : item.instructions ? "Edit" : "Add"} instructions for medicine ${index + 1}`} aria-expanded={Boolean(instructionsOpen[index])} title={item.instructions ? "Edit instructions" : "Add instructions"} data-testid={`button-toggle-medicine-instructions-${index}`} onClick={() => setInstructionsOpen((current) => ({ ...current, [index]: !current[index] }))}><img src={writingIcon} alt="" aria-hidden="true" className="h-5 w-5 object-contain" /><span>Instructions</span></button>
            <button type="button" className="icon-button text-destructive" aria-label={`Remove medicine ${index + 1}`} title="Remove medicine" data-testid={`button-remove-prescription-medicine-${index}`} onClick={() => removeItem(index)}><img src={closeIcon} alt="" aria-hidden="true" className="h-4 w-4 object-contain" /><span>Remove</span></button>
          </div>
        </div>
        <div className="prescription-medicine-primary-grid">
          <div className="relative min-w-0">
            <label htmlFor={itemId} className="mb-1.5 block text-sm font-medium text-foreground">Medicine <span className="text-destructive">*</span></label>
            <div className="relative">
                <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  id={itemId}
                  type="text"
                  role="combobox"
                  required={rowStarted && !item.medicineName}
                  aria-autocomplete="list"
                  aria-expanded={activePickerIndex === index}
                  aria-controls={`${itemId}-options`}
                  autoComplete="off"
                  className="input-control medicine-search-input min-w-0"
                  placeholder="Search medicine…"
                  value={activePickerIndex === index ? searchByIndex[index] ?? "" : item.medicineName}
                  data-testid={`input-prescription-medicine-${index}`}
                  onFocus={() => { setActivePickerIndex(index); setSearchByIndex((current) => ({ ...current, [index]: "" })); }}
                  onChange={(event) => { setActivePickerIndex(index); setSearchByIndex((current) => ({ ...current, [index]: event.target.value })); }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setActivePickerIndex(null);
                      event.currentTarget.blur();
                    }
                  }}
                  onBlur={(event) => {
                    const nextFocus = event.relatedTarget;
                    if (nextFocus instanceof Node && event.currentTarget.parentElement?.contains(nextFocus)) return;
                    setActivePickerIndex((current) => current === index ? null : current);
                  }}
                />
                {item.medicineName && <button type="button" className="icon-button absolute right-1 top-1.5 z-10" aria-label={`Clear selected medicine ${item.medicineName}`} title="Clear selected medicine" data-testid={`button-clear-medicine-${index}`} onMouseDown={(event) => event.preventDefault()} onClick={() => {
                  onChange(items.map((row, rowIndex) => rowIndex === index ? { ...row, medicineId: null, medicineName: "" } : row));
                  setSearchByIndex((current) => ({ ...current, [index]: "" }));
                  setActivePickerIndex(index);
                }}><X size={14} /></button>}
                {activePickerIndex === index && <div id={`${itemId}-options`} role="listbox" aria-label="Medicine search results" className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-white p-1 shadow-xl">
                  {favorites.length > 0 && <MedicineGroup label="Favourites" medicines={favorites} favoriteIds={favoriteIds} index={index} onChoose={chooseMedicine} onToggleFavorite={toggleFavorite} />}
                  {recent.length > 0 && <MedicineGroup label="Recent" medicines={recent} favoriteIds={favoriteIds} index={index} onChoose={chooseMedicine} onToggleFavorite={toggleFavorite} />}
                  {others.length > 0 && <MedicineGroup label={favorites.length || recent.length ? "All medicines" : "Medicines"} medicines={others} favoriteIds={favoriteIds} index={index} onChoose={chooseMedicine} onToggleFavorite={toggleFavorite} />}
                  {matching.length === 0 && medicinesLoading && <p className="px-3 py-4 text-sm text-muted-foreground" role="status">Loading pharmacy medicines…</p>}
                  {matching.length === 0 && medicinesError && <div className="px-3 py-4 text-sm text-muted-foreground"><p>Pharmacy medicines could not be loaded.</p>{onRetry && <Button type="button" className="mt-2" onMouseDown={(event) => event.preventDefault()} onClick={onRetry}>Retry</Button>}</div>}
                  {matching.length === 0 && !medicinesLoading && !medicinesError && <p className="px-3 py-4 text-sm text-muted-foreground" data-testid={`text-no-medicine-results-${index}`}>{medicines.length ? "No match. Try another name or generic name." : "No medicines are available in Pharmacy yet."}</p>}
                </div>}
            </div>
            {item.medicineName && item.medicineId && !medicines.some((medicine) => String(medicine._id) === item.medicineId) && <p className="mt-1 text-xs text-amber-800">This saved medicine is no longer in the active pharmacy list. It will stay on this prescription unless you replace it.</p>}
          </div>

          <Field label={<>Dose <span className="text-destructive">*</span></>}>
            <ClinicDropdown
              options={DOSE_OPTIONS}
              value={isCustomDose ? "custom" : item.dose}
              placeholder="Choose dose"
              ariaLabel={`Dose for medicine ${index + 1}`}
              testId={`select-prescription-dose-${index}`}
              onChange={(value) => {
              if (value === "custom") {
                setCustomDoseOpen((current) => ({ ...current, [index]: true }));
                if (!isCustomDose) updateItem(index, "dose", "");
              } else {
                setCustomDoseOpen((current) => ({ ...current, [index]: false }));
                updateItem(index, "dose", value);
              }
            }} />
            {isCustomDose && <input className="input-control mt-1.5" required={Boolean(item.medicineName)} value={item.dose} onChange={(event) => updateItem(index, "dose", event.target.value)} placeholder="Type prescribed dose" aria-label={`Custom dose for medicine ${index + 1}`} data-testid={`input-prescription-custom-dose-${index}`} />}
          </Field>
        </div>

        <div className="prescription-medicine-details-grid">
          <Field label={<>Frequency <span className="text-destructive">*</span></>}>
            <ClinicDropdown
              options={[
                ...(!FREQUENCIES.includes(item.frequency) ? [{ value: item.frequency, label: `${item.frequency} (saved)` }] : []),
                ...FREQUENCIES.map((frequency) => ({ value: frequency, label: frequency })),
              ]}
              value={item.frequency}
              placeholder="Choose frequency"
              ariaLabel={`Frequency for medicine ${index + 1}`}
              testId={`select-prescription-frequency-${index}`}
              onChange={(value) => updateItem(index, "frequency", value)}
            />
          </Field>

          <Field label="Timing">
            <ClinicDropdown
              options={TIMING_OPTIONS}
              value={isCustomTiming ? "custom" : item.timing}
              placeholder="Timing"
              ariaLabel={`Timing for medicine ${index + 1}`}
              testId={`select-prescription-timing-${index}`}
              onChange={(value) => {
              if (value === "custom") {
                setCustomTimingOpen((current) => ({ ...current, [index]: true }));
                if (!isCustomTiming) updateItem(index, "timing", "");
              } else {
                setCustomTimingOpen((current) => ({ ...current, [index]: false }));
                updateItem(index, "timing", value);
              }
            }} />
            {isCustomTiming && <input className="input-control mt-1.5" value={item.timing} onChange={(event) => updateItem(index, "timing", event.target.value)} placeholder="Enter timing" aria-label={`Custom timing for medicine ${index + 1}`} data-testid={`input-prescription-custom-timing-${index}`} />}
          </Field>

          <Field label={<>Duration <span className="text-destructive">*</span></>}>
            <ClinicDropdown
              options={DURATION_OPTIONS}
              value={isCustomDuration ? "custom" : item.duration}
              placeholder="Choose duration"
              ariaLabel={`Duration for medicine ${index + 1}`}
              testId={`select-prescription-duration-${index}`}
              onChange={(value) => updateItem(index, "duration", value === "custom" ? "" : value)}
            />
            {isCustomDuration && <input className="input-control mt-1.5" required value={item.duration} onChange={(event) => updateItem(index, "duration", event.target.value)} placeholder="e.g. 10 days" aria-label={`Custom duration for medicine ${index + 1}`} data-testid={`input-prescription-custom-duration-${index}`} />}
          </Field>

          <Field label="Quantity">
            <input className="input-control text-center" type="number" min="1" max="10000" step="1" required={Boolean(item.medicineName)} value={item.quantity || ""} onChange={(event) => updateItem(index, "quantity", event.target.value === "" ? 0 : Number(event.target.value))} aria-label={`Quantity for medicine ${index + 1}`} data-testid={`input-prescription-quantity-${index}`} />
          </Field>
        </div>

        {instructionsOpen[index] && <div className="mt-3">
          <Field label="Instructions (optional)">
            <textarea rows={1} className="input-control prescription-instructions-textarea" value={item.instructions} onChange={(event) => updateItem(index, "instructions", event.target.value)} placeholder="Additional patient instructions" data-testid={`input-prescription-instructions-${index}`} />
          </Field>
        </div>}
      </article>;
    })}
  </section>;
}

function MedicineGroup({
  label,
  medicines,
  favoriteIds,
  index,
  onChoose,
  onToggleFavorite,
}: {
  label: string;
  medicines: ApiRow[];
  favoriteIds: string[];
  index: number;
  onChoose: (index: number, medicine: ApiRow) => void;
  onToggleFavorite: (id: string) => void;
}) {
  return <div role="group" aria-label={label}>
    <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
    {medicines.map((medicine) => {
      const id = String(medicine._id);
      const favorite = favoriteIds.includes(id);
      return <div className="flex items-center gap-1" key={id}>
        <button type="button" role="option" aria-selected="false" className="min-w-0 flex-1 rounded-md px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid={`option-prescription-medicine-${index}-${id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => onChoose(index, medicine)}>
          <span className="block truncate font-medium">{rowLabel(medicine)}{demoSuffix(medicine.isDemo)}</span>
          {typeof medicine.category === "string" && medicine.category && <span className="block truncate text-xs text-muted-foreground">{medicine.category}</span>}
        </button>
        <button type="button" className="icon-button shrink-0" aria-label={`${favorite ? "Remove" : "Add"} ${String(medicine.name)} ${favorite ? "from" : "to"} favourites`} aria-pressed={favorite} title={favorite ? "Remove from favourites" : "Add to favourites"} data-testid={`button-favorite-medicine-${index}-${id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => onToggleFavorite(id)}>
          <Star size={15} className={favorite ? "fill-amber-400 text-amber-500" : "text-muted-foreground"} />
        </button>
      </div>;
    })}
  </div>;
}

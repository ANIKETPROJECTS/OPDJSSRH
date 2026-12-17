type PrescriptionArea = "prescriptions" | "handwritten";

const tabs: { id: PrescriptionArea; label: string }[] = [
  { id: "prescriptions", label: "Prescriptions" },
  { id: "handwritten", label: "Handwritten Rx" },
];

export function PrescriptionAreaTabs({ active, onChange }: { active: PrescriptionArea; onChange: (value: PrescriptionArea) => void }) {
  return (
    <div aria-label="Filter prescription list" className="prescription-area-tabs mb-5 flex flex-wrap gap-1 border-b border-border" role="group">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active === tab.id}
            data-testid={`tab-${tab.id}`}
            onClick={() => onChange(tab.id)}
            className={`inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-semibold transition-colors ${
              active === tab.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:border-[#cbd9d1] hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
    </div>
  );
}

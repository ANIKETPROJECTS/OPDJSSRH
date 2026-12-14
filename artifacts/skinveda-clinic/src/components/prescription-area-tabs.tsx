import { Link } from "wouter";

type PrescriptionArea = "prescriptions" | "handwritten";

const tabs: { id: PrescriptionArea; label: string; href: string }[] = [
  { id: "prescriptions", label: "Prescriptions", href: "/prescriptions" },
  { id: "handwritten", label: "Handwritten Rx", href: "/handwritten-prescriptions" },
];

export function PrescriptionAreaTabs({ active }: { active: PrescriptionArea }) {
  return (
    <nav aria-label="Prescription sections" className="mb-5 border-b border-border">
      <div className="flex flex-wrap gap-1">
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={active === tab.id ? "page" : undefined}
            data-testid={`tab-${tab.id}`}
            className={`inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-semibold transition-colors ${
              active === tab.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:border-[#cbd9d1] hover:text-foreground"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

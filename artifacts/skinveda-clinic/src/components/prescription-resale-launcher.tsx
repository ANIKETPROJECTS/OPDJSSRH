import { useState } from "react";
import { useLocation } from "wouter";
import { ArrowRight } from "lucide-react";
import { getCurrentAppRoute, routeWithSource } from "../lib/navigation";
import { Button, ErrorNotice } from "./clinic-ui";

const RESALE_PREFILL_KEY = "skinveda:resale-prefill:v1";

type PrescribedMedicine = {
  medicineId: string | null;
  medicineName: string;
};

export function PrescriptionResaleLauncher({
  patientId,
  items,
}: {
  patientId: string;
  items: PrescribedMedicine[];
}) {
  const [, setLocation] = useLocation();
  const prescribed = items.filter((item) => item.medicineName.trim());
  const [error, setError] = useState("");

  function continueToResaleBills() {
    if (!patientId || prescribed.length === 0) return;
    setError("");
    try {
      window.sessionStorage.setItem(RESALE_PREFILL_KEY, JSON.stringify({
        patientId,
        items: prescribed.map((item) => ({
          medicineId: item.medicineId,
          medicineName: item.medicineName.trim(),
        })),
      }));
    } catch {
      setError("Could not open Resale Bills. Please try again.");
      return;
    }
    const target = routeWithSource("/pharmacy/resale-bills?fromPrescription=1", getCurrentAppRoute());
    setLocation(target);
  }

  return <div className="prescription-resale-launcher" data-testid="section-prescription-resale">
    {error && <ErrorNotice error={error} fallback="Could not open Resale Bills." />}
    {prescribed.length > 0 && <Button
      type="button"
      variant="primary"
      data-testid="button-open-resale-bill-from-prescription"
      onClick={continueToResaleBills}
      disabled={!patientId}
    >
      Continue to Resale Bills <ArrowRight size={15} />
    </Button>}
  </div>;
}

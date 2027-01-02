import { useState } from "react";
import { useLocation } from "wouter";
import { ArrowRight, Pill } from "lucide-react";
import { getCurrentAppRoute, routeWithSource } from "../lib/navigation";
import { Button, ErrorNotice, Notice } from "./clinic-ui";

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
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [error, setError] = useState("");
  const prescribed = items.filter((item) => item.medicineName.trim());
  const selectedItems = prescribed
    .map((item, index) => ({ item, index }))
    .filter(({ index }) => selected[index])
    .map(({ item }) => ({
      medicineId: item.medicineId,
      medicineName: item.medicineName.trim(),
    }));

  function continueToResaleBills() {
    if (!patientId || selectedItems.length === 0) return;
    setError("");
    try {
      window.sessionStorage.setItem(RESALE_PREFILL_KEY, JSON.stringify({
        patientId,
        items: selectedItems,
      }));
    } catch {
      setError("The resale prefill could not be saved in this browser. Allow session storage and try again.");
      return;
    }
    const target = routeWithSource("/pharmacy/resale-bills?fromPrescription=1", getCurrentAppRoute());
    setLocation(target);
  }

  return <section className="prescription-resale-launcher" aria-labelledby="prescription-resale-title" data-testid="section-prescription-resale">
    <div className="prescription-resale-heading">
      <div>
        <h2 id="prescription-resale-title"><Pill size={18} />Optional medicine purchase</h2>
        <p>Choose only the medicines the patient wants to purchase from the clinic.</p>
      </div>
      <span>{prescribed.length} prescribed</span>
    </div>
    {prescribed.length === 0 ? <p className="prescription-resale-empty">No medicines were prescribed.</p> : <>
      <div className="prescription-resale-items">
        {prescribed.map((item, index) => <label className="prescription-resale-item" key={`${item.medicineId ?? "custom"}-${index}`}>
          <input
            type="checkbox"
            checked={selected[index] === true}
            data-testid={`select-prescribed-medicine-${index}`}
            aria-label={`Include ${item.medicineName} in the optional resale bill`}
            onChange={(event) => setSelected((current) => ({ ...current, [index]: event.target.checked }))}
          />
          <span>{item.medicineName}</span>
          <small>Prescribed</small>
        </label>)}
      </div>
      <Notice type="info">Consultation and procedure payments are collected at appointment booking and are not billed again here. Prescription quantities are not set here; Reception enters quantity, batch, and price in Resale Bills. No invoice or stock change happens until the resale bill is saved.</Notice>
      {error && <ErrorNotice error={error} fallback="Could not open Resale Bills." />}
      <div className="prescription-resale-actions">
        <span>{selectedItems.length ? `${selectedItems.length} medicine${selectedItems.length === 1 ? "" : "s"} selected` : "Leave all unchecked if the patient is not buying medicine."}</span>
        <Button type="button" variant="primary" data-testid="button-open-resale-bill-from-prescription" onClick={continueToResaleBills} disabled={!patientId || selectedItems.length === 0}>
          Continue to Resale Bills <ArrowRight size={15} />
        </Button>
      </div>
    </>}
  </section>;
}

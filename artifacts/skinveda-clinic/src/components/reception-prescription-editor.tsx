import { displayDate, record, Select, text, type ApiRow } from "./clinic-ui";

function Value({ label, value, testId }: { label: string; value: unknown; testId?: string }) {
  const content = text(value);
  if (!content.trim()) return null;
  return <div className="min-w-0">
    <dt className="prescription-review-field-label">{label}</dt>
    <dd className="prescription-review-field-value" data-testid={testId}>{content}</dd>
  </div>;
}

export function ReceptionPrescriptionDetail({ prescription, patient, services, medicineSources, onMedicineSourceChange, purchaseLocked }: {
  prescription: ApiRow;
  patient: ApiRow;
  services: ApiRow[];
  medicineSources: Record<number, "clinic" | "outside">;
  onMedicineSourceChange: (index: number, source: "clinic" | "outside") => void;
  purchaseLocked: boolean;
}) {
  const items = Array.isArray(prescription.items) ? prescription.items.map(record) : [];
  const serviceIds = Array.isArray(prescription.serviceIds) ? prescription.serviceIds.map(String) : [];
  const selectedServices = services.filter((service) => serviceIds.includes(text(service.id)));
  const allergies = Array.isArray(patient.allergies) ? patient.allergies.map(String).filter(Boolean).join(", ") : text(patient.allergies);
  const followUp = text(prescription.followUpDate);
  const hasClinicalNotes = [prescription.complaints, prescription.findings, prescription.diagnosis, prescription.advice, followUp, ...selectedServices.map((service) => service.name)]
    .some((value) => text(value).trim().length > 0);

  return <div className="prescription-review-details" data-testid="panel-review-prescription-details">
    <section className="prescription-review-section" data-testid="section-review-patient-editor">
      <dl className="prescription-review-patient-grid">
        <Value label="Name" value={patient.name} testId="text-review-patient-name" />
        <Value label="Patient ID" value={patient.patientId} />
        <Value label="Phone" value={patient.phone} />
        <Value label="Gender" value={patient.gender} />
        <Value label="Skin type" value={patient.skinType} />
        <Value label="Allergies" value={allergies} />
        <Value label="Medical history" value={patient.medicalHistory} />
        <Value label="Current medicines" value={patient.currentMedicines} />
        <Value label="Patient notes" value={patient.notes} testId="text-review-patient-notes" />
      </dl>
    </section>

    {hasClinicalNotes && <section className="prescription-review-section" data-testid="section-review-clinical-editor">
      <dl className="prescription-review-clinical-grid">
        <Value label="Complaints" value={prescription.complaints} testId="text-review-complaints" />
        <Value label="Findings" value={prescription.findings} testId="text-review-findings" />
        <Value label="Diagnosis" value={prescription.diagnosis} testId="text-review-diagnosis" />
        <Value label="Advice" value={prescription.advice} testId="text-review-advice" />
      </dl>
      <dl className="prescription-review-meta">
        {followUp && <Value label="Follow-up" value={displayDate(followUp)} testId="text-review-follow-up" />}
        {selectedServices.length > 0 && <Value label="Visit services" value={selectedServices.map((service) => text(service.name)).filter(Boolean).join(" · ")} testId="list-review-services" />}
      </dl>
    </section>}

    <section className="prescription-review-section" data-testid="section-review-medicine-editor">
      <div className="prescription-review-section-heading"><h3>Medicines</h3><span>{items.length}</span></div>
      {items.length > 0 && <p className="prescription-review-purchase-note">
        {purchaseLocked ? "Purchase choice is locked because billing has already been issued." : "Choose Clinic or Purchased outside. Clinic items are billed and deducted from stock; outside items are not charged here."}
      </p>}
      {items.length ? <div className="prescription-review-medicines" data-testid="list-review-medicines">
        {items.map((item, index) => <article key={`${text(item.medicineId)}-${index}`} className="prescription-review-medicine" data-testid={`card-review-medicine-${index}`}>
          <div className="prescription-review-medicine-fields-scroll">
          <dl className="prescription-review-medicine-fields">
            <div className="prescription-review-medicine-primary">
              <dt className="prescription-review-field-label">Medicine</dt>
              <dd className="prescription-review-field-value" data-testid={`text-review-medicine-${index}`}>
                <span title={text(item.medicineName, "—")}>{text(item.medicineName, "—")}</span>
                <span>{item.quantity == null ? "Qty —" : `Qty ${String(item.quantity)}`}</span>
              </dd>
            </div>
            {(["dose", "frequency", "timing", "duration", "instructions"] as const).map((key) => <Value key={key} label={key === "instructions" ? "Instructions" : key[0].toUpperCase() + key.slice(1)} value={item[key]} />)}
            <div className="prescription-review-medicine-source">
              <dt className="prescription-review-field-label">Purchase</dt>
              <dd className="prescription-review-field-value">
                <Select
                  aria-label={`Purchase source for ${text(item.medicineName, "medicine")}`}
                  data-testid={`select-review-medicine-source-${index}`}
                  value={medicineSources[index] ?? (text(item.purchaseSource) === "outside" ? "outside" : "clinic")}
                  onChange={(source) => onMedicineSourceChange(index, source as "clinic" | "outside")}
                  disabled={purchaseLocked}
                >
                  <option value="clinic">Clinic</option>
                  <option value="outside">Purchased outside</option>
                </Select>
              </dd>
            </div>
          </dl>
          </div>
        </article>)}
      </div> : <p className="py-3 text-sm text-[#68766f]" data-testid="empty-review-medicines">No medicines recorded.</p>}
    </section>
  </div>;
}

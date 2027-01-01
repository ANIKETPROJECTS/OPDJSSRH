import { displayDate, patientDisplayName, record, text, type ApiRow } from "./clinic-ui";

function Value({ label, value, testId }: { label: string; value: unknown; testId?: string }) {
  const content = text(value);
  if (!content.trim()) return null;
  return <div className="min-w-0">
    <dt className="prescription-review-field-label">{label}</dt>
    <dd className="prescription-review-field-value" data-testid={testId}>{content}</dd>
  </div>;
}

export function ReceptionPrescriptionDetail({ prescription, patient, services }: {
  prescription: ApiRow;
  patient: ApiRow;
  services: ApiRow[];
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
        <Value label="Name" value={patientDisplayName(patient)} testId="text-review-patient-name" />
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
      {items.length ? <div className="prescription-review-medicines" data-testid="list-review-medicines">
        {items.map((item, index) => <article key={`${text(item.medicineId)}-${index}`} className="prescription-review-medicine" data-testid={`card-review-medicine-${index}`}>
          <div className="prescription-review-medicine-fields-scroll">
          <dl className="prescription-review-medicine-fields">
            <div className="prescription-review-medicine-primary">
              <dt className="prescription-review-field-label">Medicine</dt>
              <dd className="prescription-review-field-value" data-testid={`text-review-medicine-${index}`}>
                <span title={text(item.medicineName, "—")}>{text(item.medicineName, "—")}</span>
              </dd>
            </div>
            <Value label="Qty" value={item.quantity == null ? "" : String(item.quantity)} testId={`text-review-medicine-quantity-${index}`} />
            {(["dose", "frequency", "timing", "duration", "instructions"] as const).map((key) => <Value key={key} label={key === "instructions" ? "Instructions" : key[0].toUpperCase() + key.slice(1)} value={item[key]} />)}
          </dl>
          </div>
        </article>)}
      </div> : <p className="py-3 text-sm text-[#68766f]" data-testid="empty-review-medicines">No medicines recorded.</p>}
    </section>
  </div>;
}

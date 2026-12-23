import { CalendarDays, ClipboardList, UserRound } from "lucide-react";
import { displayDate, record, text, type ApiRow } from "./clinic-ui";

function Value({ label, value, testId }: { label: string; value: unknown; testId?: string }) {
  const content = text(value);
  if (!content.trim()) return null;
  return <div className="min-w-0">
    <dt className="text-[11px] font-semibold uppercase tracking-[.08em] text-[#68766f]">{label}</dt>
    <dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-[#263a32]" data-testid={testId}>{content}</dd>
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
      <div className="prescription-review-section-heading"><UserRound size={17} aria-hidden="true" /><h3>Patient</h3></div>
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
      <div className="prescription-review-section-heading"><ClipboardList size={17} aria-hidden="true" /><h3>Clinical notes</h3></div>
      <dl className="prescription-review-clinical-grid">
        <Value label="Chief complaints" value={prescription.complaints} testId="text-review-complaints" />
        <Value label="Examination findings" value={prescription.findings} testId="text-review-findings" />
        <Value label="Diagnosis" value={prescription.diagnosis} testId="text-review-diagnosis" />
        <Value label="Doctor’s advice" value={prescription.advice} testId="text-review-advice" />
      </dl>
      <div className="prescription-review-meta">
        {followUp && <div className="inline-flex items-center gap-2 text-sm text-[#435c50]"><CalendarDays size={15} aria-hidden="true" /><span>Follow-up</span><strong className="font-semibold text-[#263a32]" data-testid="text-review-follow-up">{displayDate(followUp)}</strong></div>}
        {selectedServices.length > 0 && <div className="prescription-review-services" data-testid="list-review-services">
          <span className="text-[11px] font-semibold uppercase tracking-[.08em] text-[#68766f]">Visit services</span>
          <span className="text-sm text-[#263a32]">{selectedServices.map((service) => text(service.name)).filter(Boolean).join(" · ")}</span>
        </div>}
      </div>
    </section>}

    <section className="prescription-review-section" data-testid="section-review-medicine-editor">
      <div className="prescription-review-section-heading"><h3>Prescribed medicines</h3><span className="text-xs text-[#68766f]">{items.length}</span></div>
      {items.length ? <div className="prescription-review-medicines" data-testid="list-review-medicines">
        {items.map((item, index) => <article key={`${text(item.medicineId)}-${index}`} className="prescription-review-medicine" data-testid={`card-review-medicine-${index}`}>
          <div className="flex min-w-0 items-baseline gap-2"><span className="text-xs font-semibold text-[#708078]">{String(index + 1).padStart(2, "0")}</span><h4 className="min-w-0 break-words text-sm font-semibold text-[#263a32]" data-testid={`text-review-medicine-${index}`}>{text(item.medicineName, "—")}</h4><span className="ml-auto shrink-0 text-xs font-medium text-[#435c50]">{item.quantity == null ? "—" : `Qty ${String(item.quantity)}`}</span></div>
          <dl className="mt-2 grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
            {(["dose", "frequency", "timing", "duration", "instructions"] as const).map((key) => <Value key={key} label={key === "instructions" ? "Instructions" : key[0].toUpperCase() + key.slice(1)} value={item[key]} />)}
          </dl>
        </article>)}
      </div> : <p className="py-3 text-sm text-[#68766f]" data-testid="empty-review-medicines">No medicines recorded.</p>}
    </section>
  </div>;
}

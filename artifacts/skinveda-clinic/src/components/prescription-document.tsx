import { displayDate, number, text, type ApiRow } from "./clinic-ui";
import { HandwritingPreview } from "./prescription-handwriting";
import type { HandwritingStroke } from "@workspace/api-client-react";
import skinVedaLogo from "@assets/image_1796997899164.png";
import timeIcon from "@assets/time_1797622472540.png";
import locationIcon from "@assets/maps-and-flags_(1)_1797622469491.png";
import callIcon from "@assets/call_1797622466844.png";

const DOCTOR_NAME = "Dr. Megha Patil Mahajan";
const DOCTOR_QUALIFICATION = "(B.A.M.S., F.M.S.)";
const CLINIC_ADDRESS = "Shop No. 7, Prabhat Plaza, Shiv Mandir Road, Opp. Vijayalaxmi Sales, Ambernath East, Maharashtra – 421501.";

export function PrescriptionDocument({
  prescription,
  patient,
  services,
  allergies,
  handwritingPages,
  className,
}: {
  prescription: ApiRow;
  patient: ApiRow;
  services: ApiRow[];
  allergies: string[];
  handwritingPages: HandwritingStroke[][];
  className: string;
}) {
  return <div className={`rx-prescription ${className}${handwritingPages.length ? " rx-with-handwriting" : ""}`} data-testid="prescription-document">
    <header className="rx-letterhead">
      <div className="rx-letterhead-profile">
        <img src={skinVedaLogo} alt="SkinVeda clinic logo" className="rx-clinic-logo" />
        <div className="rx-doctor-details">
          <strong>{DOCTOR_NAME}</strong>
          <span>{DOCTOR_QUALIFICATION}</span>
          <span>Diploma in Cosmetology</span>
          <span>Trichology &amp; Obesity Management</span>
          <span>Reg. No. 1-87325-A</span>
        </div>
      </div>
      <div className="rx-letterhead-fact rx-timings">
        <img src={timeIcon} alt="" aria-hidden="true" className="rx-letterhead-fact-icon" />
        <div className="rx-letterhead-fact-copy">
          <strong>Timings (Mon–Sat)</strong>
          <span>Morning: 10:00 AM to 2:00 PM</span>
          <span>Evening: 5:00 PM to 8:30 PM</span>
        </div>
      </div>
      <div className="rx-letterhead-fact rx-location">
        <img src={locationIcon} alt="" aria-hidden="true" className="rx-letterhead-fact-icon" />
        <div className="rx-letterhead-fact-copy">
          <strong>Location</strong>
          <address>{CLINIC_ADDRESS}</address>
        </div>
      </div>
      <div className="rx-letterhead-fact rx-clinic-contact">
        <img src={callIcon} alt="" aria-hidden="true" className="rx-letterhead-fact-icon" />
        <div className="rx-letterhead-fact-copy">
          <strong>Call</strong>
          <a href="tel:9371566551">93715 66551</a>
        </div>
      </div>
    </header>

    <div className="rx-title-row">
      <div><span className="rx-overline">Clinical record</span><h2>Prescription</h2></div>
      <div className="rx-date-block"><span>Prescription date</span><strong>{displayDate(prescription.createdLocalDate)}</strong></div>
    </div>

    <section className="rx-section rx-patient-section">
      <h3>Patient information</h3>
      <div className="rx-patient-grid">
        <div><span>Patient name</span><strong>{text(patient.name, "Patient")}</strong></div>
        <div><span>Patient ID</span><strong>{text(patient.patientId, "—")}</strong></div>
        {text(patient.gender) && <div><span>Gender</span><strong>{text(patient.gender)}</strong></div>}
        {text(patient.phone) && <div><span>Phone</span><strong>{text(patient.phone)}</strong></div>}
      </div>
      {allergies.length > 0 && <p className="rx-allergy-note"><strong>Known allergies:</strong> {allergies.join(", ")}</p>}
    </section>

    {(Boolean(prescription.complaints) || Boolean(prescription.findings) || Boolean(prescription.diagnosis) || services.length > 0) && <section className="rx-section">
      <h3>Consultation and assessment</h3>
      <div className="rx-clinical-grid">
        {Boolean(prescription.complaints) && <div className="rx-detail"><span>Chief complaints</span><p>{text(prescription.complaints)}</p></div>}
        {Boolean(prescription.findings) && <div className="rx-detail"><span>Examination findings</span><p>{text(prescription.findings)}</p></div>}
        {Boolean(prescription.diagnosis) && <div className="rx-detail"><span>Diagnosis</span><p>{text(prescription.diagnosis)}</p></div>}
        {services.length > 0 && <div className="rx-detail"><span>Consultation and selected services</span><p>{services.map((service) => text(service.name)).join(" · ")}</p></div>}
      </div>
    </section>}

    <section className="rx-section rx-medicine-section">
      <div className="rx-section-title"><span className="rx-rx-mark">Rx</span><div><span className="rx-overline">Treatment plan</span><h3>Medicines</h3></div></div>
      {Array.isArray(prescription.items) && prescription.items.length > 0 ? <table className="rx-medicine-table">
        <thead><tr><th>Medicine</th><th>Dose &amp; instructions</th><th>Frequency / timing</th><th>Duration</th><th>Qty</th></tr></thead>
        <tbody>{(prescription.items as unknown[]).map((value, index) => {
          const item = value && typeof value === "object" ? value as ApiRow : {};
          return <tr key={index}>
            <td><strong>{text(item.medicineName, "Medicine")}</strong></td>
            <td>{text(item.dose) || "—"}{text(item.instructions) && <small>{text(item.instructions)}</small>}</td>
            <td>{[text(item.frequency), text(item.timing)].filter(Boolean).join(" · ") || "—"}</td>
            <td>{text(item.duration) || "—"}</td>
            <td className="rx-quantity">{number(item.quantity)}</td>
          </tr>;
        })}</tbody>
      </table> : <p className="rx-empty-medicines">No typed medicines were recorded.</p>}
    </section>

    {(Boolean(prescription.advice) || Boolean(prescription.followUpDate)) && <section className="rx-advice-section">
      {Boolean(prescription.advice) && <div className="rx-detail"><span>Advice and care instructions</span><p>{text(prescription.advice)}</p></div>}
      {Boolean(prescription.followUpDate) && <div className="rx-follow-up"><span>Next follow-up</span><strong>{displayDate(prescription.followUpDate)}</strong></div>}
    </section>}

    {handwritingPages.map((page, index) => <section
      key={index}
      className="rx-section rx-handwriting-section handwriting-print-page"
      data-testid={`prescription-handwriting-page-${index + 1}`}
      style={{ breakAfter: index < handwritingPages.length - 1 ? "page" : "auto" }}
    >
      <h3>Handwritten prescription · Page {index + 1} of {handwritingPages.length}</h3>
      {page.length ? <HandwritingPreview strokes={page} className={className.includes("print-only") ? "handwriting-print" : "rx-handwriting-preview"} /> : <div className={className.includes("print-only") ? "handwriting-print aspect-[1000/1414] bg-white" : "rx-handwriting-preview"} />}
    </section>)}

    <footer className="rx-signature">
      <div className="rx-signature-line" />
      <strong>{DOCTOR_NAME}</strong>
      <span>Doctor’s signature and clinic stamp</span>
    </footer>
    <p className="rx-document-footer">Patient copy</p>
  </div>;
}

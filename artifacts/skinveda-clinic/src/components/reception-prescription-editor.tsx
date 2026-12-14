import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Save, Trash2 } from "lucide-react";
import { ClinicServiceSelector } from "./clinic-service-selector";
import {
  getGetStockQueryKey,
  getGetPatientQueryKey,
  getGetPrescriptionQueryKey,
  getListPatientsQueryKey,
  getListPrescriptionsQueryKey,
  getListMedicinesQueryKey,
  useGetPatient,
  useGetStock,
  useListMedicines,
  useUpdatePatient,
  useUpdatePrescription,
  type PatientInput,
  type PrescriptionInput,
} from "@workspace/api-client-react";
import { Button, ErrorNotice, Field, Notice, Panel, Select, number, record, rows, text, todayString, type ApiRow } from "./clinic-ui";

type MedicineRow = {
  medicineId: string;
  medicineName: string;
  dose: string;
  frequency: string;
  timing: string;
  duration: string;
  quantity: string;
  instructions: string;
};
export type ReceptionBillingDraft = {
  prescriptionId: string;
  items: { medicineId: string | null; medicineName: string; quantity: number }[];
  serviceIds: string[];
  dirty: boolean;
};
type PatientDraft = Record<keyof PatientInput, string>;
type PrescriptionDraft = {
  complaints: string;
  findings: string;
  diagnosis: string;
  procedures: string;
  investigations: string;
  advice: string;
  followUpDate: string;
  vitals: Record<string, string>;
};

const clinicalFields: { key: keyof Omit<PrescriptionDraft, "vitals">; label: string }[] = [
  { key: "complaints", label: "Chief complaints" }, { key: "findings", label: "Examination findings" },
  { key: "diagnosis", label: "Diagnosis" }, { key: "procedures", label: "Procedures" },
  { key: "investigations", label: "Investigations" }, { key: "advice", label: "Doctor’s advice" },
];
const vitalsNames = ["bloodPressure", "pulse", "temperature", "weight", "height", "spo2"];
const vitalsLabels: Record<string, string> = { bloodPressure: "Blood pressure", pulse: "Pulse", temperature: "Temperature", weight: "Weight", height: "Height", spo2: "SpO₂" };
const blankMedicine = (): MedicineRow => ({ medicineId: "", medicineName: "", dose: "", frequency: "", timing: "", duration: "", quantity: "1", instructions: "" });

function patientDraft(patient: ApiRow): PatientDraft {
  return {
    name: text(patient.name), phone: text(patient.phone), gender: text(patient.gender), age: patient.age == null ? "" : String(patient.age),
    dob: text(patient.dob).slice(0, 10), address: text(patient.address), email: text(patient.email), bloodGroup: text(patient.bloodGroup),
    allergies: Array.isArray(patient.allergies) ? patient.allergies.map(String).join(", ") : text(patient.allergies),
    medicalHistory: text(patient.medicalHistory), currentMedicines: text(patient.currentMedicines), skinType: text(patient.skinType),
    referralSource: text(patient.referralSource), notes: text(patient.notes),
  };
}

function prescriptionDraft(prescription: ApiRow): PrescriptionDraft {
  const vitals = record(prescription.vitals);
  return {
    complaints: text(prescription.complaints), findings: text(prescription.findings), diagnosis: text(prescription.diagnosis),
    procedures: text(prescription.procedures), investigations: text(prescription.investigations), advice: text(prescription.advice),
    followUpDate: text(prescription.followUpDate).slice(0, 10),
    vitals: Object.fromEntries(Object.entries(vitals).map(([key, value]) => [key, String(value ?? "")])),
  };
}

function medicineDraft(item: ApiRow): MedicineRow {
  return {
    medicineId: text(item.medicineId), medicineName: text(item.medicineName), dose: text(item.dose), frequency: text(item.frequency),
    timing: text(item.timing), duration: text(item.duration), quantity: item.quantity == null ? "1" : String(item.quantity), instructions: text(item.instructions),
  };
}

function availableStock(stock: ApiRow | undefined) {
  const batches = Array.isArray(stock?.batches) ? stock.batches.map(record) : [];
  const unexpired = batches
    .filter((batch) => text(batch.expiry) >= todayString())
    .sort((a, b) => text(a.expiry).localeCompare(text(b.expiry)) || text(a.createdAt).localeCompare(text(b.createdAt)));
  return unexpired.reduce((sum, item) => sum + Math.max(0, number(item.quantity)), 0);
}

function InputField({ label, value, onChange, id, type = "text" }: { label: string; value: string; onChange: (value: string) => void; id: string; type?: string }) {
  return <Field label={label}><input id={id} data-testid={`input-review-${id}`} className="input-control !min-h-10 !text-sm" type={type} value={value} onChange={(event) => onChange(event.target.value)} /></Field>;
}

export function ReceptionPrescriptionEditor({ prescription, services, servicesLoading, servicesError, onRetryServices, billed, onSaved, onPartialSave, onDraftChange }: {
  prescription: ApiRow;
  services: ApiRow[];
  servicesLoading: boolean;
  servicesError: boolean;
  onRetryServices: () => void;
  billed: boolean;
  onSaved: (prescription: ApiRow) => void;
  onPartialSave: (message: string) => void;
  onDraftChange: (draft: ReceptionBillingDraft) => void;
}) {
  const queryClient = useQueryClient();
  const prescriptionId = text(prescription._id);
  const patientId = typeof prescription.patientId === "string" ? prescription.patientId : text(record(prescription.patientId)._id);
  const patientQuery = useGetPatient(patientId, { query: { enabled: Boolean(patientId), queryKey: getGetPatientQueryKey(patientId), refetchOnWindowFocus: true } });
  const updatePrescription = useUpdatePrescription();
  const updatePatient = useUpdatePatient();
  const medicineQuery = useListMedicines({}, { query: { queryKey: getListMedicinesQueryKey({}), refetchOnWindowFocus: true } });
  const stockQuery = useGetStock({ query: { queryKey: getGetStockQueryKey(), refetchInterval: 30_000, refetchOnWindowFocus: true } });
  const catalog = rows(medicineQuery.data).filter((medicine) => medicine.active !== false);
  const stockByMedicine = new Map(rows(stockQuery.data).map((entry) => {
    const stock = record(entry);
    return [text(record(stock.medicine)._id), stock] as const;
  }));
  const currentPatient = record(patientQuery.data);
  const activeServices = services.filter((service) => service.active !== false);
  const [draftPatient, setDraftPatient] = useState<PatientDraft>(() => patientDraft(currentPatient));
  const [draftRx, setDraftRx] = useState<PrescriptionDraft>(() => prescriptionDraft(prescription));
  const [medicineRows, setMedicineRows] = useState<MedicineRow[]>(() => (Array.isArray(prescription.items) ? prescription.items.map((item) => medicineDraft(record(item))) : []));
  const [serviceIds, setServiceIds] = useState<string[]>(() => Array.isArray(prescription.serviceIds) ? prescription.serviceIds.map(String) : []);
  const inactiveSelectedIds = !servicesLoading && !servicesError
    ? serviceIds.filter((id) => !activeServices.some((service) => text(service.id) === id))
    : [];
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [initializedId, setInitializedId] = useState("");

  useEffect(() => {
    if (!prescriptionId || !patientQuery.data || initializedId === prescriptionId) return;
    setDraftPatient(patientDraft(currentPatient));
    setDraftRx(prescriptionDraft(prescription));
    setMedicineRows(Array.isArray(prescription.items) ? prescription.items.map((item) => medicineDraft(record(item))) : []);
    setServiceIds(Array.isArray(prescription.serviceIds) ? prescription.serviceIds.map(String) : []);
    setDirty(false);
    setInitializedId(prescriptionId);
  }, [prescriptionId, initializedId, patientQuery.data, prescription]);

  useEffect(() => {
    if (!prescriptionId || initializedId !== prescriptionId) return;
    onDraftChange({
      prescriptionId,
      items: medicineRows.map((item) => ({
        medicineId: item.medicineId || null,
        medicineName: item.medicineName,
        quantity: Math.max(1, Math.ceil(Number(item.quantity) || 1)),
      })),
      serviceIds,
      dirty,
    });
  }, [prescriptionId, initializedId, medicineRows, serviceIds, dirty, onDraftChange]);

  function changed() { setDirty(true); setNotice(null); onPartialSave(""); }
  function patientField(key: keyof PatientInput, value: string) { setDraftPatient((current) => ({ ...current, [key]: value })); changed(); }
  function rxField(key: keyof Omit<PrescriptionDraft, "vitals">, value: string) { setDraftRx((current) => ({ ...current, [key]: value })); changed(); }
  function vitalField(key: string, value: string) { setDraftRx((current) => ({ ...current, vitals: { ...current.vitals, [key]: value } })); changed(); }
  function medicineField(index: number, key: keyof MedicineRow, value: string) {
    setMedicineRows((current) => current.map((item, rowIndex) => {
      if (rowIndex !== index) return item;
      if (key === "medicineId") {
        const medicine = catalog.find((entry) => (text(entry._id) || text(entry.id)) === value);
        return { ...item, medicineId: value, medicineName: text(medicine?.name) };
      }
      return { ...item, [key]: value };
    }));
    changed();
  }

  async function save() {
    if (!prescriptionId || !patientId || updatePrescription.isPending || updatePatient.isPending) return;
    if (billed) {
      setNotice({ type: "error", text: "This prescription has been billed and is read-only." });
      return;
    }
    if (!draftPatient.name.trim() || !draftPatient.phone.trim()) {
      setNotice({ type: "error", text: "Patient name and phone are required." });
      return;
    }
    const age = draftPatient.age.trim() ? Number(draftPatient.age) : null;
    if (age !== null && (!Number.isInteger(age) || age < 0 || age > 125)) {
      setNotice({ type: "error", text: "Enter an age from 0 to 125." });
      return;
    }
    const invalidMedicine = medicineRows.some((item) => !item.medicineId || !item.medicineName || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1);
    if (invalidMedicine) {
      setNotice({ type: "error", text: "Choose a catalog medicine and a whole-number quantity of at least 1 for every medicine row." });
      return;
    }
    if (inactiveSelectedIds.length > 0) {
      setNotice({ type: "error", text: "Remove unavailable clinic services before saving or invoicing." });
      return;
    }
    if (medicineRows.length > 0 && (medicineQuery.isLoading || medicineQuery.isError)) {
      setNotice({ type: "error", text: "Load the medicine catalog before saving medicine rows." });
      return;
    }
    setNotice(null);
    const patientPayload: PatientInput = {
      name: draftPatient.name.trim(), phone: draftPatient.phone.trim(),
      gender: (draftPatient.gender || null) as PatientInput["gender"],
      age,
      dob: draftPatient.dob || null, address: draftPatient.address, email: draftPatient.email, bloodGroup: draftPatient.bloodGroup,
      allergies: draftPatient.allergies.split(",").map((item) => item.trim()).filter(Boolean),
      medicalHistory: draftPatient.medicalHistory, currentMedicines: draftPatient.currentMedicines,
      skinType: draftPatient.skinType, referralSource: draftPatient.referralSource, notes: draftPatient.notes,
    };
    const vitalValues = Object.fromEntries(Object.entries(draftRx.vitals).filter(([, value]) => value.trim()).map(([key, value]) => [key, value.trim()]));
    const prescriptionPayload: PrescriptionInput = {
      patientId, appointmentId: text(prescription.appointmentId) || null,
      complaints: draftRx.complaints, findings: draftRx.findings, diagnosis: draftRx.diagnosis,
      vitals: vitalValues, procedures: draftRx.procedures, investigations: draftRx.investigations,
      advice: draftRx.advice, followUpDate: draftRx.followUpDate || null, serviceIds,
      handwriting: Array.isArray(prescription.handwriting) ? prescription.handwriting as PrescriptionInput["handwriting"] : [],
      items: medicineRows.map((item) => ({
        medicineId: item.medicineId, medicineName: item.medicineName, dose: item.dose, frequency: item.frequency,
        timing: item.timing, duration: item.duration, quantity: Number(item.quantity) || 1, instructions: item.instructions,
      })),
    };
    let savedPrescription: ApiRow;
    try {
      savedPrescription = record(await updatePrescription.mutateAsync({ id: prescriptionId, data: prescriptionPayload }));
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Prescription details could not be saved. Please retry." });
      return;
    }
    const savedPrescriptionId = text(savedPrescription._id) || prescriptionId;
    try {
      const savedPatient = record(await updatePatient.mutateAsync({ id: patientId, data: patientPayload }));
      queryClient.setQueryData(getGetPatientQueryKey(patientId), savedPatient);
      setDraftPatient(patientDraft(savedPatient));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetPatientQueryKey(patientId) }),
        queryClient.invalidateQueries({ queryKey: getListPatientsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetPrescriptionQueryKey(prescriptionId) }),
        queryClient.invalidateQueries({ queryKey: getGetPrescriptionQueryKey(savedPrescriptionId) }),
        queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey({}) }),
      ]);
      onPartialSave("");
      onSaved(savedPrescription);
      setDirty(false);
      setNotice({ type: "success", text: "Patient and prescription details saved." });
    } catch (error) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetPatientQueryKey(patientId) }),
        queryClient.invalidateQueries({ queryKey: getGetPrescriptionQueryKey(prescriptionId) }),
        queryClient.invalidateQueries({ queryKey: getGetPrescriptionQueryKey(savedPrescriptionId) }),
        queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey({}) }),
      ]);
      const message = `Prescription saved, but patient details were not saved: ${error instanceof Error ? error.message : "Please retry."}`;
      onPartialSave(message);
      onSaved(savedPrescription);
      setNotice({ type: "error", text: message });
    }
  }

  if (patientQuery.isLoading) return <Panel title="Reception edits" detail="Loading the full patient record before editing." className="rounded-xl border border-[#dce5dc] p-5"><p className="text-sm text-muted-foreground">Loading patient details…</p></Panel>;
  if (patientQuery.isError || !patientQuery.data) return <Panel title="Reception edits" detail="The full patient record is required before editing." className="rounded-xl border border-[#dce5dc] p-5">
    <ErrorNotice error={patientQuery.error} fallback="Patient details could not be loaded." />
    <Button type="button" className="mt-3" onClick={() => void patientQuery.refetch()}>Retry patient details</Button>
  </Panel>;

  return <Panel title={billed ? "Prescription details" : "Reception edits"} detail={billed ? "Saved patient and prescription details are shown below in read-only form." : "Update the patient record and structured plan while keeping the doctor’s handwriting intact."} className="rounded-xl border border-[#dce5dc] p-5 shadow-[0_4px_18px_rgba(37,62,50,.035)] md:p-6">
    {notice && <div className="mb-4"><Notice type={notice.type}>{notice.text}</Notice></div>}
    {billed && <div className="mb-4"><Notice type="warning">This prescription has been billed and cannot be edited.</Notice></div>}
    <fieldset disabled={billed} aria-label={billed ? "Read-only prescription details" : "Editable prescription details"} className="space-y-5 disabled:opacity-90">
    <section className="border-b border-[#e9eee8] pb-5" data-testid="section-review-patient-editor">
      <h3 className="mb-3 text-sm font-semibold text-[#30483d]">Patient details</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <InputField label="Full name" id="patient-name" value={draftPatient.name} onChange={(v) => patientField("name", v)} />
        <InputField label="Phone" id="patient-phone" value={draftPatient.phone} onChange={(v) => patientField("phone", v)} />
        <Field label="Gender"><Select data-testid="select-review-patient-gender" value={draftPatient.gender} onChange={(v) => patientField("gender", v)}><option value="">Not specified</option><option>Female</option><option>Male</option><option>Other</option></Select></Field>
        <InputField label="Age" id="patient-age" type="number" value={draftPatient.age} onChange={(v) => patientField("age", v)} />
        <InputField label="Date of birth" id="patient-dob" type="date" value={draftPatient.dob} onChange={(v) => patientField("dob", v)} />
        <InputField label="Email" id="patient-email" type="email" value={draftPatient.email} onChange={(v) => patientField("email", v)} />
        <InputField label="Blood group" id="patient-blood-group" value={draftPatient.bloodGroup} onChange={(v) => patientField("bloodGroup", v)} />
        <InputField label="Skin type" id="patient-skin-type" value={draftPatient.skinType} onChange={(v) => patientField("skinType", v)} />
        <InputField label="Referral source" id="patient-referral-source" value={draftPatient.referralSource} onChange={(v) => patientField("referralSource", v)} />
        <Field label="Address" className="sm:col-span-2 lg:col-span-3"><textarea data-testid="input-review-patient-address" className="input-control min-h-16 resize-y py-2 text-sm" value={draftPatient.address} onChange={(event) => patientField("address", event.target.value)} /></Field>
        <Field label="Allergies (comma separated)"><textarea data-testid="input-review-patient-allergies" className="input-control min-h-16 resize-y py-2 text-sm" value={draftPatient.allergies} onChange={(event) => patientField("allergies", event.target.value)} /></Field>
        <Field label="Medical history"><textarea data-testid="input-review-patient-medical-history" className="input-control min-h-16 resize-y py-2 text-sm" value={draftPatient.medicalHistory} onChange={(event) => patientField("medicalHistory", event.target.value)} /></Field>
        <Field label="Current medicines"><textarea data-testid="input-review-patient-current-medicines" className="input-control min-h-16 resize-y py-2 text-sm" value={draftPatient.currentMedicines} onChange={(event) => patientField("currentMedicines", event.target.value)} /></Field>
        <Field label="Patient notes" className="sm:col-span-2 lg:col-span-3"><textarea data-testid="input-review-patient-notes" className="input-control min-h-16 resize-y py-2 text-sm" value={draftPatient.notes} onChange={(event) => patientField("notes", event.target.value)} /></Field>
      </div>
    </section>

    <section className="border-b border-[#e9eee8] py-5" data-testid="section-review-clinical-editor">
      <h3 className="mb-3 text-sm font-semibold text-[#30483d]">Structured prescription</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {clinicalFields.map(({ key, label }) => <Field key={key} label={label}><textarea data-testid={`input-review-${key}`} className="input-control min-h-[82px] resize-y py-2 text-sm" value={draftRx[key]} onChange={(event) => rxField(key, event.target.value)} /></Field>)}
        <Field label="Follow-up date"><input data-testid="input-review-follow-up" className="input-control !min-h-10 !text-sm" type="date" value={draftRx.followUpDate} onChange={(event) => rxField("followUpDate", event.target.value)} /></Field>
      </div>
      <div className="mt-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[.1em] text-[#708077]">Vitals</p>
        <div className="grid gap-3 sm:grid-cols-3">{[...new Set([...vitalsNames, ...Object.keys(draftRx.vitals)])].map((key) => <InputField key={key} label={vitalsLabels[key] || key.replace(/([A-Z])/g, " $1")} id={`vital-${key}`} value={draftRx.vitals[key] || ""} onChange={(v) => vitalField(key, v)} />)}</div>
      </div>
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between"><div><p className="text-sm font-semibold text-[#30483d]">Visit services</p><p className="text-xs text-muted-foreground">{billed ? "Services saved on this prescription." : "Choose services and fees from Clinic Settings. Prices include configured GST."}</p></div><span className="text-xs font-semibold text-primary">{serviceIds.length} selected</span></div>
        {servicesError ? <div className="rounded-lg bg-[#fff8f6] p-3"><p className="text-xs text-destructive">Clinic services could not be loaded.</p><Button type="button" className="mt-2" onClick={onRetryServices}>Retry services</Button></div>
          : servicesLoading ? <div className="skeleton h-11 rounded-lg" aria-label="Loading clinic services" />
          : <ClinicServiceSelector
            services={services}
            selectedIds={serviceIds}
            testId="review-service"
            disabled={billed || updatePrescription.isPending || updatePatient.isPending}
            onToggle={(id, selected) => {
              setServiceIds((current) => selected ? (current.includes(id) ? current : [...current, id]) : current.filter((serviceId) => serviceId !== id));
              changed();
            }}
          />}
        {inactiveSelectedIds.length > 0 && <p className="mt-2 text-xs text-amber-800">Remove unavailable services before saving or invoicing.</p>}
      </div>
    </section>

    <section className="py-5" data-testid="section-review-medicine-editor">
       <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold text-[#30483d]">Prescribed medicines</h3><p className="text-xs text-muted-foreground">{billed ? "Saved medicine directions and quantities." : "Choose a catalog item for each row and confirm complete directions."}</p></div><Button type="button" data-testid="button-add-review-medicine" disabled={medicineQuery.isLoading || medicineQuery.isError} onClick={() => { setMedicineRows((current) => [...current, blankMedicine()]); changed(); }}><Plus size={15} />Add medicine</Button></div>
       {medicineQuery.isError && <div className="mb-3"><ErrorNotice error={medicineQuery.error} fallback="Medicine catalog could not be loaded." /><Button type="button" className="mt-2" onClick={() => void medicineQuery.refetch()}>Retry medicine catalog</Button></div>}
       {stockQuery.isError && <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-amber-800"><span>Available stock could not be loaded.</span><Button type="button" className="!min-h-8 !px-2 text-xs" onClick={() => void stockQuery.refetch()}>Retry stock</Button></div>}
      {medicineQuery.isLoading && <div className="mb-3 skeleton h-12 rounded-lg" aria-label="Loading medicine catalog" />}
      {medicineRows.length === 0 && <p className="rounded-lg border border-dashed border-[#dfe7df] bg-[#fafbf8] px-4 py-5 text-center text-xs text-muted-foreground" data-testid="empty-review-medicines">No medicine rows. Add a row if a medicine is prescribed.</p>}
      <div className="space-y-3">{medicineRows.map((item, index) => <article key={`${index}-${item.medicineId}`} className="rounded-lg border border-[#e3e9e2] bg-[#fbfcfa] p-3" data-testid={`card-review-medicine-${index}`}>
        <div className="mb-3 flex items-center gap-2"><div className="min-w-0 flex-1"><Field label={`Medicine ${index + 1}`}><Select data-testid={`select-review-medicine-${index}`} value={item.medicineId} onChange={(value) => medicineField(index, "medicineId", value)}><option value="">Select catalog medicine</option>{item.medicineId && !catalog.some((entry) => (text(entry._id) || text(entry.id)) === item.medicineId) && <option value={item.medicineId}>{item.medicineName || "Previously selected medicine — unavailable"}</option>}{catalog.map((medicine) => {
          const id = text(medicine._id) || text(medicine.id);
          const availability = stockQuery.isLoading ? "checking stock" : stockQuery.isError ? "stock unavailable" : `stock: ${availableStock(stockByMedicine.get(id))}`;
          return <option key={id} value={id}>{text(medicine.name, "Unnamed medicine")} · {availability}</option>;
        })}</Select></Field></div><Button type="button" variant="danger" className="!min-h-10 !px-3" data-testid={`button-remove-review-medicine-${index}`} aria-label={`Remove medicine row ${index + 1}`} onClick={() => { setMedicineRows((current) => current.filter((_, rowIndex) => rowIndex !== index)); changed(); }}><Trash2 size={15} /></Button></div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(["dose", "frequency", "timing", "duration", "quantity"] as const).map((key) => <InputField key={key} label={key === "quantity" ? "Quantity" : key[0].toUpperCase() + key.slice(1)} id={`medicine-${index}-${key}`} type={key === "quantity" ? "number" : "text"} value={item[key]} onChange={(value) => medicineField(index, key, value)} />)}
          <Field label="Instructions"><input data-testid={`input-review-medicine-${index}-instructions`} className="input-control !min-h-10 !text-sm" value={item.instructions} onChange={(event) => medicineField(index, "instructions", event.target.value)} /></Field>
        </div>
      </article>)}</div>
    </section>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e9eee8] pt-4">
      <p className="text-xs text-muted-foreground">The original stylus-written page remains preserved as a separate preview.</p>
      <Button type="button" variant="primary" data-testid="button-save-reception-edits" disabled={billed || !dirty || updatePrescription.isPending || updatePatient.isPending} onClick={() => void save()}>
        {updatePrescription.isPending || updatePatient.isPending ? <><span className="mini-loader" />Saving record</> : <><Save size={15} />Save patient & prescription</>}
      </Button>
    </div>
    </fieldset>
  </Panel>;
}

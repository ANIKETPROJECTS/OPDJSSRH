import { useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import {
  useArchivePatient,
  useCreateAppointment,
  useCreatePatient,
  useCreatePrescription,
  useCreateTemplate,
  useGetAppointmentSlots,
  useGetClinicSettings,
  useGetPatient,
  useGetPatientHistory,
  useListAppointments,
  useListFollowups,
  useListMedicines,
  useListPatients,
  useListPrescriptions,
  useListTemplates,
  useUpdateAppointment,
  useUpdateAppointmentStatus,
  useUpdatePatient,
  useUpdatePrescription,
} from "@workspace/api-client-react";
import type {
  AppointmentInput,
  AppointmentStatusInput,
  PatientInput,
  PrescriptionInput,
  TemplateInput,
} from "@workspace/api-client-react";
import { CalendarDays, ClipboardPlus, History, Plus, Printer, Search, ShieldAlert, UserPlus } from "lucide-react";
import {
  Button,
  type ApiRow,
  DemoTag,
  EmptyState,
  ErrorNotice,
  Field,
  LoadingBlock,
  Notice,
  PageTitle,
  Panel,
  Select,
  StatusPill,
  displayDate,
  errorMessage,
  money,
  number,
  record,
  rows,
  text,
  todayString,
} from "../components/clinic-ui";

const blankPatient = (): PatientInput => ({
  name: "",
  phone: "",
  gender: "Female",
  age: null,
  dob: "",
  address: "",
  email: "",
  bloodGroup: "",
  allergies: [],
  medicalHistory: "",
  currentMedicines: "",
  skinType: "",
  referralSource: "",
  notes: "",
});

const blankAppointment = (): AppointmentInput => ({
  patientId: "",
  date: todayString(),
  slot: null,
  type: "New consultation",
  note: "",
  isWalkIn: true,
});

function pageFrame(children: ReactNode) {
  return <div className="mx-auto max-w-[1220px] px-5 pb-12 pt-8 md:px-9 md:pt-10">{children}</div>;
}

function patientDraftFrom(patient: Record<string, unknown>): PatientInput {
  return {
    name: text(patient.name),
    phone: text(patient.phone),
    gender: (text(patient.gender, "Female") as PatientInput["gender"]),
    age: typeof patient.age === "number" ? patient.age : null,
    dob: text(patient.dob),
    address: text(patient.address),
    email: text(patient.email),
    bloodGroup: text(patient.bloodGroup),
    allergies: Array.isArray(patient.allergies) ? patient.allergies.map(String) : [],
    medicalHistory: text(patient.medicalHistory),
    currentMedicines: text(patient.currentMedicines),
    skinType: text(patient.skinType),
    referralSource: text(patient.referralSource),
    notes: text(patient.notes),
  };
}

function PatientTabs({ active }: { active: "directory" | "register" }) {
  const base = "rounded-full px-4 py-2 text-xs font-semibold transition-colors";
  return (
    <div className="mb-6 inline-flex gap-1 rounded-full border border-border bg-white p-1">
      <Link href="/patients" className={`${base} ${active === "directory" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}>Patient directory</Link>
      <Link href="/patients/new" className={`${base} ${active === "register" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}>Register new patient</Link>
    </div>
  );
}

export function PatientsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const patientsQuery = useListPatients({ q: search, includeArchived });
  const archivePatient = useArchivePatient();
  const patientRows = rows(patientsQuery.data);

  function archive(id: string) {
    if (!window.confirm("Archive this patient? Their history stays in the system and can be reviewed later.")) return;
    archivePatient.mutate({ id }, { onSuccess: () => void queryClient.invalidateQueries() });
  }

  return pageFrame(
    <>
      <PageTitle eyebrow="Phase 2 · Patient records" title="Patient directory" detail="Search every patient, open a record or visit history, and archive patients who are no longer active." action={<Link href="/patients/new" className="button-primary"><UserPlus size={15} />Register new patient</Link>} />
      <PatientTabs active="directory" />
      <Panel title="All patients" detail="Search by patient ID, name or phone number.">
        <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <div className="relative"><Search size={16} className="field-icon" /><input className="input-control pl-10" placeholder="Search patient records" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)} />Include archived</label>
        </div>
        {patientsQuery.isLoading ? <LoadingBlock /> : patientsQuery.isError ? <ErrorNotice error={patientsQuery.error} fallback="Patients could not be loaded." /> : patientRows.length === 0 ? <EmptyState title="No matching patients" detail="Register a new patient or adjust the search." /> : (
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Patient</th><th>Phone</th><th>Age</th><th>Gender</th><th></th></tr></thead><tbody>
            {patientRows.map((patient) => <tr key={text(patient._id)}>
              <td><Link href={`/patients/${text(patient._id)}`} className="text-left font-semibold text-foreground hover:text-primary">{text(patient.patientId)} · {text(patient.name)} <DemoTag value={patient.isDemo} /></Link>{patient.archived === true && <div className="mt-1"><StatusPill value="Archived" /></div>}</td>
              <td>{text(patient.phone)}</td><td>{patient.age == null ? "—" : text(String(patient.age))}</td><td>{text(patient.gender)}</td>
              <td><div className="flex justify-end gap-1"><Link href={`/patients/${text(patient._id)}`} className="button-secondary">History</Link><Link href={`/patients/${text(patient._id)}/edit`} className="button-secondary">Edit</Link>{patient.archived !== true && <Button type="button" onClick={() => archive(text(patient._id))}>Archive</Button>}</div></td>
            </tr>)}
          </tbody></table></div>
        )}
      </Panel>
    </>,
  );
}

export function PatientFormPage({ id }: { id?: string }) {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [draft, setDraft] = useState<PatientInput>(blankPatient());
  const [loadedId, setLoadedId] = useState("");
  const [formError, setFormError] = useState("");
  const patientQuery = useGetPatient(id ?? "", { query: { enabled: Boolean(id) } });
  const createPatient = useCreatePatient();
  const updatePatient = useUpdatePatient();

  if (id && patientQuery.data && loadedId !== id) {
    setLoadedId(id);
    setDraft(patientDraftFrom(record(patientQuery.data)));
  }

  function setField<K extends keyof PatientInput>(key: K, value: PatientInput[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  function savePatient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    if (!draft.name.trim() || !draft.phone.trim()) return setFormError("Enter the patient name and phone number.");
    if ((draft.age === null || draft.age === undefined) && !draft.dob) return setFormError("Enter an age or date of birth.");
    const mutation = id ? updatePatient : createPatient;
    const patientData: PatientInput = { ...draft, dob: draft.dob || null };
    const variables = id ? { id, data: patientData } : { data: patientData };
    mutation.mutate(variables as never, {
      onSuccess: (result) => {
        const response = record(result);
        const savedPatient = record(response.patient ?? result);
        void queryClient.invalidateQueries({ queryKey: ["listPatients"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/patients"] });
        setLocation(`/patients/${text(savedPatient._id) || id || ""}`);
      },
      onError: (error) => setFormError(errorMessage(error, "Patient details could not be saved.")),
    });
  }

  return pageFrame(
    <>
      <PageTitle eyebrow="Phase 2 · Patient records" title={id ? "Edit patient" : "Register a patient"} detail="Patient IDs are assigned by the system. Shared phone numbers are allowed." />
      {!id && <PatientTabs active="register" />}
      {id && patientQuery.isLoading ? <LoadingBlock /> : (
        <div className="max-w-[820px]">
          <Panel title={id ? "Edit patient details" : "New patient details"} detail="Fill in the patient's details, then save.">
            <form onSubmit={savePatient} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Full name"><input className="input-control" value={draft.name} onChange={(event) => setField("name", event.target.value)} required /></Field>
                <Field label="Phone number"><input className="input-control" type="tel" value={draft.phone} onChange={(event) => setField("phone", event.target.value)} required /></Field>
                <Field label="Gender"><Select value={draft.gender} onChange={(value) => setField("gender", value as PatientInput["gender"])}><option>Female</option><option>Male</option><option>Other</option></Select></Field>
                <Field label="Age"><input className="input-control" type="number" min="0" max="125" value={draft.age ?? ""} onChange={(event) => setField("age", event.target.value === "" ? null : Number(event.target.value))} /></Field>
                <Field label="Date of birth (optional)"><input className="input-control" type="date" value={draft.dob ?? ""} onChange={(event) => setField("dob", event.target.value)} /></Field>
                <Field label="Blood group"><input className="input-control" value={draft.bloodGroup} onChange={(event) => setField("bloodGroup", event.target.value)} placeholder="Optional" /></Field>
                <Field label="Email"><input className="input-control" type="email" value={draft.email} onChange={(event) => setField("email", event.target.value)} /></Field>
                <Field label="Skin type"><input className="input-control" value={draft.skinType} onChange={(event) => setField("skinType", event.target.value)} /></Field>
              </div>
              <Field label="Allergies — separate with commas"><input className="input-control" value={(draft.allergies ?? []).join(", ")} onChange={(event) => setField("allergies", event.target.value.split(",").map((item) => item.trim()).filter(Boolean))} placeholder="For example: fragrance, penicillin" /></Field>
              <Field label="Address"><textarea className="input-control min-h-[68px] resize-y py-3" value={draft.address} onChange={(event) => setField("address", event.target.value)} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Medical history"><textarea className="input-control min-h-[68px] resize-y py-3" value={draft.medicalHistory} onChange={(event) => setField("medicalHistory", event.target.value)} /></Field>
                <Field label="Current medicines"><textarea className="input-control min-h-[68px] resize-y py-3" value={draft.currentMedicines} onChange={(event) => setField("currentMedicines", event.target.value)} /></Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Referral source"><input className="input-control" value={draft.referralSource} onChange={(event) => setField("referralSource", event.target.value)} /></Field>
                <Field label="Notes"><input className="input-control" value={draft.notes} onChange={(event) => setField("notes", event.target.value)} /></Field>
              </div>
              {formError && <ErrorNotice error={formError} fallback="Review the patient details." />}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" disabled={createPatient.isPending || updatePatient.isPending}><UserPlus size={15} />{id ? "Save patient" : "Register patient"}</Button>
                <Link href={id ? `/patients/${id}` : "/patients"} className="button-secondary">Cancel</Link>
              </div>
            </form>
          </Panel>
        </div>
      )}
    </>,
  );
}

export function PatientRecordPage({ id }: { id: string }) {
  const patientQuery = useGetPatient(id);
  const historyQuery = useGetPatientHistory(id);
  const activePatient = record(patientQuery.data);

  return pageFrame(
    <>
      <PageTitle eyebrow="Phase 2 · Patient records" title="Patient record" detail="Clinical history is retained when a patient is archived." action={<div className="flex gap-2"><Link href="/patients" className="button-secondary">Back to directory</Link><Link href={`/patients/${id}/edit`} className="button-primary">Edit patient</Link></div>} />
      <Panel title={text(activePatient.name, "Patient")} detail="Details and visit history.">
        {patientQuery.isLoading ? <LoadingBlock /> : patientQuery.isError ? <ErrorNotice error={patientQuery.error} fallback="The patient could not be opened." /> : (
          <>
            {Array.isArray(activePatient.allergies) && activePatient.allergies.length > 0 && <div className="allergy-banner mb-4"><ShieldAlert size={19} /><div><strong>Allergy warning</strong><p>{(activePatient.allergies as string[]).join(", ")}</p></div></div>}
            <div className="grid gap-4 sm:grid-cols-2">
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Patient</p><p className="mt-1 text-sm font-semibold">{text(activePatient.patientId)} · {text(activePatient.name)} <DemoTag value={activePatient.isDemo} /></p><p className="mt-1 text-xs text-muted-foreground">{text(activePatient.phone)} · {activePatient.age == null ? "Age not recorded" : `${text(String(activePatient.age))} years`}</p></div>
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Medical history</p><p className="mt-1 whitespace-pre-wrap text-xs leading-5">{text(activePatient.medicalHistory) || "No history recorded."}</p></div>
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Current medicines</p><p className="mt-1 whitespace-pre-wrap text-xs leading-5">{text(activePatient.currentMedicines) || "No medicines recorded."}</p></div>
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Notes</p><p className="mt-1 whitespace-pre-wrap text-xs leading-5">{text(activePatient.notes) || "No notes."}</p></div>
            </div>
            <div className="mt-5 border-t border-border pt-4">
              <div className="mb-3 flex items-center gap-2"><History size={15} className="text-primary" /><h3 className="text-xs font-bold">Visit history</h3></div>
              {historyQuery.isLoading ? <LoadingBlock /> : rows(historyQuery.data).length === 0 ? <p className="text-xs text-muted-foreground">No appointments, prescriptions or bills yet.</p> : <div className="space-y-2">{rows(historyQuery.data).map((event, index) => {
                const data = record(event.data);
                const kind = text(event.kind);
                const label = kind === "appointment" ? `${text(data.type)} · ${text(data.status)}` : kind === "prescription" ? `Prescription · ${text(data.diagnosis)}` : `Invoice · ${text(data.invoiceNo)}`;
                return <div key={`${kind}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#fafaf7] px-3 py-2"><span className="text-xs font-medium">{label} <DemoTag value={data.isDemo} /></span><span className="text-[11px] text-muted-foreground">{displayDate(event.date)}</span></div>;
              })}</div>}
            </div>
          </>
        )}
      </Panel>
    </>,
  );
}

function dateRange(date: string, days: number): { from: string; to: string } {
  const start = new Date(`${date}T12:00:00Z`);
  const dayOfWeek = start.getUTCDay();
  start.setUTCDate(start.getUTCDate() - (days === 7 ? dayOfWeek : 0));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + days - 1);
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

export function AppointmentsPage() {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(todayString());
  const [view, setView] = useState<"day" | "week">("day");
  const [form, setForm] = useState<AppointmentInput>(blankAppointment());
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [statusError, setStatusError] = useState("");
  const range = dateRange(date, view === "day" ? 1 : 7);
  const appointmentsQuery = useListAppointments(range);
  const patientsQuery = useListPatients({});
  const followupsQuery = useListFollowups();
  const slotsQuery = useGetAppointmentSlots({ date: form.date }, { query: { enabled: Boolean(form.date) } });
  const createAppointment = useCreateAppointment();
  const updateAppointment = useUpdateAppointment();
  const updateStatus = useUpdateAppointmentStatus();
  const activePatients = rows(patientsQuery.data).filter((patient) => patient.archived !== true);
  const slots = rows(slotsQuery.data);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaved("");
    if (!form.patientId) return setError("Choose a patient.");
    const variables = { ...form, slot: form.isWalkIn ? null : form.slot };
    const mutation = editingId ? updateAppointment : createAppointment;
    mutation.mutate((editingId ? { id: editingId, data: variables } : { data: variables }) as never, {
      onSuccess: () => {
        setSaved(editingId ? "Appointment rescheduled." : "Appointment saved.");
        setEditingId("");
        setForm(blankAppointment());
        void queryClient.invalidateQueries();
      },
      onError: (mutationError) => setError(errorMessage(mutationError, "Appointment could not be saved.")),
    });
  }
  function reschedule(appointment: ApiRow) {
    const patient = record(appointment.patientId);
    setEditingId(text(appointment._id));
    setForm({
      patientId: text(patient._id, text(appointment.patientId)),
      date: text(appointment.date, todayString()),
      slot: text(appointment.slot) || null,
      type: text(appointment.type, "New consultation") as AppointmentInput["type"],
      note: text(appointment.note),
      isWalkIn: appointment.isWalkIn === true,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function changeStatus(id: string, status: AppointmentStatusInput["status"]) {
    const reason = status === "Cancelled" ? window.prompt("Enter the cancellation reason:") : "";
    if (status === "Cancelled" && !reason?.trim()) return;
    updateStatus.mutate({ id, data: { status, reason: reason ?? "" } }, {
      onSuccess: () => { setStatusError(""); void queryClient.invalidateQueries(); },
      onError: (mutationError) => setStatusError(errorMessage(mutationError, "Appointment status could not be changed.")),
    });
  }

  return pageFrame(
    <>
      <PageTitle eyebrow="Phase 2 · Schedule" title="Appointments" detail="Manage clinic slots, walk-ins, follow-ups and appointment status." action={<div className="flex gap-2"><Button type="button" onClick={() => { setView("day"); setDate(todayString()); }}><CalendarDays size={15} />Today</Button><Button type="button" onClick={() => window.print()}><Printer size={15} />Print list</Button></div>} />
      <div className="grid items-start gap-5 xl:grid-cols-[.82fr_1.18fr]">
        <Panel title={editingId ? "Reschedule appointment" : "Book appointment"} detail="Clinic hours, weekly closures, holidays and existing bookings control availability.">
          <form onSubmit={save} className="space-y-4">
            <Field label="Patient"><Select value={form.patientId} onChange={(value) => setForm((current) => ({ ...current, patientId: value }))}><option value="">Choose a patient</option>{activePatients.map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {text(patient.name)}{patient.isDemo ? " · DEMO" : ""}</option>)}</Select></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Date"><input className="input-control" type="date" value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value, slot: null }))} /></Field>
              <Field label="Appointment type"><Select value={form.type} onChange={(value) => setForm((current) => ({ ...current, type: value as AppointmentInput["type"] }))}><option>New consultation</option><option>Follow-up</option><option>Procedure</option><option>Laser session</option></Select></Field>
            </div>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.isWalkIn} onChange={(event) => setForm((current) => ({ ...current, isWalkIn: event.target.checked, slot: null }))} />Walk-in / no reserved slot</label>
            {!form.isWalkIn && <Field label="Available time slot"><Select value={form.slot ?? ""} onChange={(value) => setForm((current) => ({ ...current, slot: value || null }))}><option value="">Choose an available time</option>{slots.map((slot) => <option key={text(slot.slot)} value={text(slot.slot)} disabled={slot.available !== true}>{text(slot.slot)}{slot.available !== true ? " · booked" : ""}</option>)}</Select></Field>}
            <Field label="Appointment note"><textarea className="input-control min-h-[70px] resize-y py-3" value={form.note} onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))} /></Field>
            {error && <ErrorNotice error={error} fallback="Appointment could not be saved." />}{saved && <Notice type="success">{saved}</Notice>}
            <div className="flex gap-2"><Button type="submit" variant="primary" disabled={createAppointment.isPending || updateAppointment.isPending}><Plus size={15} />{editingId ? "Save changes" : "Save appointment"}</Button>{editingId && <Button type="button" onClick={() => { setEditingId(""); setForm(blankAppointment()); }}>Cancel</Button>}</div>
          </form>
        </Panel>
        <div className="space-y-5">
          <Panel title="Schedule" detail={`Showing ${displayDate(range.from)}${range.to !== range.from ? ` – ${displayDate(range.to)}` : ""}`} action={<div className="flex gap-1"><Button type="button" onClick={() => setView("day")}>Day</Button><Button type="button" onClick={() => setView("week")}>Week</Button></div>}>
            <div className="mb-4 flex flex-wrap items-end gap-3"><Field label="Go to date"><input type="date" className="input-control" value={date} onChange={(event) => setDate(event.target.value)} /></Field><p className="pb-2 text-[11px] text-muted-foreground">India time · {range.from === range.to ? "daily list" : "weekly list"}</p></div>
            {statusError && <div className="mb-3"><ErrorNotice error={statusError} fallback="Status could not be changed." /></div>}
            {appointmentsQuery.isLoading ? <LoadingBlock /> : appointmentsQuery.isError ? <ErrorNotice error={appointmentsQuery.error} fallback="Appointments could not be loaded." /> : rows(appointmentsQuery.data).length === 0 ? <EmptyState title="No appointments in this range" detail="Use the form to book a visit or add a walk-in." /> : (
              <div className="table-scroll"><table className="data-table"><thead><tr><th>Date / time</th><th>Patient</th><th>Visit</th><th>Status</th><th>Actions</th></tr></thead><tbody>
                {rows(appointmentsQuery.data).map((appointment) => {
                  const patient = record(appointment.patientId);
                  return <tr key={text(appointment._id)}>
                    <td>{displayDate(appointment.date)}<div className="mt-1 text-[11px] text-muted-foreground">{text(appointment.slot) || text(appointment.token, "Walk-in")}</div></td>
                    <td><span className="font-semibold">{text(patient.name, "Unknown patient")}</span><div className="mt-1 text-[10px] text-muted-foreground">{text(patient.patientId)} <DemoTag value={patient.isDemo} /></div>{Array.isArray(patient.allergies) && patient.allergies.length > 0 && <div className="mt-1 text-[10px] font-semibold text-destructive">Allergies: {(patient.allergies as string[]).join(", ")}</div>}</td>
                    <td>{text(appointment.type)}{Boolean(appointment.note) && <div className="mt-1 max-w-[170px] truncate text-[10px] text-muted-foreground">{text(appointment.note)}</div>}</td>
                    <td><StatusPill value={text(appointment.status)} /></td>
                    <td><div className="flex flex-wrap gap-1"><Link className="button-secondary !min-h-[32px] !px-2 !text-[10px]" href={`/prescriptions?patientId=${encodeURIComponent(text(patient._id, text(appointment.patientId)))}&appointmentId=${encodeURIComponent(text(appointment._id))}`}>Prescription</Link><Button type="button" onClick={() => reschedule(appointment)} disabled={["Completed", "Cancelled"].includes(text(appointment.status))}>Reschedule</Button><Select aria-label="Update appointment status" className="!min-h-[32px] !w-auto !py-0 !text-[10px]" value={text(appointment.status)} onChange={(value) => changeStatus(text(appointment._id), value as AppointmentStatusInput["status"])}><option>Booked</option><option>Waiting</option><option>In consultation</option><option>Completed</option><option>Cancelled</option><option>No-show</option></Select></div></td>
                  </tr>;
                })}
              </tbody></table></div>
            )}
          </Panel>
          <Panel title="Follow-ups due" detail="Prescriptions with a follow-up date in the next 30 days.">
            {followupsQuery.isLoading ? <LoadingBlock /> : rows(followupsQuery.data).length === 0 ? <p className="text-xs text-muted-foreground">No follow-ups due in the next 30 days.</p> : <div className="flex flex-wrap gap-2">{rows(followupsQuery.data).map((followup) => {
              const patient = record(followup.patientId);
              return <div key={text(followup._id)} className="rounded-lg border border-border bg-white px-3 py-2 text-xs"><strong>{text(patient.name)}</strong><DemoTag value={followup.isDemo || patient.isDemo} /><div className="mt-1 text-[10px] text-muted-foreground">{displayDate(followup.followUpDate)} · {text(patient.phone)}</div><Button type="button" className="mt-2 !min-h-[30px] !px-2" onClick={() => { setForm((current) => ({ ...current, patientId: text(patient._id), type: "Follow-up" })); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Book follow-up</Button></div>;
            })}</div>}
          </Panel>
        </div>
      </div>
      <div className="print-only">
        <h1 className="mb-4 text-2xl font-bold">Appointments · {displayDate(range.from)}{range.to !== range.from ? ` – ${displayDate(range.to)}` : ""}</h1>
        <table className="w-full border-collapse text-sm"><thead><tr className="border-b text-left"><th className="py-2">Date / time</th><th>Patient</th><th>Phone</th><th>Type</th><th>Status</th></tr></thead><tbody>{rows(appointmentsQuery.data).map((appointment) => { const patient = record(appointment.patientId); return <tr key={text(appointment._id)} className="border-b"><td className="py-2">{displayDate(appointment.date)} · {text(appointment.slot, text(appointment.token, "Walk-in"))}</td><td>{text(patient.name)}</td><td>{text(patient.phone)}</td><td>{text(appointment.type)}</td><td>{text(appointment.status)}</td></tr>; })}</tbody></table>
      </div>
    </>,
  );
}

type RxItemDraft = { medicineId: string | null; medicineName: string; dose: string; frequency: string; timing: string; duration: string; quantity: number; instructions: string };
const emptyRxItem = (): RxItemDraft => ({ medicineId: null, medicineName: "", dose: "", frequency: "1-0-0", timing: "", duration: "7 days", quantity: 7, instructions: "" });

export function PrescriptionsPage() {
  const queryClient = useQueryClient();
  const [patientId, setPatientId] = useState(() => new URLSearchParams(window.location.search).get("patientId") ?? "");
  const [appointmentId, setAppointmentId] = useState(() => new URLSearchParams(window.location.search).get("appointmentId") ?? "");
  const [editingId, setEditingId] = useState("");
  const [selectedPrescription, setSelectedPrescription] = useState<ApiRow | null>(null);
  const [items, setItems] = useState<RxItemDraft[]>([emptyRxItem()]);
  const [complaints, setComplaints] = useState("");
  const [findings, setFindings] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [advice, setAdvice] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [templateError, setTemplateError] = useState("");
  const patientsQuery = useListPatients({});
  const prescriptionsQuery = useListPrescriptions(patientId ? { patientId } : {});
  const templatesQuery = useListTemplates();
  const medicinesQuery = useListMedicines({});
  const settingsQuery = useGetClinicSettings();
  const createPrescription = useCreatePrescription();
  const updatePrescription = useUpdatePrescription();
  const createTemplate = useCreateTemplate();
  const prescriptions = rows(prescriptionsQuery.data);
  const medicines = rows(medicinesQuery.data);
  const templates = rows(templatesQuery.data);

  function quantityFrom(frequency: string, duration: string): number {
    const weeks = duration.match(/(\d+)\s*weeks?/i);
    const months = duration.match(/(\d+)\s*months?/i);
    const days = weeks ? Number(weeks[1]) * 7 : months ? Number(months[1]) * 30 : Number(duration.match(/\d+/)?.[0] ?? 1);
    const schedule = frequency.match(/\d+\s*-\s*\d+\s*-\s*\d+/)?.[0];
    const doses = schedule ? schedule.split("-").reduce((sum, item) => sum + Number(item.trim()), 0)
      : /three|3 times/i.test(frequency) ? 3 : /twice|2 times/i.test(frequency) ? 2 : 1;
    return Math.max(1, Math.min(10000, days * doses));
  }
  function updateItem(index: number, key: keyof RxItemDraft, value: string | number | null) {
    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const next = { ...item, [key]: value } as RxItemDraft;
      if (key === "frequency" || key === "duration") next.quantity = quantityFrom(String(next.frequency), String(next.duration));
      return next;
    }));
  }
  function resetForm() {
    setEditingId("");
    setAppointmentId("");
    setComplaints("");
    setFindings("");
    setDiagnosis("");
    setAdvice("");
    setFollowUpDate("");
    setItems([emptyRxItem()]);
  }
  function applyPrescription(source: ApiRow, id = "") {
    setEditingId(id);
    setPatientId(text(record(source.patientId)._id, text(source.patientId)));
    setAppointmentId(text(source.appointmentId));
    setComplaints(text(source.complaints));
    setFindings(text(source.findings));
    setDiagnosis(text(source.diagnosis));
    setAdvice(text(source.advice));
    setFollowUpDate(text(source.followUpDate));
    const oldItems: ApiRow[] = Array.isArray(source.items) ? (source.items as unknown[]).map((value) => record(value)) : [];
    setItems(oldItems.length ? oldItems.map((item) => ({
      medicineId: text(item.medicineId) || null,
      medicineName: text(item.medicineName),
      dose: text(item.dose),
      frequency: text(item.frequency),
      timing: text(item.timing),
      duration: text(item.duration),
      quantity: number(item.quantity, 1),
      instructions: text(item.instructions),
    })) : [emptyRxItem()]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function useTemplate(id: string) {
    const template = templates.find((item) => text(item._id) === id);
    if (!template) return;
    setEditingId("");
    setDiagnosis(text(template.diagnosis));
    setAdvice(text(template.advice));
    const templateItems: ApiRow[] = Array.isArray(template.items) ? (template.items as unknown[]).map((value) => record(value)) : [];
    setItems(templateItems.length ? templateItems.map((item) => ({
      medicineId: text(item.medicineId) || null,
      medicineName: text(item.medicineName),
      dose: text(item.dose),
      frequency: text(item.frequency, "1-0-0"),
      timing: text(item.timing),
      duration: text(item.duration, "7 days"),
      quantity: number(item.quantity, 7),
      instructions: text(item.instructions),
    })) : [emptyRxItem()]);
    setSaved(`Loaded ${text(template.name)}.`);
  }
  function repeatLast() {
    const latest = prescriptions[0];
    if (!latest) return setError("No previous prescription is available for this patient.");
    applyPrescription(latest);
    setEditingId("");
    setSaved("Copied the latest prescription into a new draft.");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaved("");
    const cleanItems = items.filter((item) => item.medicineName.trim()).map((item) => ({ ...item, quantity: quantityFrom(item.frequency, item.duration) }));
    if (!patientId) return setError("Choose a patient.");
    if (items.some((item) => !item.medicineName.trim())) return setError("Choose a medicine or enter a free-text medicine name for every row.");
    if (!diagnosis.trim() && !complaints.trim() && cleanItems.length === 0) return setError("Add a diagnosis, complaint or medicine.");
    const data: PrescriptionInput = {
      patientId,
      appointmentId: appointmentId || null,
      complaints,
      findings,
      diagnosis,
      vitals: {},
      procedures: "",
      investigations: "",
      advice,
      followUpDate: followUpDate || null,
      items: cleanItems,
    };
    const mutation = editingId ? updatePrescription : createPrescription;
    mutation.mutate((editingId ? { id: editingId, data } : { data }) as never, {
      onSuccess: (result) => {
        const savedPrescription = record(result);
        setSelectedPrescription(savedPrescription);
        setSaved("Prescription saved. A later edit is retained as a new version.");
        resetForm();
        void queryClient.invalidateQueries();
      },
      onError: (mutationError) => setError(errorMessage(mutationError, "Prescription could not be saved.")),
    });
  }
  function saveAsTemplate() {
    setTemplateError("");
    if (!templateName.trim()) return setTemplateError("Enter a template name.");
    const data: TemplateInput = { name: templateName.trim(), diagnosis, advice, items: items.filter((item) => item.medicineName.trim()) };
    createTemplate.mutate({ data }, {
      onSuccess: () => { setTemplateName(""); void queryClient.invalidateQueries(); },
      onError: (mutationError) => setTemplateError(errorMessage(mutationError, "Template could not be saved.")),
    });
  }
  function printPrescription(value: ApiRow) {
    setSelectedPrescription(value);
    window.setTimeout(() => window.print(), 50);
  }

  return pageFrame(
    <>
      <PageTitle eyebrow="Phase 3 · Clinical notes" title="Prescriptions" detail="Write digital prescriptions, reuse templates, calculate quantities and print a clinic copy." action={<Button type="button" onClick={() => repeatLast()}><ClipboardPlus size={15} />Repeat last</Button>} />
      {saved && <div className="mb-4"><Notice type="success">{saved}</Notice></div>}
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_.9fr]">
        <Panel title={editingId ? "Edit prescription" : "New prescription"} detail="Prescription changes saved after today create a new version; the earlier version stays in the record.">
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Patient"><Select value={patientId} onChange={setPatientId}><option value="">Choose a patient</option>{rows(patientsQuery.data).filter((patient) => patient.archived !== true).map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {text(patient.name)}{patient.isDemo ? " · DEMO" : ""}</option>)}</Select></Field>
              <Field label="Prescription template"><Select value="" onChange={useTemplate}><option value="">Choose a template</option>{templates.map((template) => <option key={text(template._id)} value={text(template._id)}>{text(template.name)}</option>)}</Select></Field>
              <Field label="Appointment ID (optional)"><input className="input-control" value={appointmentId} onChange={(event) => setAppointmentId(event.target.value)} placeholder="Paste appointment ID to complete it" /></Field>
              <Field label="Follow-up date"><input className="input-control" type="date" value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Complaints"><textarea className="input-control min-h-[64px] resize-y py-3" value={complaints} onChange={(event) => setComplaints(event.target.value)} /></Field>
              <Field label="Findings"><textarea className="input-control min-h-[64px] resize-y py-3" value={findings} onChange={(event) => setFindings(event.target.value)} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Diagnosis"><input className="input-control" value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} /></Field>
              <Field label="Advice"><input className="input-control" value={advice} onChange={(event) => setAdvice(event.target.value)} /></Field>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between"><h3 className="text-xs font-bold">Medicines</h3><Button type="button" onClick={() => setItems((current) => [...current, emptyRxItem()])}><Plus size={14} />Add medicine</Button></div>
              {items.map((item, index) => <div key={index} className="rounded-xl border border-border bg-[#fbfaf7] p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Medicine or free text"><Select value={item.medicineId ?? ""} onChange={(value) => {
                    const medicine = medicines.find((entry) => text(entry._id) === value);
                    if (medicine) setItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, medicineId: value, medicineName: text(medicine.name) } : row));
                    else setItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, medicineId: null, medicineName: "" } : row));
                  }}><option value="">Free-text medicine…</option>{medicines.map((medicine) => <option key={text(medicine._id)} value={text(medicine._id)}>{text(medicine.name)}{medicine.isDemo ? " · DEMO" : ""}</option>)}</Select></Field>
                  <Field label="Medicine name"><input className="input-control" value={item.medicineName} onChange={(event) => updateItem(index, "medicineName", event.target.value)} /></Field>
                  <Field label="Dose"><input className="input-control" value={item.dose} onChange={(event) => updateItem(index, "dose", event.target.value)} placeholder="One tablet / thin layer" /></Field>
                  <Field label="Frequency"><Select value={item.frequency} onChange={(value) => updateItem(index, "frequency", value)}><option>1-0-0</option><option>1-0-1</option><option>1-1-1</option><option>Once daily</option><option>Twice daily</option><option>Three times daily</option></Select></Field>
                  <Field label="Timing"><input className="input-control" value={item.timing} onChange={(event) => updateItem(index, "timing", event.target.value)} placeholder="After food / evening" /></Field>
                  <Field label="Duration"><input className="input-control" value={item.duration} onChange={(event) => updateItem(index, "duration", event.target.value)} placeholder="7 days" /></Field>
                  <Field label="Calculated quantity"><input className="input-control" type="number" min="1" value={item.quantity} readOnly /></Field>
                  <Field label="Instructions"><input className="input-control" value={item.instructions} onChange={(event) => updateItem(index, "instructions", event.target.value)} /></Field>
                </div>
                {items.length > 1 && <button type="button" className="mt-2 text-[11px] font-semibold text-destructive" onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove medicine</button>}
              </div>)}
            </div>
            {error && <ErrorNotice error={error} fallback="Prescription could not be saved." />}
            <div className="flex flex-wrap gap-2"><Button variant="primary" type="submit" disabled={createPrescription.isPending || updatePrescription.isPending}><ClipboardPlus size={15} />{editingId ? "Save version" : "Save prescription"}</Button>{editingId && <Button type="button" onClick={resetForm}>Cancel edit</Button>}</div>
          </form>
          <div className="mt-5 border-t border-border pt-4">
            <details><summary className="cursor-pointer text-xs font-bold">Save current details as a reusable template</summary><div className="mt-3 flex flex-wrap gap-2"><input className="input-control max-w-sm" placeholder="Template name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} /><Button type="button" onClick={saveAsTemplate} disabled={createTemplate.isPending}>Save template</Button></div>{templateError && <p className="mt-2 text-xs text-destructive">{templateError}</p>}</details>
          </div>
        </Panel>
        <Panel title="Prescription history" detail="Open a record to review, edit or print it.">
          <div className="mb-4"><Field label="Filter by patient"><Select value={patientId} onChange={setPatientId}><option value="">All patients</option>{rows(patientsQuery.data).map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {text(patient.name)}</option>)}</Select></Field></div>
          {prescriptionsQuery.isLoading ? <LoadingBlock /> : rows(prescriptionsQuery.data).length === 0 ? <EmptyState title="No prescriptions yet" detail="Saved prescriptions appear here with their version history." /> : <div className="space-y-2">{prescriptions.map((prescription) => {
            const patient = record(prescription.patientId);
            return <div key={text(prescription._id)} className="rounded-xl border border-border bg-white p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs font-bold">{text(patient.name, "Patient")} · {text(prescription.diagnosis, "Prescription")} <DemoTag value={prescription.isDemo || patient.isDemo} /></p><p className="mt-1 text-[10px] text-muted-foreground">{displayDate(prescription.createdLocalDate)} · Version {number(prescription.version, 1)} · Follow-up {displayDate(prescription.followUpDate)}</p></div>
                <div className="flex gap-1"><Button type="button" onClick={() => applyPrescription(prescription, text(prescription._id))}>Edit</Button><Button type="button" onClick={() => printPrescription(prescription)}><Printer size={13} />Print</Button></div>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">{Array.isArray(prescription.items) ? `${prescription.items.length} medicine${prescription.items.length === 1 ? "" : "s"}` : "No medicines"}</p>
            </div>;
          })}</div>}
        </Panel>
      </div>
      {selectedPrescription && <div className={`print-only prescription-paper ${text(record(settingsQuery.data).printPreferences && record(record(settingsQuery.data).printPreferences).prescriptionPaper) === "A5" ? "paper-a5" : ""}`}>
        <header className="mb-8 flex justify-between border-b pb-4"><div><h1 className="text-2xl font-bold">{text(record(settingsQuery.data).clinic && record(record(settingsQuery.data).clinic).name, "SkinVeda Clinic")}</h1><p>{text(record(record(settingsQuery.data).clinic).address)}</p><p>{text(record(record(settingsQuery.data).clinic).phone)}</p></div><div className="text-right"><p className="font-semibold">{text(record(record(settingsQuery.data).doctor).name)}</p><p>{text(record(record(settingsQuery.data).doctor).qualification)}</p><p>{text(record(record(settingsQuery.data).doctor).registrationNumber)}</p></div></header>
        <h2 className="mb-2 text-xl font-bold">Prescription</h2>
        <p>Patient: {text(record(selectedPrescription.patientId).name, "Patient")} · Date: {displayDate(selectedPrescription.createdLocalDate)}</p>
        {Boolean(selectedPrescription.diagnosis) && <p className="mt-4">Diagnosis: {text(selectedPrescription.diagnosis)}</p>}
        <div className="my-5 space-y-3">{(Array.isArray(selectedPrescription.items) ? selectedPrescription.items as unknown[] : []).map((value: unknown, index: number) => { const item = record(value); return <div key={index} className="border-b pb-2"><strong>{index + 1}. {text(item.medicineName)}</strong><p>{text(item.dose)} · {text(item.frequency)} · {text(item.duration)} · Qty {number(item.quantity)}</p><p>{text(item.instructions)}</p></div>; })}</div>
        <p>{text(selectedPrescription.advice)}</p><p className="mt-3">Follow-up: {displayDate(selectedPrescription.followUpDate)}</p><footer className="mt-20 border-t pt-4 text-right">Doctor signature</footer>
      </div>}
    </>,
  );
}


import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import {
  useDeletePatient,
  getPrescription,
  useGetAdminSession,
  useCreateAppointment,
  useCreatePatient,
  useCreatePrescription,
  useCreateTemplate,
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
  HandwritingStroke,
  TemplateInput,
} from "@workspace/api-client-react";
import { CalendarDays, ClipboardPlus, History, Plus, Printer, Search, ShieldAlert, UserPlus } from "lucide-react";
import skinVedaLogo from "@assets/image_1796997899164.png";
import { ConfirmationDialog } from "../components/confirmation-dialog";
import { Pagination, paginate } from "../components/pagination";
import { PrescriptionBilling } from "../components/prescription-billing";
import { PrescriptionAreaTabs } from "../components/prescription-area-tabs";
import { PatientHistory } from "../components/patient-history";
import { PrintPortal } from "../components/print-portal";
import { HandwritingPreview } from "../components/prescription-handwriting";
import { ClinicServiceSelector } from "../components/clinic-service-selector";
import {
  Button,
  type ApiRow,
  DemoTag,
  demoSuffix,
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
  number,
  record,
  rows,
  text,
  todayString,
} from "../components/clinic-ui";

const blankPatient = (): PatientInput => ({
  name: "",
  phone: "",
  gender: null,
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
  return <div className="w-full px-6 pb-12 pt-6 md:px-10">{children}</div>;
}

function handwritingPagesFrom(prescription: ApiRow): HandwritingStroke[][] {
  if (Array.isArray(prescription.handwritingPages) && prescription.handwritingPages.length > 0) {
    return prescription.handwritingPages.map((page) => Array.isArray(page) ? page as HandwritingStroke[] : []);
  }
  return Array.isArray(prescription.handwriting) && prescription.handwriting.length > 0
    ? [prescription.handwriting as HandwritingStroke[]]
    : [];
}

function patientDraftFrom(patient: Record<string, unknown>): PatientInput {
  return {
    name: text(patient.name),
    phone: text(patient.phone),
    gender: (text(patient.gender) || null) as PatientInput["gender"],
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

export function PatientsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [gender, setGender] = useState("");
  const [minAge, setMinAge] = useState("");
  const [maxAge, setMaxAge] = useState("");
  const [registeredFrom, setRegisteredFrom] = useState("");
  const [registeredTo, setRegisteredTo] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const patientsQuery = useListPatients({
    q: search, gender: gender || undefined,
    minAge: minAge === "" ? undefined : Number(minAge),
    maxAge: maxAge === "" ? undefined : Number(maxAge),
    registeredFrom: registeredFrom || undefined, registeredTo: registeredTo || undefined,
  });
  const deletePatient = useDeletePatient();
  const patientRows = rows(patientsQuery.data);

  function removePatient(id: string, name: string) {
    setDeleteError("");
    setPendingDelete({ id, name });
  }

  function confirmDeletePatient() {
    if (!pendingDelete) return;
    deletePatient.mutate({ id: pendingDelete.id }, {
      onSuccess: () => {
        setPendingDelete(null);
        void queryClient.invalidateQueries();
      },
      onError: (error) => setDeleteError(errorMessage(error, "Patient could not be deleted.")),
    });
  }

  return pageFrame(
    <>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <div className="relative min-w-0 flex-1"><Search size={18} className="field-icon" /><input aria-label="Search patients" className="input-control" style={{ paddingLeft: "44px" }} placeholder="Search by patient ID, name or phone number" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      </div>
      <div className="mb-6 grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Gender"><Select value={gender} onChange={setGender}><option value="">All genders</option><option>Female</option><option>Male</option><option>Other</option></Select></Field>
        <Field label="Minimum age"><input className="input-control" type="number" min="0" max="125" value={minAge} onChange={(e) => setMinAge(e.target.value)} /></Field>
        <Field label="Maximum age"><input className="input-control" type="number" min="0" max="125" value={maxAge} onChange={(e) => setMaxAge(e.target.value)} /></Field>
        <Field label="Registered from"><input className="input-control" type="date" value={registeredFrom} onChange={(e) => setRegisteredFrom(e.target.value)} /></Field>
        <Field label="Registered to"><input className="input-control" type="date" value={registeredTo} onChange={(e) => setRegisteredTo(e.target.value)} /></Field>
        <button type="button" className="text-left text-sm font-medium text-primary" onClick={() => { setGender(""); setMinAge(""); setMaxAge(""); setRegisteredFrom(""); setRegisteredTo(""); }}>Clear filters</button>
      </div>
      {patientsQuery.isLoading ? <LoadingBlock /> : patientsQuery.isError ? <ErrorNotice error={patientsQuery.error} fallback="Patients could not be loaded." /> : patientRows.length === 0 ? <EmptyState title="No matching patients" detail="Register a new patient or adjust the search." /> : (
        <div className="table-scroll"><table className="data-table"><thead><tr><th>Patient ID</th><th>Name</th><th>Number</th><th>Age</th><th>Gender</th><th>Actions</th></tr></thead><tbody>
          {patientRows.map((patient) => <tr key={text(patient._id)}>
            <td>{text(patient.patientId)}</td><td><Link href={`/patients/${text(patient._id)}`} className="font-semibold hover:text-primary">{text(patient.name)}</Link> <DemoTag value={patient.isDemo} /></td>
            <td>{text(patient.phone)}</td><td>{patient.age == null ? "—" : text(String(patient.age))}</td><td>{text(patient.gender)}</td>
            <td><div className="flex items-center gap-2">{[["view", `/patients/${text(patient._id)}`, "View"], ["edit", `/patients/${text(patient._id)}/edit`, "Edit"]].map(([icon, href, label]) => <Link key={icon} href={href!} className="icon-button" aria-label={`${label} ${text(patient.name)}`} title={label}><img src={`${import.meta.env.BASE_URL}icons/patient-${icon}.png`} className="h-5 w-5 object-contain" alt="" /></Link>)}<button type="button" className="icon-button" aria-label={`Delete ${text(patient.name)}`} title="Delete" disabled={deletePatient.isPending} onClick={() => removePatient(text(patient._id), text(patient.name))}><img src={`${import.meta.env.BASE_URL}icons/patient-delete.png`} className="h-5 w-5 object-contain" alt="" /></button></div></td>
          </tr>)}
        </tbody></table></div>
      )}
      {pendingDelete && <ConfirmationDialog
        title={`Delete ${pendingDelete.name}?`}
        description="This permanently deletes the patient and linked appointments, prescriptions, invoices, and returns. The invoices will be removed from reports. Stock quantities will not change."
        confirmLabel={deletePatient.isPending ? "Deleting…" : "Delete patient"}
        cancelLabel="Keep patient"
        onCancel={() => { setPendingDelete(null); setDeleteError(""); }}
        onConfirm={confirmDeletePatient}
        testId="delete-patient"
        confirmDisabled={deletePatient.isPending}
      >
        {deleteError && <ErrorNotice error={deleteError} fallback="Patient could not be deleted." />}
      </ConfirmationDialog>}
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
      <PageTitle title={id ? "Edit patient" : "Register new patient"} action={<Link href={id ? `/patients/${id}` : "/patients"} className="button-secondary">Back to directory</Link>} />
      {id && patientQuery.isLoading ? <LoadingBlock /> : (
        <form onSubmit={savePatient} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Full name"><input className="input-control" value={draft.name} onChange={(event) => setField("name", event.target.value)} required /></Field>
            <Field label="Phone number"><input className="input-control" type="tel" value={draft.phone} onChange={(event) => setField("phone", event.target.value)} required /></Field>
            <Field label="Gender"><Select value={draft.gender ?? ""} onChange={(value) => setField("gender", (value || null) as PatientInput["gender"])}><option value="">Not recorded</option><option>Female</option><option>Male</option><option>Other</option></Select></Field>
            <Field label="Age"><input className="input-control" type="number" min="0" max="125" value={draft.age ?? ""} onChange={(event) => setField("age", event.target.value === "" ? null : Number(event.target.value))} /></Field>
            <Field label="Date of birth (optional)"><input className="input-control" type="date" value={draft.dob ?? ""} onChange={(event) => setField("dob", event.target.value)} /></Field>
            <Field label="Blood group"><input className="input-control" value={draft.bloodGroup} onChange={(event) => setField("bloodGroup", event.target.value)} placeholder="Optional" /></Field>
            <Field label="Email"><input className="input-control" type="email" value={draft.email} onChange={(event) => setField("email", event.target.value)} /></Field>
            <Field label="Skin type"><input className="input-control" value={draft.skinType} onChange={(event) => setField("skinType", event.target.value)} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Allergies — separate with commas"><input className="input-control" value={(draft.allergies ?? []).join(", ")} onChange={(event) => setField("allergies", event.target.value.split(",").map((item) => item.trim()).filter(Boolean))} placeholder="For example: fragrance, penicillin" /></Field>
            <Field label="Referral source"><input className="input-control" value={draft.referralSource} onChange={(event) => setField("referralSource", event.target.value)} /></Field>
          </div>
          <Field label="Address"><textarea className="input-control min-h-[76px] resize-y py-3" value={draft.address} onChange={(event) => setField("address", event.target.value)} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Medical history"><textarea className="input-control min-h-[76px] resize-y py-3" value={draft.medicalHistory} onChange={(event) => setField("medicalHistory", event.target.value)} /></Field>
            <Field label="Current medicines"><textarea className="input-control min-h-[76px] resize-y py-3" value={draft.currentMedicines} onChange={(event) => setField("currentMedicines", event.target.value)} /></Field>
          </div>
          <Field label="Notes"><input className="input-control" value={draft.notes} onChange={(event) => setField("notes", event.target.value)} /></Field>
          {formError && <ErrorNotice error={formError} fallback="Review the patient details." />}
          <div className="flex flex-wrap gap-3 pt-2">
            <Button type="submit" variant="primary" disabled={createPatient.isPending || updatePatient.isPending}><UserPlus size={18} />{id ? "Save patient" : "Register patient"}</Button>
            <Link href={id ? `/patients/${id}` : "/patients"} className="button-secondary">Cancel</Link>
          </div>
        </form>
      )}
    </>,
  );
}

export function PatientRecordPage({ id }: { id: string }) {
  const sessionQuery = useGetAdminSession();
  const patientQuery = useGetPatient(id);
  const historyQuery = useGetPatientHistory(id);
  const activePatient = record(patientQuery.data);

  return pageFrame(
    <>
      <PageTitle title={text(activePatient.name, "Patient record")} action={<div className="flex gap-2"><Link href="/patients" className="button-secondary">Back to directory</Link><Link href={`/patients/${id}/edit`} className="button-primary">Edit patient</Link></div>} />
      {patientQuery.isLoading ? <LoadingBlock /> : patientQuery.isError ? <ErrorNotice error={patientQuery.error} fallback="The patient could not be opened." /> : (
        <div className="space-y-6">
          {Array.isArray(activePatient.allergies) && activePatient.allergies.length > 0 && <div className="allergy-banner"><ShieldAlert size={20} /><div><strong>Allergy warning</strong><p>{(activePatient.allergies as string[]).join(", ")}</p></div></div>}
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Patient</p><p className="mt-1 text-base font-semibold">{text(activePatient.patientId)} · {text(activePatient.name)} <DemoTag value={activePatient.isDemo} /></p><p className="mt-1 text-sm text-muted-foreground">{text(activePatient.phone)} · {activePatient.age == null ? "Age not recorded" : `${text(String(activePatient.age))} years`}</p></div>
            <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Medical history</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{text(activePatient.medicalHistory) || "No history recorded."}</p></div>
            <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Current medicines</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{text(activePatient.currentMedicines) || "No medicines recorded."}</p></div>
            <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Notes</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{text(activePatient.notes) || "No notes."}</p></div>
            <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Registered on</p><p className="mt-1 text-sm">{text(activePatient.createdAt) ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(text(activePatient.createdAt))) : "Not available"}</p></div>
          </div>
          <div className="border-t border-border pt-6">
            <div className="mb-4 flex flex-wrap items-center gap-2"><History size={18} className="text-primary" /><h2 className="text-lg font-semibold">Visit history</h2>{sessionQuery.data?.role === "admin" && <Link href={`/prescriptions?patientId=${encodeURIComponent(id)}`} className="button-secondary ml-auto">View prescriptions</Link>}</div>
            {historyQuery.isLoading ? <LoadingBlock /> : historyQuery.isError ? <ErrorNotice error={historyQuery.error} fallback="Patient history could not be loaded." /> : <PatientHistory events={rows(historyQuery.data)} patientId={id} />}
          </div>
        </div>
      )}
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
  const sessionQuery = useGetAdminSession();
  const isAdmin = sessionQuery.data?.role === "admin";
  const [date, setDate] = useState(todayString());
  const [view, setView] = useState<"day" | "week" | "month">("day");
  const [appointmentPage, setAppointmentPage] = useState(1);
  const [followupPage, setFollowupPage] = useState(1);
  const [section, setSection] = useState<"schedule" | "followups">(() => isAdmin && new URLSearchParams(window.location.search).get("section") === "followups" ? "followups" : "schedule");
  const [formOpen, setFormOpen] = useState(false);
  const [patientMode, setPatientMode] = useState<"existing" | "new">("existing");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [form, setForm] = useState<AppointmentInput>({ ...blankAppointment(), isWalkIn: false });
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [statusError, setStatusError] = useState("");
  const [duplicatePhoneDialogOpen, setDuplicatePhoneDialogOpen] = useState(false);
  const [cancellationTarget, setCancellationTarget] = useState<{ id: string; patientName: string } | null>(null);
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancellationReasonError, setCancellationReasonError] = useState("");
  const [followupDate, setFollowupDate] = useState(todayString());
  const [followupView, setFollowupView] = useState<"day" | "week" | "month" | "next30">(() => new URLSearchParams(window.location.search).get("range") === "next30" ? "next30" : "month");
  const followupMonthStart = `${followupDate.slice(0, 7)}-01`;
  const nextMonth = new Date(`${followupMonthStart}T12:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  nextMonth.setUTCDate(0);
  const followupRange = followupView === "month"
    ? { from: followupMonthStart, to: nextMonth.toISOString().slice(0, 10) }
    : dateRange(followupDate, followupView === "week" ? 7 : followupView === "next30" ? 31 : 1);
  const monthStart = `${date.slice(0, 7)}-01`;
  const gridStart = dateRange(monthStart, 7).from;
  const range = view === "month" ? dateRange(gridStart, 42) : dateRange(date, view === "day" ? 1 : 7);
  const appointmentsQuery = useListAppointments(range);
  const patientsQuery = useListPatients({});
  const followupsQuery = useListFollowups(followupRange, { query: { enabled: isAdmin } });
  const settingsQuery = useGetClinicSettings();
  const createAppointment = useCreateAppointment();
  const createPatient = useCreatePatient();
  const updateAppointment = useUpdateAppointment();
  const updateStatus = useUpdateAppointmentStatus();
  const activePatients = rows(patientsQuery.data).filter((patient) => patient.archived !== true);
  const appointmentRows = rows(appointmentsQuery.data);
  const appointmentPageData = paginate(appointmentRows, appointmentPage);
  const followupRows = rows(followupsQuery.data);
  const followupPageData = paginate(followupRows, followupPage);

  useEffect(() => {
    setAppointmentPage(1);
  }, [date, view]);
  useEffect(() => {
    setFollowupPage(1);
  }, [followupDate, followupView]);

  useEffect(() => {
    if (!isAdmin && section === "followups") setSection("schedule");
  }, [isAdmin, section]);

  useEffect(() => {
    const open = () => {
      setEditingId(""); setError(""); setNewName(""); setNewPhone(""); setPatientMode("existing");
      setForm({ ...blankAppointment(), date, isWalkIn: false }); setFormOpen(true);
    };
    window.addEventListener("skinveda:new-appointment", open);
    return () => window.removeEventListener("skinveda:new-appointment", open);
  }, [date]);

  async function saveAppointment(allowDuplicatePhone = false) {
    setError("");
    setSaved("");
    if (!form.date || !form.slot) return setError("Choose an appointment date and time.");
    let patientId = form.patientId;
    try {
      if (!editingId && patientMode === "new") {
        if (!newName.trim() || !newPhone.trim()) return setError("Enter the patient’s name and phone number.");
        if (!allowDuplicatePhone && activePatients.some((patient) => text(patient.phone).trim() === newPhone.trim())) {
          setDuplicatePhoneDialogOpen(true);
          return;
        }
        const result = record(await createPatient.mutateAsync({ data: { name: newName.trim(), phone: newPhone.trim() } }));
        const patient = record(result.patient);
        patientId = text(patient._id);
        if (!patientId) throw new Error("Patient was created but could not be selected. Search the directory before trying again.");
        setForm((current) => ({ ...current, patientId }));
        setPatientMode("existing");
        await queryClient.invalidateQueries();
      }
      if (!patientId) return setError("Choose a patient.");
      const variables = { ...form, patientId, isWalkIn: false };
      if (editingId) await updateAppointment.mutateAsync({ id: editingId, data: variables });
      else await createAppointment.mutateAsync({ data: variables });
      setSaved(editingId ? "Appointment rescheduled." : "Appointment saved.");
      setDate(form.date);
      setSection("schedule");
      setFormOpen(false);
      setEditingId("");
      await queryClient.invalidateQueries();
    } catch (mutationError) {
      setError(`${errorMessage(mutationError, "Appointment could not be saved.")}${patientId && patientMode === "new" ? " The patient was added to the directory; select an available time and retry." : ""}`);
    }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveAppointment();
  }
  function moveCalendar(direction: number) {
    const current = new Date(`${date}T12:00:00Z`);
    if (view === "month") {
      const originalDay = current.getUTCDate();
      current.setUTCDate(1);
      current.setUTCMonth(current.getUTCMonth() + direction);
      const last = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0)).getUTCDate();
      current.setUTCDate(Math.min(originalDay, last));
    } else current.setUTCDate(current.getUTCDate() + direction * (view === "week" ? 7 : 1));
    setDate(current.toISOString().slice(0, 10));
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
    setPatientMode("existing");
    setFormOpen(true);
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function changeStatus(id: string, status: AppointmentStatusInput["status"]) {
    if (status === "Cancelled") {
      const appointment = rows(appointmentsQuery.data).find((item) => text(item._id) === id);
      setCancellationTarget({ id, patientName: text(record(appointment?.patientId).name, "this patient") });
      setCancellationReason("");
      setCancellationReasonError("");
      setStatusError("");
      return;
    }
    updateStatus.mutate({ id, data: { status, reason: "" } }, {
      onSuccess: () => { setStatusError(""); void queryClient.invalidateQueries(); },
      onError: (mutationError) => setStatusError(errorMessage(mutationError, "Appointment status could not be changed.")),
    });
  }
  function confirmCancellation() {
    if (!cancellationTarget) return;
    const reason = cancellationReason.trim();
    if (!reason) {
      setCancellationReasonError("Enter a cancellation reason.");
      return;
    }
    updateStatus.mutate({ id: cancellationTarget.id, data: { status: "Cancelled", reason } }, {
      onSuccess: () => {
        setStatusError("");
        setCancellationTarget(null);
        void queryClient.invalidateQueries();
      },
      onError: (mutationError) => setStatusError(errorMessage(mutationError, "Appointment status could not be changed.")),
    });
  }

  return pageFrame(
    <>
      <div className="mb-6 flex gap-2 overflow-x-auto border-b border-border" aria-label="Appointment sections">
        {(isAdmin ? [["schedule", "Schedule"], ["followups", "Follow-ups"]] as const : [["schedule", "Schedule"]] as const).map(([key, label]) => <button key={key} type="button" aria-current={section === key ? "page" : undefined} className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium ${section === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`} onClick={() => setSection(key)}>{label}</button>)}
      </div>
      {formOpen && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4" onClick={(event) => { if (event.target === event.currentTarget) setFormOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="appointment-form-title" className="my-auto w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-5 flex items-start justify-between gap-4"><div><h2 id="appointment-form-title" className="text-xl font-semibold">{editingId ? "Reschedule appointment" : "New appointment"}</h2><p className="mt-1 text-sm text-muted-foreground">Choose a patient, date and available time.</p></div><button type="button" className="icon-button text-xl" aria-label="Close" onClick={() => setFormOpen(false)}>×</button></div>
        <form onSubmit={save} className="space-y-5">
          {!editingId && <div className="flex flex-wrap gap-2"><Button type="button" variant={patientMode === "existing" ? "primary" : "secondary"} onClick={() => setPatientMode("existing")}>Existing patient</Button><Button type="button" variant={patientMode === "new" ? "primary" : "secondary"} onClick={() => setPatientMode("new")}>New patient</Button></div>}
          <div className="grid gap-4 sm:grid-cols-2">
            {patientMode === "new" && !editingId ? <><Field label="Patient name"><input className="input-control" required value={newName} onChange={(event) => setNewName(event.target.value)} /></Field><Field label="Phone number"><input className="input-control" required type="tel" value={newPhone} onChange={(event) => setNewPhone(event.target.value)} /></Field></> : <Field label="Patient"><Select value={form.patientId} onChange={(value) => setForm((current) => ({ ...current, patientId: value }))}><option value="">Choose a patient</option>{activePatients.map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {text(patient.name)} · {text(patient.phone)}{demoSuffix(patient.isDemo)}</option>)}</Select></Field>}
            <Field label="Appointment type"><Select value={form.type} onChange={(value) => setForm((current) => ({ ...current, type: value as AppointmentInput["type"] }))}><option>New consultation</option><option>Follow-up</option><option>Procedure</option><option>Laser session</option></Select></Field>
            <Field label="Date"><input className="input-control" type="date" required value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value, slot: null }))} /></Field>
            <Field label="Time"><input className="input-control" type="time" required value={form.slot ?? ""} onChange={(event) => setForm((current) => ({ ...current, slot: event.target.value || null }))} /></Field>
          </div>
          {patientsQuery.isError && <ErrorNotice error={patientsQuery.error} fallback="Patients could not be loaded." />}
          <p className="text-sm text-muted-foreground">Choose a time within configured clinic hours. The system checks for an existing booking at that time.</p>
          {patientMode === "new" && <p className="text-sm text-muted-foreground">The patient will be added to the directory. Other details can be completed later.</p>}
          <Field label="Appointment note"><textarea className="input-control min-h-[90px] resize-y py-3" value={form.note} onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))} /></Field>
          {error && <ErrorNotice error={error} fallback="Appointment could not be saved." />}
          <div className="flex flex-wrap gap-3"><Button type="submit" variant="primary" disabled={createPatient.isPending || createAppointment.isPending || updateAppointment.isPending}><Plus size={16} />{editingId ? "Save changes" : "Save appointment"}</Button><Button type="button" onClick={() => { setEditingId(""); setError(""); setFormOpen(false); }}>Cancel</Button></div>
        </form>
      </section></div>}
      {section === "schedule" && <section>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div><h2 className="text-xl font-semibold">Schedule</h2><p className="mt-1 text-sm text-muted-foreground">{displayDate(range.from)}{range.to !== range.from ? ` – ${displayDate(range.to)}` : ""} · India time</p></div>
          <div className="flex flex-wrap items-center gap-2"><input type="date" aria-label="Go to date" className="input-control !w-auto" value={date} onChange={(event) => { if (event.target.value) setDate(event.target.value); }} /><Button className="!min-h-[46px]" type="button" aria-label={`Previous ${view}`} onClick={() => moveCalendar(-1)}>‹</Button><Button className="!min-h-[46px]" type="button" aria-label={`Next ${view}`} onClick={() => moveCalendar(1)}>›</Button><Button className="!min-h-[46px]" type="button" onClick={() => { setView("day"); setDate(todayString()); }}><CalendarDays size={16} />Today</Button>{(["day", "week", "month"] as const).map((option) => <Button className="!min-h-[46px]" key={option} type="button" variant={view === option ? "primary" : "secondary"} aria-pressed={view === option} onClick={() => setView(option)}>{option[0]!.toUpperCase() + option.slice(1)}</Button>)}<Button className="!min-h-[46px]" type="button" onClick={() => window.print()}><Printer size={16} />Print</Button></div>
        </div>
        {saved && <div className="mb-4"><Notice type="success">{saved}</Notice></div>}
        {statusError && <div className="mb-4"><ErrorNotice error={statusError} fallback="Status could not be changed." /></div>}
        {view !== "day" && !appointmentsQuery.isLoading && !appointmentsQuery.isError && <div className="mb-6 overflow-x-auto"><div className="min-w-[700px]">
          <div className="grid grid-cols-7 border-l border-t border-border">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="border-b border-r border-border bg-slate-50 px-3 py-2 text-xs font-semibold text-muted-foreground">{day}</div>)}</div>
          <div className="grid grid-cols-7 border-l border-border">{Array.from({ length: view === "week" ? 7 : 42 }, (_, index) => {
            const day = new Date(`${range.from}T12:00:00Z`); day.setUTCDate(day.getUTCDate() + index);
            const dayKey = day.toISOString().slice(0, 10);
            const dayAppointments = rows(appointmentsQuery.data).filter((item) => text(item.date) === dayKey);
            return <button key={dayKey} type="button" aria-label={`${displayDate(dayKey)}, ${dayAppointments.length} appointments`} onClick={() => { setDate(dayKey); setView("day"); }} className={`min-h-[105px] border-b border-r border-border p-2 text-left align-top hover:bg-emerald-50 ${dayKey === date ? "bg-emerald-50" : "bg-white"} ${view === "month" && dayKey.slice(0, 7) !== date.slice(0, 7) ? "text-gray-400" : ""}`}><span className="text-sm font-semibold">{day.getUTCDate()}</span>{dayAppointments.slice(0, 2).map((item) => <span key={text(item._id)} className="mt-1 block truncate rounded bg-emerald-50 px-1 py-0.5 text-xs text-emerald-900">{text(item.slot) || text(item.token, "Walk-in")} · {text(record(item.patientId).name, "Patient")}</span>)}{dayAppointments.length > 2 && <span className="mt-1 block text-xs text-muted-foreground">+{dayAppointments.length - 2} more</span>}</button>;
          })}</div>
          <p className="mt-2 text-sm text-muted-foreground">Select a date to view its appointments.</p>
        </div></div>}
        {appointmentsQuery.isLoading ? <LoadingBlock /> : appointmentsQuery.isError ? <ErrorNotice error={appointmentsQuery.error} fallback="Appointments could not be loaded." /> : appointmentRows.length === 0 ? <EmptyState title="No appointments in this range" detail="Select New appointment to book a visit or add a walk-in." /> : <>
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Date / time</th><th>Patient</th><th>Visit</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {appointmentPageData.items.map((appointment) => {
            const patient = record(appointment.patientId);
            return <tr key={text(appointment._id)}>
              <td>{displayDate(appointment.date)}<div className="mt-1 text-sm text-muted-foreground">{text(appointment.slot) || text(appointment.scheduledSlot) || text(appointment.token, "Walk-in")}</div></td>
              <td><Link href={`/patients/${text(patient._id)}`} className="font-semibold hover:text-primary">{text(patient.name, "Unknown patient")}</Link> <DemoTag value={patient.isDemo || appointment.isDemo} /><div className="mt-1 text-sm text-muted-foreground">{text(patient.patientId)}</div>{Array.isArray(patient.allergies) && patient.allergies.length > 0 && <div className="mt-1 text-sm font-semibold text-destructive">Allergies: {(patient.allergies as string[]).join(", ")}</div>}</td>
              <td>{text(appointment.type)}{Boolean(appointment.note) && <div className="mt-1 max-w-[220px] text-sm text-muted-foreground">{text(appointment.note)}</div>}</td>
              <td><Select aria-label={`Status for ${text(patient.name, "patient")}`} className="!w-auto" value={text(appointment.status)} onChange={(value) => changeStatus(text(appointment._id), value as AppointmentStatusInput["status"])} disabled={updateStatus.isPending}><option>Booked</option><option>Waiting</option><option>In consultation</option><option>Completed</option><option>Cancelled</option><option>No-show</option></Select></td>
              <td><div className="flex flex-wrap gap-2">{isAdmin && <Link className="button-secondary" href={`/prescriptions?patientId=${encodeURIComponent(text(patient._id, text(appointment.patientId)))}&appointmentId=${encodeURIComponent(text(appointment._id))}`}>Prescription</Link>}<Button type="button" onClick={() => reschedule(appointment)} disabled={["Completed", "Cancelled"].includes(text(appointment.status))}>Reschedule</Button></div></td>
            </tr>;
          })}
        </tbody></table></div>
          <Pagination total={appointmentRows.length} page={appointmentPageData.page} onPageChange={setAppointmentPage} id="appointments" label="Appointments" />
        </>}
      </section>}
      {isAdmin && section === "followups" && <section>
        <div className="mb-5 flex flex-wrap items-center gap-2"><input type="date" aria-label="Follow-up date" className="input-control !w-auto" value={followupDate} onChange={(event) => { if (event.target.value) setFollowupDate(event.target.value); }} />{(["day", "week", "month", "next30"] as const).map((option) => <Button key={option} className="!min-h-[46px]" type="button" variant={followupView === option ? "primary" : "secondary"} aria-pressed={followupView === option} onClick={() => setFollowupView(option)}>{option === "next30" ? "Next 30 days" : option[0]!.toUpperCase() + option.slice(1)}</Button>)}<span className="text-sm text-muted-foreground">{displayDate(followupRange.from)}{followupRange.from !== followupRange.to ? ` – ${displayDate(followupRange.to)}` : ""}</span></div>
        {followupsQuery.isLoading ? <LoadingBlock /> : followupsQuery.isError ? <ErrorNotice error={followupsQuery.error} fallback="Follow-ups could not be loaded." /> : followupRows.length === 0 ? <EmptyState title="No follow-ups found" detail="Choose another date or range." /> : <>
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Patient</th><th>Phone</th><th>Follow-up date</th><th>Action</th></tr></thead><tbody>{followupPageData.items.map((followup) => {
          const patient = record(followup.patientId);
          return <tr key={text(followup._id)}><td className="font-semibold">{text(patient.name)} <DemoTag value={followup.isDemo || patient.isDemo} /></td><td>{text(patient.phone)}</td><td>{displayDate(followup.followUpDate)}</td><td><Button type="button" onClick={() => { setEditingId(""); setError(""); setPatientMode("existing"); setForm({ ...blankAppointment(), patientId: text(patient._id), type: "Follow-up", date: text(followup.followUpDate, todayString()), isWalkIn: false }); setFormOpen(true); }}>Book follow-up</Button></td></tr>;
        })}</tbody></table></div>
          <Pagination total={followupRows.length} page={followupPageData.page} onPageChange={setFollowupPage} id="appointment-followups" label="Follow-ups" />
        </>}
      </section>}
      {duplicatePhoneDialogOpen && <ConfirmationDialog
        title="Phone number already exists"
        description="A patient already uses this phone number. Creating another patient will make a separate record with the same number."
        confirmLabel="Create separate patient"
        cancelLabel="Review appointment"
        onCancel={() => setDuplicatePhoneDialogOpen(false)}
        onConfirm={() => {
          setDuplicatePhoneDialogOpen(false);
          void saveAppointment(true);
        }}
        testId="duplicate-patient-phone"
      />}
      {cancellationTarget && <ConfirmationDialog
        title={`Cancel appointment for ${cancellationTarget.patientName}?`}
        description="Enter the reason for cancellation. This reason will be saved with the appointment."
        confirmLabel={updateStatus.isPending ? "Cancelling…" : "Cancel appointment"}
        cancelLabel="Keep appointment"
        onCancel={() => {
          setCancellationTarget(null);
          setCancellationReason("");
          setCancellationReasonError("");
        }}
        onConfirm={confirmCancellation}
        testId="cancel-appointment"
        confirmDisabled={updateStatus.isPending}
      >
        {statusError && <div className="mb-3"><ErrorNotice error={statusError} fallback="Appointment status could not be changed." /></div>}
        <label className="block text-sm font-medium text-foreground" htmlFor="appointment-cancellation-reason">Cancellation reason</label>
        <textarea
          id="appointment-cancellation-reason"
          className="input-control mt-2 min-h-[96px] resize-y py-3"
          maxLength={500}
          value={cancellationReason}
          onChange={(event) => {
            setCancellationReason(event.target.value);
            setCancellationReasonError("");
          }}
          aria-describedby={cancellationReasonError ? "appointment-cancellation-error" : undefined}
        />
        {cancellationReasonError && <p id="appointment-cancellation-error" className="mt-1 text-sm text-destructive" role="alert">{cancellationReasonError}</p>}
      </ConfirmationDialog>}
      <PrintPortal paperSize={text(record(record(settingsQuery.data).printPreferences).prescriptionPaper, "A4")}><div className="print-only">
        <h1 className="mb-4 text-2xl font-bold">Appointments · {displayDate(range.from)}{range.to !== range.from ? ` – ${displayDate(range.to)}` : ""}</h1>
        <table className="w-full border-collapse text-sm"><thead><tr className="border-b text-left"><th className="py-2">Date / time</th><th>Patient</th><th>Phone</th><th>Type</th><th>Status</th></tr></thead><tbody>{rows(appointmentsQuery.data).map((appointment) => { const patient = record(appointment.patientId); return <tr key={text(appointment._id)} className="border-b"><td className="py-2">{displayDate(appointment.date)} · {text(appointment.slot, text(appointment.token, "Walk-in"))}</td><td>{text(patient.name)}</td><td>{text(patient.phone)}</td><td>{text(appointment.type)}</td><td>{text(appointment.status)}</td></tr>; })}</tbody></table>
      </div></PrintPortal>
    </>,
  );
}

type RxItemDraft = { medicineId: string | null; medicineName: string; dose: string; frequency: string; timing: string; duration: string; quantity: number; instructions: string };
const emptyRxItem = (): RxItemDraft => ({ medicineId: null, medicineName: "", dose: "", frequency: "1-0-0", timing: "", duration: "7 days", quantity: 7, instructions: "" });
function isHandwritingOnlyPrescription(source: ApiRow): boolean {
  const items = Array.isArray(source.items) ? source.items : [];
  const serviceIds = Array.isArray(source.serviceIds) ? source.serviceIds : [];
  const vitals = Object.values(record(source.vitals)).some((value) => Boolean(text(value).trim()));
  const clinicalNotes = ["complaints", "findings", "diagnosis", "advice", "procedures", "investigations"]
    .some((key) => Boolean(text(source[key]).trim()));
  return Boolean(source.isHandwrittenOnly) || (!clinicalNotes && items.length === 0 && serviceIds.length === 0 && !vitals);
}

export function PrescriptionsPage() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [patientId, setPatientId] = useState(() => new URLSearchParams(window.location.search).get("patientId") ?? "");
  const [appointmentId, setAppointmentId] = useState(() => new URLSearchParams(window.location.search).get("appointmentId") ?? "");
  const [filterPatientId, setFilterPatientId] = useState(() => new URLSearchParams(window.location.search).get("patientId") ?? "");
  const [searchPrescription, setSearchPrescription] = useState("");
  const [prescriptionListType, setPrescriptionListType] = useState<"prescriptions" | "handwritten">("prescriptions");
  const [prescriptionPage, setPrescriptionPage] = useState(1);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [savedPrescriptionId, setSavedPrescriptionId] = useState("");
  const [formOpen, setFormOpen] = useState(() => Boolean(new URLSearchParams(window.location.search).get("appointmentId")));
  const [viewedPrescription, setViewedPrescription] = useState<ApiRow | null>(null);
  const [editingId, setEditingId] = useState("");
  const [selectedPrescription, setSelectedPrescription] = useState<ApiRow | null>(null);
  const [items, setItems] = useState<RxItemDraft[]>([emptyRxItem()]);
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [handwriting, setHandwriting] = useState<HandwritingStroke[]>([]);
  const [handwritingPages, setHandwritingPages] = useState<HandwritingStroke[][]>([]);
  const [loadingPrescriptionId, setLoadingPrescriptionId] = useState("");
  const [complaints, setComplaints] = useState("");
  const [findings, setFindings] = useState("");
  const [vitals, setVitals] = useState({ bloodPressure: "", pulse: "", temperature: "", weight: "" });
  const [procedures, setProcedures] = useState("");
  const [investigations, setInvestigations] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [advice, setAdvice] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [templateError, setTemplateError] = useState("");
  const patientsQuery = useListPatients({});
  const prescriptionsQuery = useListPrescriptions(filterPatientId ? { patientId: filterPatientId } : {});
  const patientPrescriptionsQuery = useListPrescriptions({ patientId }, { query: { enabled: formOpen && Boolean(patientId) } });
  const templatesQuery = useListTemplates();
  const medicinesQuery = useListMedicines({});
  const settingsQuery = useGetClinicSettings();
  const createPrescription = useCreatePrescription();
  const updatePrescription = useUpdatePrescription();
  const createTemplate = useCreateTemplate();
  const prescriptions = rows(prescriptionsQuery.data).filter((prescription) => {
    const patient = record(prescription.patientId);
    const query = searchPrescription.trim().toLowerCase();
    const matches = !query || [patient.name, patient.patientId, patient.phone, prescription.diagnosis].some((value) => text(value).toLowerCase().includes(query));
    const isHandwritten = Boolean(prescription.hasHandwriting);
    const matchesType = prescriptionListType === "handwritten" ? isHandwritten : !isHandwritten;
    const date = text(prescription.createdLocalDate);
    return matchesType && matches && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  });
  const prescriptionPageData = paginate(prescriptions, prescriptionPage);
  const medicines = rows(medicinesQuery.data);
  const templates = rows(templatesQuery.data);
  const viewedHandwritingPages = viewedPrescription ? handwritingPagesFrom(viewedPrescription) : [];
  const selectedHandwritingPages = selectedPrescription ? handwritingPagesFrom(selectedPrescription) : [];

  useEffect(() => {
    setPrescriptionPage(1);
  }, [dateFrom, dateTo, filterPatientId, prescriptionListType, searchPrescription]);

  useEffect(() => {
    const open = () => {
      resetForm();
      setPatientId("");
      setError("");
      setSaved("");
      setFormOpen(true);
    };
    window.addEventListener("skinveda:new-prescription", open);
    return () => window.removeEventListener("skinveda:new-prescription", open);
  }, []);

  function leaveForm() {
    resetForm();
    setFormOpen(false);
  }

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
    setSavedPrescriptionId("");
    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const next = { ...item, [key]: value } as RxItemDraft;
      if (key === "medicineName" && value !== item.medicineName) next.medicineId = null;
      if (key === "frequency" || key === "duration") next.quantity = quantityFrom(String(next.frequency), String(next.duration));
      return next;
    }));
  }
  function resetForm() {
    setEditingId("");
    setAppointmentId("");
    setComplaints("");
    setFindings("");
    setVitals({ bloodPressure: "", pulse: "", temperature: "", weight: "" });
    setProcedures("");
    setInvestigations("");
    setSavedPrescriptionId("");
    setDiagnosis("");
    setAdvice("");
    setFollowUpDate("");
    setItems([emptyRxItem()]);
    setServiceIds([]);
    setHandwriting([]);
    setHandwritingPages([]);
  }
  function applyPrescription(source: ApiRow, id = "") {
    setEditingId(id);
    setPatientId(text(record(source.patientId)._id, text(source.patientId)));
    setAppointmentId(text(record(source.appointmentId)._id, text(source.appointmentId)));
    setComplaints(text(source.complaints));
    setFindings(text(source.findings));
    const sourceVitals = record(source.vitals);
    setVitals({ ...sourceVitals, bloodPressure: text(sourceVitals.bloodPressure), pulse: text(sourceVitals.pulse), temperature: text(sourceVitals.temperature), weight: text(sourceVitals.weight) });
    setProcedures(text(source.procedures));
    setInvestigations(text(source.investigations));
    const savedPages = handwritingPagesFrom(source);
    const savedInk = savedPages[0] ?? [];
    setHandwriting(savedInk);
    setHandwritingPages(savedPages);
    setSavedPrescriptionId(id);
    setDiagnosis(text(source.diagnosis));
    setAdvice(text(source.advice));
    setFollowUpDate(text(source.followUpDate));
    setServiceIds(Array.isArray(source.serviceIds) ? source.serviceIds.map((id) => text(id)).filter(Boolean) : []);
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
    setViewedPrescription(null);
    setFormOpen(true);
    return true;
  }
  function useTemplate(id: string) {
    const template = templates.find((item) => text(item._id) === id);
    if (!template) return;
    setSavedPrescriptionId("");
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
    if (!patientId) return setError("Choose a patient before repeating their last prescription.");
    const latest = rows(patientPrescriptionsQuery.data)[0];
    if (!latest) return setError("No previous prescription is available for this patient.");
    if (!applyPrescription(latest)) return;
    setHandwriting([]);
    setHandwritingPages([]);
    setAppointmentId(appointmentId);
    setEditingId("");
    setSaved("Copied the latest prescription into a new draft.");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaved("");
    const cleanItems = items.filter((item) => item.medicineName.trim()).map((item) => ({ ...item, quantity: quantityFrom(item.frequency, item.duration) }));
    if (!patientId) return setError("Choose a patient.");
    if (items.some((item) => !item.medicineName.trim() && (item.dose.trim() || item.timing.trim() || item.instructions.trim()))) return setError("Enter a medicine name for each completed medicine row.");
    if (!diagnosis.trim() && !complaints.trim() && cleanItems.length === 0 && !handwritingPages.some((page) => page.length > 0) && handwriting.length === 0 && serviceIds.length === 0) return setError("Add a diagnosis, complaint, service, medicine or handwriting.");
    const data: PrescriptionInput = {
      patientId,
      appointmentId: appointmentId || null,
      complaints,
      findings,
      diagnosis,
      vitals,
      procedures,
      investigations,
      handwriting,
      ...(handwritingPages.length > 0 ? { handwritingPages } : {}),
      advice,
      followUpDate: followUpDate || null,
      serviceIds,
      items: cleanItems,
    };
    const mutation = editingId ? updatePrescription : createPrescription;
    mutation.mutate((editingId ? { id: editingId, data } : { data }) as never, {
      onSuccess: (result) => {
        const savedPrescription = record(result);
        setSelectedPrescription(savedPrescription);
        setSavedPrescriptionId(text(savedPrescription._id));
        setEditingId(text(savedPrescription._id));
        setSaved("Prescription saved. Review and confirm the invoice below.");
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
  async function openPrescription(source: ApiRow, action: "view" | "edit" | "print") {
    const id = text(source._id);
    if (!id || loadingPrescriptionId) return;
    setLoadingPrescriptionId(id);
    setError("");
    try {
      const detail = record(await getPrescription(id));
      const full: ApiRow = { ...detail, patientId: source.patientId ?? detail.patientId };
      if (action === "view") setViewedPrescription(full);
      else if (action === "edit") {
        if (Boolean(full.isBilled) || number(full.billingRevision) > 0) {
          setError("This prescription has been billed and is read-only.");
        } else if (Boolean(full.isHandwrittenOnly) || isHandwritingOnlyPrescription(full)) {
          setLocation(`/handwritten-prescriptions?prescriptionId=${encodeURIComponent(id)}`);
        } else applyPrescription(full, id);
      }
      else printPrescription(full);
    } catch (failure) {
      setError(errorMessage(failure, "Prescription details could not be loaded."));
    } finally {
      setLoadingPrescriptionId("");
    }
  }
  const printPatientRef = selectedPrescription?.patientId;
  const printPatient = rows(patientsQuery.data).find((patient) => text(patient._id) === text(record(printPatientRef)._id, text(printPatientRef))) ?? record(printPatientRef);
  const printSettings = record(settingsQuery.data);
  const printClinic = record(printSettings.clinic);
  const printDoctor = record(printSettings.doctor);
  const printVitals = Object.entries(record(selectedPrescription?.vitals)).filter(([, value]) => Boolean(value));
  const printAllergies = Array.isArray(printPatient.allergies) ? printPatient.allergies.map(String).filter(Boolean) : [];
  const printServices = (Array.isArray(selectedPrescription?.serviceIds) ? selectedPrescription.serviceIds : [])
    .map((id) => (Array.isArray(printSettings.services) ? printSettings.services as unknown[] : []).map(record).find((service) => text(service.id) === text(id)))
    .filter((service): service is ApiRow => Boolean(service));

  return pageFrame(
    <>
      {!formOpen && <PrescriptionAreaTabs active={prescriptionListType} onChange={setPrescriptionListType} />}
      {saved && !formOpen && <div className="mb-4"><Notice type="success">{saved}</Notice></div>}
      {error && !formOpen && <div className="mb-4"><ErrorNotice error={error} fallback="Prescription details could not be loaded." /></div>}
      {formOpen && <div>
        <section aria-labelledby="prescription-form-title" className="w-full bg-white">
          <div className="mb-6 flex items-start justify-between gap-3 border-b pb-4"><div><h2 id="prescription-form-title" className="text-xl font-semibold">{editingId ? "Edit prescription" : "New prescription"}</h2><p className="mt-1 text-sm text-muted-foreground">Record the consultation, medicines and follow-up, then review billing below.</p></div><Button type="button" onClick={leaveForm}>Back to prescriptions</Button></div>
          <form onSubmit={submit} onChangeCapture={() => setSavedPrescriptionId("")} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Patient"><Select value={patientId} onChange={setPatientId} disabled={Boolean(editingId || appointmentId)}><option value="">Choose a patient</option>{rows(patientsQuery.data).filter((patient) => patient.archived !== true).map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {text(patient.name)}{demoSuffix(patient.isDemo)}</option>)}</Select></Field>
              <Field label="Prescription template"><Select value="" onChange={useTemplate}><option value="">Choose a template</option>{templates.map((template) => <option key={text(template._id)} value={text(template._id)}>{text(template.name)}</option>)}</Select></Field>
              <Field label="Follow-up date"><input className="input-control" type="date" value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} /></Field>
            </div>
            {appointmentId && <p className="text-sm text-muted-foreground">Linked to the selected appointment.</p>}
            <Button type="button" onClick={repeatLast} disabled={patientPrescriptionsQuery.isLoading}><ClipboardPlus size={15} />Repeat last prescription</Button>
            {patientId && <details className="border-y py-3"><summary className="cursor-pointer font-semibold">Previous prescriptions ({rows(patientPrescriptionsQuery.data).length})</summary><div className="mt-3 space-y-2">{patientPrescriptionsQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading history…</p> : patientPrescriptionsQuery.isError ? <ErrorNotice error={patientPrescriptionsQuery.error} fallback="Prescription history could not be loaded." /> : rows(patientPrescriptionsQuery.data).length === 0 ? <p className="text-sm text-muted-foreground">No previous prescriptions for this patient.</p> : rows(patientPrescriptionsQuery.data).map((previous) => <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2" key={text(previous._id)}><span>{displayDate(previous.createdLocalDate)} · {text(previous.diagnosis, "No diagnosis")} · Version {number(previous.version, 1)}</span><Button type="button" disabled={Boolean(loadingPrescriptionId)} onClick={() => void openPrescription(previous, "view")}>{loadingPrescriptionId === text(previous._id) ? "Loading…" : "View"}</Button></div>)}</div></details>}
            {handwritingPages.some((page) => page.length > 0) && <p className="text-sm text-muted-foreground">This prescription includes handwriting. <Link className="font-semibold text-primary underline" href={`/handwritten-prescriptions?prescriptionId=${encodeURIComponent(editingId)}`}>Open in Handwritten Rx</Link></p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Complaints"><textarea className="input-control min-h-[64px] resize-y py-3" value={complaints} onChange={(event) => setComplaints(event.target.value)} /></Field>
              <Field label="Findings"><textarea className="input-control min-h-[64px] resize-y py-3" value={findings} onChange={(event) => setFindings(event.target.value)} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Diagnosis"><input className="input-control" value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} /></Field>
              <Field label="Advice"><input className="input-control" value={advice} onChange={(event) => setAdvice(event.target.value)} /></Field>
            </div>
            <h3 className="border-t pt-4 text-base font-semibold">Vitals and clinical details</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {([["bloodPressure", "Blood pressure", "120/80 mmHg"], ["pulse", "Pulse", "beats/min"], ["temperature", "Temperature", "°C"], ["weight", "Weight", "kg"]] as const).map(([key, label, placeholder]) => <Field key={key} label={label}><input className="input-control" value={vitals[key]} placeholder={placeholder} onChange={(event) => setVitals((current) => ({ ...current, [key]: event.target.value }))} /></Field>)}
            </div>
            <div className="grid gap-3 sm:grid-cols-2"><Field label="Procedures"><textarea className="input-control min-h-[64px] py-3" value={procedures} onChange={(event) => setProcedures(event.target.value)} /></Field><Field label="Investigations"><textarea className="input-control min-h-[64px] py-3" value={investigations} onChange={(event) => setInvestigations(event.target.value)} /></Field></div>
            <div className="space-y-3 border-t pt-4">
              <div><h3 className="text-base font-semibold">Consultation and procedures</h3><p className="text-sm text-muted-foreground">Select services for this visit. Prices are taken from Clinic settings and confirmed when invoiced.</p></div>
              {settingsQuery.isError ? <ErrorNotice error={settingsQuery.error} fallback="Service prices could not be loaded." />
                : settingsQuery.isLoading ? <p>Loading services…</p>
                  : <>
                    <ClinicServiceSelector
                      services={(Array.isArray(record(settingsQuery.data).services) ? record(settingsQuery.data).services as unknown[] : []).map(record)}
                      selectedIds={serviceIds}
                      testId="admin-prescription-service"
                      onToggle={(id, selected) => {
                        setSavedPrescriptionId("");
                        setServiceIds((current) => selected ? (current.includes(id) ? current : [...current, id]) : current.filter((value) => value !== id));
                      }}
                    />
                  </>}
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between"><h3 className="text-base font-semibold">Medicines</h3><Button type="button" onClick={() => { setSavedPrescriptionId(""); setItems((current) => [...current, emptyRxItem()]); }}><Plus size={14} />Add medicine</Button></div>
              {items.map((item, index) => <div key={index} className="border-t border-border pt-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Medicine from pharmacy"><Select value={item.medicineId ?? ""} onChange={(value) => {
                    const medicine = medicines.find((entry) => text(entry._id) === value);
                    if (medicine) setItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, medicineId: value, medicineName: text(medicine.name) } : row));
                    else setItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, medicineId: null, medicineName: "" } : row));
                  }}><option value="">Choose a medicine</option>{medicines.map((medicine) => <option key={text(medicine._id)} value={text(medicine._id)}>{text(medicine.name)}{demoSuffix(medicine.isDemo)}</option>)}</Select></Field>
                  {item.medicineName && !item.medicineId && <Field label="Previously saved medicine"><input className="input-control" value={item.medicineName} readOnly aria-readonly="true" /></Field>}
                  <Field label="Dose"><input className="input-control" value={item.dose} onChange={(event) => updateItem(index, "dose", event.target.value)} placeholder="One tablet / thin layer" /></Field>
                  <Field label="Frequency"><Select value={item.frequency} onChange={(value) => updateItem(index, "frequency", value)}><option>1-0-0</option><option>1-0-1</option><option>1-1-1</option><option>Once daily</option><option>Twice daily</option><option>Three times daily</option></Select></Field>
                  <Field label="Timing"><input className="input-control" list="prescription-timings" value={item.timing} onChange={(event) => updateItem(index, "timing", event.target.value)} placeholder="Select or enter timing" /><datalist id="prescription-timings"><option value="Before food" /><option value="After food" /><option value="Morning" /><option value="Evening" /><option value="At bedtime" /></datalist></Field>
                  <Field label="Duration"><input className="input-control" value={item.duration} onChange={(event) => updateItem(index, "duration", event.target.value)} placeholder="7 days" /></Field>
                  <Field label="Calculated quantity"><input className="input-control" type="number" min="1" value={item.quantity} readOnly /></Field>
                  <Field label="Instructions"><input className="input-control" value={item.instructions} onChange={(event) => updateItem(index, "instructions", event.target.value)} /></Field>
                </div>
                {items.length > 1 && <button type="button" className="mt-2 text-sm font-semibold text-destructive" onClick={() => { setSavedPrescriptionId(""); setItems((current) => current.filter((_, itemIndex) => itemIndex !== index)); }}>Remove medicine</button>}
              </div>)}
            </div>
            {error && <ErrorNotice error={error} fallback="Prescription could not be saved." />}
            {saved && <Notice type="success">{saved}</Notice>}
            <div className="flex flex-wrap gap-2"><Button variant="primary" type="submit" disabled={createPrescription.isPending || updatePrescription.isPending}><ClipboardPlus size={15} />{editingId ? "Save version" : "Save prescription"}</Button><Button type="button" onClick={leaveForm}>Cancel</Button></div>
          </form>
          <div className="mt-5 border-t border-border pt-4">
            <details><summary className="cursor-pointer text-sm font-semibold">Save current details as a reusable template</summary><div className="mt-3 flex flex-wrap gap-2"><input className="input-control max-w-sm" placeholder="Template name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} /><Button type="button" onClick={saveAsTemplate} disabled={createTemplate.isPending}>Save template</Button></div>{templateError && <p className="mt-2 text-sm text-destructive">{templateError}</p>}</details>
          </div>
          <PrescriptionBilling patientId={patientId} prescriptionId={savedPrescriptionId} items={items} settings={record(settingsQuery.data)} serviceIds={serviceIds} />
        </section></div>}
      {!formOpen && <><div className="mb-5 grid gap-3 md:grid-cols-2 lg:grid-cols-4"><Field label="Search"><input className="input-control" placeholder="Name, patient ID, phone or diagnosis" value={searchPrescription} onChange={(event) => setSearchPrescription(event.target.value)} /></Field><Field label="Patient"><Select value={filterPatientId} onChange={setFilterPatientId}><option value="">All patients</option>{rows(patientsQuery.data).map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {text(patient.name)}</option>)}</Select></Field><Field label="From date"><input className="input-control" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></Field><Field label="To date"><input className="input-control" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></Field></div>
            {prescriptionsQuery.isLoading ? <LoadingBlock /> : prescriptionsQuery.isError ? <ErrorNotice error={prescriptionsQuery.error} fallback="Prescriptions could not be loaded." /> : prescriptions.length === 0 ? <EmptyState title={prescriptionListType === "handwritten" ? "No handwritten Rx found" : "No prescriptions found"} detail="Saved prescriptions appear here." /> : <>
              <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Patient</th><th>Type</th><th>Diagnosis</th><th>Follow-up</th><th>Version</th><th>Actions</th></tr></thead><tbody>{prescriptionPageData.items.map((prescription) => {
            const patient = record(prescription.patientId);
            const billed = Boolean(prescription.isBilled) || number(prescription.billingRevision) > 0;
             return <tr key={text(prescription._id)}><td>{displayDate(prescription.createdLocalDate)}</td><td className="font-semibold">{text(patient.name, "Patient")} <DemoTag value={prescription.isDemo || patient.isDemo} /></td><td>{Boolean(prescription.hasHandwriting) ? <span className="rounded-full bg-[#edf4ef] px-2 py-1 text-xs font-semibold text-primary">Handwritten Rx</span> : "Prescription"}</td><td>{text(prescription.diagnosis) || "—"}</td><td>{displayDate(prescription.followUpDate)}</td><td>{number(prescription.version, 1)}</td><td><div className="flex flex-wrap gap-2"><Button type="button" disabled={Boolean(loadingPrescriptionId)} onClick={() => void openPrescription(prescription, "view")}>{loadingPrescriptionId === text(prescription._id) ? "Loading…" : "View"}</Button><Button type="button" disabled={Boolean(loadingPrescriptionId) || billed} title={billed ? "Billed prescriptions are read-only" : undefined} onClick={() => void openPrescription(prescription, "edit")}>Edit</Button><Button type="button" disabled={Boolean(loadingPrescriptionId)} onClick={() => void openPrescription(prescription, "print")}><Printer size={15} />Print</Button></div></td></tr>;
           })}</tbody></table></div>
              <Pagination total={prescriptions.length} page={prescriptionPageData.page} onPageChange={setPrescriptionPage} id="prescriptions" label="Prescriptions" />
            </>}</>}
      {viewedPrescription && <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={(event) => { if (event.target === event.currentTarget) setViewedPrescription(null); }}>
         <section role="dialog" aria-modal="true" aria-labelledby="prescription-view-title" className="my-6 w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl">
           <div className="flex items-start justify-between gap-3"><div><h2 id="prescription-view-title" className="text-xl font-semibold">{Boolean(viewedPrescription.isHandwrittenOnly) ? "Handwritten Rx" : "Prescription details"}</h2><p className="mt-1 text-sm text-muted-foreground">{text(record(viewedPrescription.patientId).name, "Patient")} · {displayDate(viewedPrescription.createdLocalDate)} · Version {number(viewedPrescription.version, 1)}</p></div><button type="button" className="icon-button text-xl" aria-label="Close" onClick={() => setViewedPrescription(null)}>×</button></div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">{[["Complaints", viewedPrescription.complaints], ["Findings", viewedPrescription.findings], ["Diagnosis", viewedPrescription.diagnosis], ["Advice", viewedPrescription.advice], ["Follow-up", displayDate(viewedPrescription.followUpDate)]].map(([label, value]) => <div key={String(label)}><p className="text-xs font-semibold uppercase text-muted-foreground">{String(label)}</p><p className="mt-1 whitespace-pre-wrap text-sm">{text(value) || "—"}</p></div>)}</div>
          {Array.isArray(viewedPrescription.serviceIds) && viewedPrescription.serviceIds.length > 0 && <div className="mt-6"><h3 className="text-base font-semibold">Consultation and procedures</h3><p className="mt-2 text-sm">{viewedPrescription.serviceIds.map((id) => { const service = (Array.isArray(record(settingsQuery.data).services) ? record(settingsQuery.data).services as unknown[] : []).map(record).find((entry) => text(entry.id) === text(id)); return service ? text(service.name) : "Unavailable service"; }).join(" · ")}</p></div>}
           {viewedHandwritingPages.length > 0 && <section className="mt-6" data-testid="view-handwritten-pages">
             <h3 className="mb-2 text-base font-semibold">Handwritten prescription · {viewedHandwritingPages.length} page{viewedHandwritingPages.length === 1 ? "" : "s"}</h3>
             <div className="space-y-4">{viewedHandwritingPages.map((page, index) => <div key={index} className="overflow-hidden rounded border border-border">
               <p className="bg-[#f7f8f5] px-3 py-2 text-xs font-semibold text-muted-foreground">Page {index + 1} of {viewedHandwritingPages.length}</p>
               {page.length ? <HandwritingPreview strokes={page} /> : <div className="aspect-[1000/1414] bg-white" aria-label="Blank handwritten prescription page" />}
             </div>)}</div>
           </section>}
          <h3 className="mt-6 text-base font-semibold">Medicines</h3><div className="mt-2 space-y-2">{(Array.isArray(viewedPrescription.items) ? viewedPrescription.items as ApiRow[] : []).map((item, index) => <div key={index} className="border-b border-border py-2 text-sm"><strong>{text(item.medicineName)}</strong><p className="mt-1 text-muted-foreground">{[text(item.dose), text(item.frequency), text(item.timing), text(item.duration), `Qty ${number(item.quantity)}`, text(item.instructions)].filter(Boolean).join(" · ")}</p></div>)}</div>
          {Boolean(viewedPrescription.isBilled) && <div className="mt-5"><Notice type="warning">This prescription has been billed and is read-only.</Notice></div>}
           <div className="mt-6 flex flex-wrap gap-2"><Button type="button" disabled={Boolean(viewedPrescription.isBilled)} title={Boolean(viewedPrescription.isBilled) ? "Billed prescriptions are read-only" : undefined} onClick={() => void openPrescription(viewedPrescription, "edit")}>Edit</Button>{viewedHandwritingPages.length > 0 && <Link className="button-secondary" href={`/handwritten-prescriptions?prescriptionId=${encodeURIComponent(text(viewedPrescription._id))}`}>{Boolean(viewedPrescription.isBilled) ? "View handwriting" : "Edit handwriting"}</Link>}<Button type="button" onClick={() => printPrescription(viewedPrescription)}><Printer size={15} />Print</Button><Button type="button" onClick={() => setViewedPrescription(null)}>Close</Button></div>
        </section>
      </div>}
      {selectedPrescription && <PrintPortal paperSize={text(record(record(settingsQuery.data).printPreferences).prescriptionPaper, "A4")}><div className="print-only prescription-paper rx-prescription">
        <header className="rx-letterhead">
          <div className="rx-brand">
            <img src={skinVedaLogo} alt="SkinVeda clinic logo" className="rx-clinic-logo" />
            <div className="rx-clinic-details">
              <h1>{text(printClinic.name, "SkinVeda Skin, Hair and Laser Clinic")}</h1>
              {text(printClinic.address) && <p>{text(printClinic.address)}</p>}
              {text(printClinic.phone) && <p>Phone: {text(printClinic.phone)}</p>}
            </div>
          </div>
          <div className="rx-doctor-details">
            <span className="rx-overline">Prescribing doctor</span>
            <strong>{text(printDoctor.name)}</strong>
            {text(printDoctor.qualification) && <span>{text(printDoctor.qualification)}</span>}
            {text(printDoctor.registrationNumber) && <span>Reg. No. {text(printDoctor.registrationNumber)}</span>}
          </div>
        </header>

        <div className="rx-title-row">
          <div><span className="rx-overline">Clinical record</span><h2>Prescription</h2></div>
          <div className="rx-date-block"><span>Prescription date</span><strong>{displayDate(selectedPrescription.createdLocalDate)}</strong></div>
        </div>

        <section className="rx-section rx-patient-section">
          <h3>Patient information</h3>
          <div className="rx-patient-grid">
            <div className="rx-patient-name"><span>Patient name</span><strong>{text(printPatient.name, "Patient")}</strong></div>
            <div><span>Patient ID</span><strong>{text(printPatient.patientId, "—")}</strong></div>
            {typeof printPatient.age === "number" && <div><span>Age</span><strong>{printPatient.age} years</strong></div>}
            {text(printPatient.gender) && <div><span>Gender</span><strong>{text(printPatient.gender)}</strong></div>}
            {text(printPatient.phone) && <div><span>Phone</span><strong>{text(printPatient.phone)}</strong></div>}
          </div>
          {printAllergies.length > 0 && <p className="rx-allergy-note"><strong>Known allergies:</strong> {printAllergies.join(", ")}</p>}
        </section>

        {(Boolean(selectedPrescription.complaints) || Boolean(selectedPrescription.findings) || Boolean(selectedPrescription.diagnosis) || printVitals.length > 0 || printServices.length > 0 || Boolean(selectedPrescription.procedures) || Boolean(selectedPrescription.investigations)) && (
          <section className="rx-section">
            <h3>Consultation and assessment</h3>
            <div className="rx-clinical-grid">
              {Boolean(selectedPrescription.complaints) && <div className="rx-detail"><span>Chief complaints</span><p>{text(selectedPrescription.complaints)}</p></div>}
              {Boolean(selectedPrescription.findings) && <div className="rx-detail"><span>Examination findings</span><p>{text(selectedPrescription.findings)}</p></div>}
              {Boolean(selectedPrescription.diagnosis) && <div className="rx-detail"><span>Diagnosis</span><p>{text(selectedPrescription.diagnosis)}</p></div>}
              {printVitals.length > 0 && <div className="rx-detail"><span>Vitals</span><p>{printVitals.map(([key, value]) => `${key.replace(/([A-Z])/g, " $1")}: ${text(value)}`).join(" · ")}</p></div>}
              {printServices.length > 0 && <div className="rx-detail"><span>Consultation and selected services</span><p>{printServices.map((service) => text(service.name)).join(" · ")}</p></div>}
              {Boolean(selectedPrescription.procedures) && <div className="rx-detail"><span>Procedures</span><p>{text(selectedPrescription.procedures)}</p></div>}
              {Boolean(selectedPrescription.investigations) && <div className="rx-detail"><span>Investigations</span><p>{text(selectedPrescription.investigations)}</p></div>}
            </div>
          </section>
        )}

        <section className="rx-section rx-medicine-section">
          <div className="rx-section-title"><span className="rx-rx-mark">Rx</span><div><span className="rx-overline">Treatment plan</span><h3>Medicines</h3></div></div>
          {Array.isArray(selectedPrescription.items) && selectedPrescription.items.length > 0 ? (
            <table className="rx-medicine-table">
              <thead><tr><th>Medicine</th><th>Dose and instructions</th><th>Frequency and timing</th><th>Duration</th><th>Qty</th></tr></thead>
              <tbody>{(selectedPrescription.items as unknown[]).map((value: unknown, index: number) => {
                const item = record(value);
                return <tr key={index}>
                  <td><strong>{text(item.medicineName, "Medicine")}</strong></td>
                  <td>{text(item.dose) || "—"}{text(item.instructions) && <small>{text(item.instructions)}</small>}</td>
                  <td>{[text(item.frequency), text(item.timing)].filter(Boolean).join(" · ") || "—"}</td>
                  <td>{text(item.duration) || "—"}</td>
                  <td className="rx-quantity">{number(item.quantity)}</td>
                </tr>;
              })}</tbody>
            </table>
          ) : <p className="rx-empty-medicines">No typed medicines were recorded.</p>}
        </section>

        {(Boolean(selectedPrescription.advice) || Boolean(selectedPrescription.followUpDate)) && (
          <section className="rx-advice-section">
            {Boolean(selectedPrescription.advice) && <div className="rx-detail"><span>Advice and care instructions</span><p>{text(selectedPrescription.advice)}</p></div>}
            {Boolean(selectedPrescription.followUpDate) && <div className="rx-follow-up"><span>Next follow-up</span><strong>{displayDate(selectedPrescription.followUpDate)}</strong></div>}
          </section>
        )}

        {selectedHandwritingPages.map((page, index) => (
          <section key={index} className="rx-section rx-handwriting-section handwriting-print-page" style={{ breakAfter: index < selectedHandwritingPages.length - 1 ? "page" : "auto" }}>
            <h3>Handwritten prescription · Page {index + 1} of {selectedHandwritingPages.length}</h3>
            {page.length ? <HandwritingPreview strokes={page} className="handwriting-print" /> : <div className="handwriting-print aspect-[1000/1414] bg-white" />}
          </section>
        ))}

        <footer className="rx-signature">
          <div className="rx-signature-line" />
          <strong>{text(printDoctor.name, "Prescribing doctor")}</strong>
          <span>Doctor’s signature and clinic stamp</span>
        </footer>
        <p className="rx-document-footer">{text(printClinic.name, "SkinVeda Skin, Hair and Laser Clinic")} · Patient copy</p>
      </div></PrintPortal>}
    </>,
  );
}


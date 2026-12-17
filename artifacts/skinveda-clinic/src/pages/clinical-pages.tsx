import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { DateRange } from "react-day-picker";
import {
  useDeleteAppointment,
  useDeletePatient,
  getPrescription,
  useGetAdminSession,
  useCreateAppointment,
  useCreatePatient,
  useCreatePrescription,
  useGetClinicSettings,
  useGetPatient,
  useGetPatientHistory,
  useListAppointments,
  useListFollowups,
  useListMedicines,
  useListPatients,
  useListPrescriptions,
  useUpdateAppointment,
  useUpdateAppointmentStatus,
  useUpdatePatient,
  useUpdatePrescription,
} from "@workspace/api-client-react";
import { Calendar as CalendarPicker } from "../components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import type {
  AppointmentInput,
  AppointmentStatusInput,
  PatientInput,
  PrescriptionInput,
  HandwritingStroke,
} from "@workspace/api-client-react";
import { CalendarDays, ClipboardPlus, History, Plus, Printer, Search, ShieldAlert, UserPlus } from "lucide-react";
import skinVedaLogo from "@assets/image_1796997899164.png";
import repeatPrescriptionIcon from "@assets/repeat_1797387024025.png";
import previousPrescriptionIcon from "@assets/back-arrow_1797387068471.png";
import { ConfirmationDialog } from "../components/confirmation-dialog";
import { Pagination, paginate } from "../components/pagination";
import { BackButton } from "../components/back-button";
import { RouteLink as Link } from "../components/route-link";
import { emptyRxItem, PrescriptionMedicineEditor, type RxItemDraft } from "../components/prescription-medicine-editor";
import { PrescriptionAreaTabs } from "../components/prescription-area-tabs";
import { PatientHistory } from "../components/patient-history";
import { PrintPortal } from "../components/print-portal";
import { HandwritingPreview } from "../components/prescription-handwriting";
import { ClinicServiceSelector, displayServiceName } from "../components/clinic-service-selector";
import { ClinicDropdown } from "../components/clinic-dropdown";
import {
  currentAppRouteWithQuery,
  getCurrentAppRoute,
  getReturnRoute,
  hasSafeReturnRoute,
  replaceCurrentQueryState,
  routeWithQuery,
  routeWithSource,
} from "../lib/navigation";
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

function localIndianPhone(value: unknown): string {
  const raw = text(value).trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 10) return digits;
  return raw;
}

function storedIndianPhone(value: string): string {
  const local = localIndianPhone(value);
  return /^\d{10}$/.test(local) ? `+91${local}` : value.trim();
}

function displayIndianPhone(value: unknown): string {
  const raw = text(value).trim();
  const digits = raw.replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 10 ? digits : "";
  return local ? `+91 ${local.slice(0, 5)} ${local.slice(5)}` : raw;
}

function parseFilterDate(value: string): Date | undefined {
  const [year, month, day] = value.split("-").map(Number);
  return year && month && day ? new Date(year, month - 1, day, 12) : undefined;
}

function filterDateValue(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function filterDateLabel(value: string): string {
  const date = parseFilterDate(value);
  return date ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date) : "";
}

const PATIENTS_PER_PAGE = 25;
const APPOINTMENTS_PER_PAGE = 25;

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

function normalizeBulletPoints(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*•\s*/, "").trim())
    .filter(Boolean)
    .map((line) => `• ${line}`)
    .join("\n");
}

function PrescriptionBulletTextarea({
  value,
  onChange,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function updateAndPlaceCaret(nextValue: string, caretPosition: number) {
    onChange(nextValue);
    requestAnimationFrame(() => textareaRef.current?.setSelectionRange(caretPosition, caretPosition));
  }

  function handleFocus() {
    if (value.trim()) return;
    updateAndPlaceCaret("• ", 2);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;

    const textarea = event.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    if (event.key === "Backspace" && start === end) {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      if (start === lineStart + 2 && value.slice(lineStart, start) === "• ") {
        event.preventDefault();
        const removeStart = lineStart > 0 ? lineStart - 1 : lineStart;
        updateAndPlaceCaret(value.slice(0, removeStart) + value.slice(end), removeStart);
      }
      return;
    }

    if (event.key !== "Enter" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;

    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const lineBeforeCaret = value.slice(lineStart, start);
    const lineAfterCaret = value.slice(end).split("\n", 1)[0];
    if (start === end && lineBeforeCaret.trim() === "•" && !lineAfterCaret.trim()) {
      event.preventDefault();
      const removeStart = lineStart > 0 ? lineStart - 1 : lineStart;
      updateAndPlaceCaret(value.slice(0, removeStart) + value.slice(end), removeStart);
      return;
    }

    event.preventDefault();
    const insertion = "\n• ";
    updateAndPlaceCaret(value.slice(0, start) + insertion + value.slice(end), start + insertion.length);
  }

  return <textarea
    {...props}
    ref={textareaRef}
    value={value}
    onChange={(event) => onChange(event.target.value)}
    onFocus={handleFocus}
    onKeyDown={handleKeyDown}
  />;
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
    phone: localIndianPhone(patient.phone),
    gender: (text(patient.gender) || null) as PatientInput["gender"],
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
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get("q") ?? "");
  const [gender, setGender] = useState(() => new URLSearchParams(window.location.search).get("gender") ?? "");
  const [registeredFrom, setRegisteredFrom] = useState(() => new URLSearchParams(window.location.search).get("registeredFrom") ?? "");
  const [registeredTo, setRegisteredTo] = useState(() => new URLSearchParams(window.location.search).get("registeredTo") ?? "");
  const [patientPage, setPatientPage] = useState(() => {
    const page = Number(new URLSearchParams(window.location.search).get("page"));
    return Number.isInteger(page) && page > 0 ? page : 1;
  });
  const [dateRangeOpen, setDateRangeOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const searchDigits = search.replace(/\D/g, "");
  const patientSearch = searchDigits.length === 12 && searchDigits.startsWith("91") ? searchDigits.slice(2) : search;
  const patientsQuery = useListPatients({
    q: patientSearch, gender: gender || undefined,
    registeredFrom: registeredFrom || undefined, registeredTo: registeredTo || undefined,
  });
  const deletePatient = useDeletePatient();
  const patientRows = rows(patientsQuery.data);
  const patientPageData = paginate(patientRows, patientPage, PATIENTS_PER_PAGE);
  const fromDate = parseFilterDate(registeredFrom);
  const toDate = parseFilterDate(registeredTo);
  const selectedDateRange: DateRange | undefined = fromDate ? { from: fromDate, to: toDate } : undefined;
  const dateRangeLabel = registeredFrom && registeredTo
    ? `${filterDateLabel(registeredFrom)} – ${filterDateLabel(registeredTo)}`
    : registeredFrom ? `${filterDateLabel(registeredFrom)} – choose end date`
      : registeredTo ? `Through ${filterDateLabel(registeredTo)}` : "Choose a date range";
  const hasRegistrationFilters = Boolean(gender || registeredFrom || registeredTo);
  const directoryRoute = currentAppRouteWithQuery({
    q: search,
    gender,
    minAge: null,
    maxAge: null,
    registeredFrom,
    registeredTo,
    page: patientPageData.page,
  });

  useEffect(() => {
    replaceCurrentQueryState({ q: search, gender, minAge: null, maxAge: null, registeredFrom, registeredTo, page: patientPage > 1 ? patientPage : null });
  }, [gender, patientPage, registeredFrom, registeredTo, search]);
  useEffect(() => {
    if (patientsQuery.data !== undefined && patientPageData.page !== patientPage) {
      setPatientPage(patientPageData.page);
    }
  }, [patientPage, patientPageData.page, patientsQuery.data]);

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
    <div className="patient-directory-page">
      <div className="patient-directory-toolbar mb-6">
        <div className="patient-directory-search">
          <Search size={20} aria-hidden="true" />
          <input
            aria-label="Search patients"
            placeholder="Search by patient ID, name or phone number"
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPatientPage(1); }}
          />
        </div>
        <div className="patient-directory-filters">
          <Field label="Gender" className="patient-directory-gender">
            <Select className="patient-directory-control" value={gender} onChange={(value) => { setGender(value); setPatientPage(1); }}>
              <option value="">All genders</option><option>Female</option><option>Male</option><option>Other</option>
            </Select>
          </Field>
          <Field label="Registration dates" className="patient-directory-date-filter">
            <Popover open={dateRangeOpen} onOpenChange={setDateRangeOpen}>
              <PopoverTrigger asChild>
                <button type="button" className="patient-directory-date-trigger" aria-label={`Registration date range: ${dateRangeLabel}`} aria-expanded={dateRangeOpen}>
                  <CalendarDays size={19} aria-hidden="true" />
                  <span>{dateRangeLabel}</span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" side="bottom" sideOffset={8} collisionPadding={12} className="patient-date-range-popover">
                <CalendarPicker
                  className="patient-date-range-calendar"
                  mode="range"
                  selected={selectedDateRange}
                  defaultMonth={fromDate ?? new Date()}
                  numberOfMonths={1}
                  onSelect={(range) => {
                    setRegisteredFrom(range?.from ? filterDateValue(range.from) : "");
                    setRegisteredTo(range?.to ? filterDateValue(range.to) : "");
                    setPatientPage(1);
                    if (range?.from && range.to) setDateRangeOpen(false);
                  }}
                />
              </PopoverContent>
            </Popover>
          </Field>
          {hasRegistrationFilters && <button type="button" className="patient-directory-clear" onClick={() => { setGender(""); setRegisteredFrom(""); setRegisteredTo(""); setPatientPage(1); }}>
            Clear filters
          </button>}
        </div>
      </div>
      {patientsQuery.isLoading ? <LoadingBlock /> : patientsQuery.isError ? <ErrorNotice error={patientsQuery.error} fallback="Patients could not be loaded." /> : patientRows.length === 0 ? <EmptyState title="No matching patients" detail="Register a new patient or adjust the search." /> : (
        <>
        <div className="table-scroll patient-directory-table-wrap"><table className="data-table patient-directory-table"><thead><tr><th>Patient ID</th><th>Name</th><th>Number</th><th>Gender</th><th>Actions</th></tr></thead><tbody>
          {patientPageData.items.map((patient) => <tr key={text(patient._id)}>
            <td>{text(patient.patientId)}</td><td><Link href={routeWithSource(`/patients/${text(patient._id)}`, directoryRoute)} className="font-semibold hover:text-primary">{text(patient.name)}</Link> <DemoTag value={patient.isDemo} /></td>
            <td>{displayIndianPhone(patient.phone)}</td><td>{text(patient.gender)}</td>
            <td><div className="flex items-center gap-2">{[["view", routeWithSource(`/patients/${text(patient._id)}`, directoryRoute), "View"], ["edit", routeWithSource(`/patients/${text(patient._id)}/edit`, directoryRoute), "Edit"]].map(([icon, href, label]) => <Link key={icon} href={href!} className="icon-button" aria-label={`${label} ${text(patient.name)}`} title={label}><img src={`${import.meta.env.BASE_URL}icons/patient-${icon}.png`} className="h-5 w-5 object-contain" alt="" /></Link>)}<button type="button" className="icon-button" aria-label={`Delete ${text(patient.name)}`} title="Delete" disabled={deletePatient.isPending} onClick={() => removePatient(text(patient._id), text(patient.name))}><img src={`${import.meta.env.BASE_URL}icons/patient-delete.png`} className="h-5 w-5 object-contain" alt="" /></button></div></td>
          </tr>)}
        </tbody></table></div>
        <Pagination total={patientRows.length} page={patientPageData.page} onPageChange={setPatientPage} id="patients" label="Patients" pageSize={PATIENTS_PER_PAGE} />
        </>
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
    </div>,
  );
}

export function PatientFormPage({ id }: { id?: string }) {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [draft, setDraft] = useState<PatientInput>(blankPatient());
  const [loadedId, setLoadedId] = useState("");
  const [formError, setFormError] = useState("");
  const patientQuery = useGetPatient(id ?? "", { query: { enabled: Boolean(id), staleTime: 0, refetchOnWindowFocus: true } });
  const phoneLookupQuery = useListPatients(
    { q: draft.phone },
    { query: { enabled: !id && /^\d{10}$/.test(draft.phone) } },
  );
  const createPatient = useCreatePatient();
  const updatePatient = useUpdatePatient();
  const matchedPatient = useMemo(() => {
    if (id || !/^\d{10}$/.test(draft.phone)) return null;
    const digits = (value: unknown) => text(value).replace(/\D/g, "");
    return rows(phoneLookupQuery.data).find((patient) => digits(patient.phone).slice(-10) === draft.phone) ?? null;
  }, [draft.phone, id, phoneLookupQuery.data]);

  if (id && patientQuery.data && loadedId !== id) {
    setLoadedId(id);
    setDraft(patientDraftFrom(record(patientQuery.data)));
  }

  function setField<K extends keyof PatientInput>(key: K, value: PatientInput[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  useEffect(() => {
    if (!matchedPatient) return;
    setDraft((current) => ({
      ...current,
      name: text(matchedPatient.name),
      phone: current.phone,
      gender: (text(matchedPatient.gender) || null) as PatientInput["gender"],
      notes: text(matchedPatient.notes),
    }));
  }, [matchedPatient]);
  function savePatient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    if (!draft.name.trim() || !draft.phone.trim()) return setFormError("Enter the patient name and phone number.");
    const storedPhone = text(record(patientQuery.data).phone).trim();
    const localPhone = localIndianPhone(draft.phone);
    const phoneUnchanged = Boolean(id && (draft.phone.trim() === storedPhone || localPhone === localIndianPhone(storedPhone)));
    if (!/^\d{10}$/.test(localPhone) && !phoneUnchanged) {
      return setFormError("Enter a valid 10-digit phone number.");
    }
    if (!id && matchedPatient) {
      setLocation(routeWithSource(`/patients/${text(matchedPatient._id)}`, getReturnRoute(window.location.search, "/patients")));
      return;
    }
    const mutation = id ? updatePatient : createPatient;
    const patientData: PatientInput = id
      ? { ...draft, phone: storedIndianPhone(draft.phone), dob: draft.dob || null }
      : { name: draft.name.trim(), phone: storedIndianPhone(draft.phone), gender: draft.gender, notes: draft.notes };
    const variables = id ? { id, data: patientData } : { data: patientData };
    mutation.mutate(variables as never, {
      onSuccess: (result) => {
        const response = record(result);
        const savedPatient = record(response.patient ?? result);
        void queryClient.invalidateQueries({ queryKey: ["listPatients"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/patients"] });
        setLocation(id
          ? getReturnRoute(window.location.search, "/patients")
          : routeWithSource(`/patients/${text(savedPatient._id) || ""}`, getReturnRoute(window.location.search, "/patients")));
      },
      onError: (error) => setFormError(errorMessage(error, "Patient details could not be saved.")),
    });
  }

  return pageFrame(
    <>
      <PageTitle title={id ? "Edit patient" : "Register new patient"} />
      {id && patientQuery.isLoading ? <LoadingBlock /> : (
        <form onSubmit={savePatient} className="patient-editor-form space-y-5">
          <div className="patient-editor-fields grid gap-5 md:grid-cols-2">
            <Field label="Full name"><input className="input-control !rounded-none" autoComplete="name" value={draft.name} onChange={(event) => setField("name", event.target.value)} required /></Field>
            <Field label="Phone number">
              <div className="patient-phone-input">
                <span className="patient-phone-prefix">+91</span>
                <input className="input-control patient-phone-input-control" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} pattern="[0-9]{10}" placeholder="98765 43210" aria-label="10-digit phone number" value={draft.phone} onChange={(event) => setField("phone", event.target.value.replace(/\D/g, "").slice(0, 10))} required />
              </div>
            </Field>
            <Field label="Gender"><Select value={draft.gender ?? ""} onChange={(value) => setField("gender", (value || null) as PatientInput["gender"])}><option value="">Not recorded</option><option>Female</option><option>Male</option><option>Other</option></Select></Field>
            <Field label="Notes"><textarea className="input-control min-h-10 !rounded-none py-2" value={draft.notes} onChange={(event) => setField("notes", event.target.value)} rows={2} /></Field>
          </div>
          {!id && phoneLookupQuery.isFetching && <p role="status" className="text-sm text-muted-foreground">Checking for an existing patient…</p>}
          {!id && phoneLookupQuery.isError && <div className="space-y-2"><ErrorNotice error={phoneLookupQuery.error} fallback="Could not check for an existing patient. Try again before registering." /><Button type="button" onClick={() => void phoneLookupQuery.refetch()}>Retry phone check</Button></div>}
          {!id && matchedPatient && <Notice type="warning">Existing patient found. Their name, gender, and notes were filled in. Open their record to make changes.</Notice>}
          {formError && <ErrorNotice error={formError} fallback="Review the patient details." />}
          <div className="patient-editor-actions flex flex-wrap gap-3 pt-2">
            <Button type="submit" variant="primary" disabled={createPatient.isPending || updatePatient.isPending || (!id && phoneLookupQuery.isError)}><UserPlus size={18} />{id ? "Save patient" : matchedPatient ? "Open existing patient" : "Register patient"}</Button>
          </div>
        </form>
      )}
    </>,
  );
}

export function PatientRecordPage({ id }: { id: string }) {
  const sessionQuery = useGetAdminSession();
  const patientQuery = useGetPatient(id, { query: { staleTime: 0, refetchOnWindowFocus: true } });
  const historyQuery = useGetPatientHistory(id);
  const activePatient = record(patientQuery.data);

  return pageFrame(
    <>
      <PageTitle title={text(activePatient.name, "Patient record")} action={<Link href={routeWithSource(`/patients/${id}/edit`, getCurrentAppRoute())} className="button-primary">Edit patient</Link>} />
      {patientQuery.isLoading ? <LoadingBlock /> : patientQuery.isError ? <ErrorNotice error={patientQuery.error} fallback="The patient could not be opened." /> : (
        <div className="space-y-6">
          <section className="rounded-xl border border-border bg-white p-5 shadow-sm md:p-7" aria-label="Patient registration details">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
              <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[.12em] text-muted-foreground">Patient record</p><p className="mt-1 break-all text-sm font-semibold text-foreground">{text(activePatient.patientId, "ID unavailable")}</p></div>
              <DemoTag value={activePatient.isDemo} />
            </div>
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-lg border border-border bg-slate-50/70 p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Phone number</dt><dd className="mt-2 break-all text-sm font-medium">{displayIndianPhone(activePatient.phone) || "Not recorded"}</dd></div>
              <div className="rounded-lg border border-border bg-slate-50/70 p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Gender</dt><dd className="mt-2 text-sm font-medium">{text(activePatient.gender, "Not recorded")}</dd></div>
              <div className="rounded-lg border border-border bg-slate-50/70 p-4 sm:col-span-2"><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Registered on</dt><dd className="mt-2 text-sm font-medium">{text(activePatient.createdAt) ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(text(activePatient.createdAt))) : "Not available"}</dd></div>
            </dl>
            <div className="mt-4 rounded-lg border border-border p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Registration notes</h2>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{text(activePatient.notes) || "No notes recorded."}</p>
            </div>
          </section>
          <div className="border-t border-border pt-6">
            <div className="mb-4 flex flex-wrap items-center gap-2"><History size={18} className="text-primary" /><h2 className="text-lg font-semibold">Visit history</h2>{sessionQuery.data?.role === "admin" && <Link href={routeWithSource(`/prescriptions?patientId=${encodeURIComponent(id)}`, getCurrentAppRoute())} className="button-secondary ml-auto">View prescriptions</Link>}</div>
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
  const [date, setDate] = useState(() => new URLSearchParams(window.location.search).get("date") || todayString());
  const [view, setView] = useState<"day" | "week" | "month">(() => {
    const initial = new URLSearchParams(window.location.search).get("view");
    return initial === "week" || initial === "month" ? initial : "day";
  });
  const [appointmentPage, setAppointmentPage] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("page")) || 1));
  const [followupPage, setFollowupPage] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("followupPage")) || 1));
  const [appointmentSearch, setAppointmentSearch] = useState(() => new URLSearchParams(window.location.search).get("appointmentSearch") ?? "");
  const [followupSearch, setFollowupSearch] = useState(() => new URLSearchParams(window.location.search).get("followupSearch") ?? "");
  const [section, setSection] = useState<"schedule" | "followups">(() => new URLSearchParams(window.location.search).get("section") === "followups" ? "followups" : "schedule");
  const [formOpen, setFormOpen] = useState(false);
  const [patientPhone, setPatientPhone] = useState("");
  const [patientName, setPatientName] = useState("");
  const [patientGender, setPatientGender] = useState<PatientInput["gender"]>(null);
  const [form, setForm] = useState<AppointmentInput>({ ...blankAppointment(), isWalkIn: false });
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [statusError, setStatusError] = useState("");
  const [cancellationTarget, setCancellationTarget] = useState<{ id: string; patientName: string } | null>(null);
  const [pendingDeleteAppointment, setPendingDeleteAppointment] = useState<{ id: string; patientName: string; date: string; time: string } | null>(null);
  const [deleteAppointmentError, setDeleteAppointmentError] = useState("");
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancellationReasonError, setCancellationReasonError] = useState("");
  const [followupDate, setFollowupDate] = useState(() => new URLSearchParams(window.location.search).get("followupDate") || todayString());
  const [followupView, setFollowupView] = useState<"day" | "week" | "month">(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("followupView") || params.get("range");
    return initial === "day" || initial === "week" ? initial : "month";
  });
  const appointmentFilterKey = useRef(`${date}|${view}`);
  const followupFilterKey = useRef(`${followupDate}|${followupView}`);
  const followupMonthStart = `${followupDate.slice(0, 7)}-01`;
  const nextMonth = new Date(`${followupMonthStart}T12:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  nextMonth.setUTCDate(0);
  const followupRange = followupView === "month"
    ? { from: followupMonthStart, to: nextMonth.toISOString().slice(0, 10) }
    : dateRange(followupDate, followupView === "week" ? 7 : 1);
  const followupCalendarRange = followupView === "month"
    ? dateRange(dateRange(followupMonthStart, 7).from, 42)
    : followupRange;
  const monthStart = `${date.slice(0, 7)}-01`;
  const gridStart = dateRange(monthStart, 7).from;
  const range = view === "month" ? dateRange(gridStart, 42) : dateRange(date, view === "day" ? 1 : 7);
  const appointmentSourceRoute = currentAppRouteWithQuery({
    date,
    view,
    page: appointmentPage,
    appointmentSearch,
    section,
    followupDate,
    followupView,
    followupPage,
    followupSearch,
    range: null,
  });
  const appointmentsQuery = useListAppointments(range);
  const patientsQuery = useListPatients({});
  const followupsQuery = useListFollowups(followupRange);
  const createAppointment = useCreateAppointment();
  const createPatient = useCreatePatient();
  const updatePatient = useUpdatePatient();
  const updateAppointment = useUpdateAppointment();
  const deleteAppointment = useDeleteAppointment();
  const updateStatus = useUpdateAppointmentStatus();
  const activePatients = rows(patientsQuery.data).filter((patient) => patient.archived !== true);
  const matchedAppointmentPatient = useMemo(() => {
    if (!/^\d{10}$/.test(patientPhone)) return null;
    const digits = (value: unknown) => text(value).replace(/\D/g, "");
    return activePatients.find((patient) => digits(patient.phone).slice(-10) === patientPhone) ?? null;
  }, [patientsQuery.data, patientPhone]);
  const appointmentRows = rows(appointmentsQuery.data);
  const appointmentFilteredRows = appointmentRows.filter((appointment) => {
    const patient = record(appointment.patientId);
    const query = appointmentSearch.trim().toLowerCase();
    return !query || [
      patient.name,
      patient.phone,
      appointment.type,
      appointment.note,
      appointment.status,
      appointment.date,
      appointment.slot,
    ].some((value) => text(value).toLowerCase().includes(query));
  });
  const appointmentPageData = paginate(appointmentFilteredRows, appointmentPage, APPOINTMENTS_PER_PAGE);
  const followupRows = rows(followupsQuery.data);
  const followupFilteredRows = followupRows.filter((followup) => {
    const patient = record(followup.patientId);
    const query = followupSearch.trim().toLowerCase();
    return !query || [patient.name, patient.phone, followup.followUpDate]
      .some((value) => text(value).toLowerCase().includes(query));
  });
  const followupPageData = paginate(followupFilteredRows, followupPage, APPOINTMENTS_PER_PAGE);

  useEffect(() => {
    const key = `${date}|${view}`;
    if (appointmentFilterKey.current === key) return;
    appointmentFilterKey.current = key;
    setAppointmentPage(1);
  }, [date, view]);
  useEffect(() => {
    const key = `${followupDate}|${followupView}`;
    if (followupFilterKey.current === key) return;
    followupFilterKey.current = key;
    setFollowupPage(1);
  }, [followupDate, followupView]);
  useEffect(() => {
    replaceCurrentQueryState({
      date,
      view,
      page: appointmentPage,
      appointmentSearch,
      section,
      followupDate,
      followupView,
      followupPage,
      followupSearch,
      range: null,
    });
  }, [appointmentPage, appointmentSearch, date, followupDate, followupPage, followupSearch, followupView, section, view]);
  useEffect(() => {
    if (appointmentsQuery.data !== undefined && appointmentPageData.page !== appointmentPage) setAppointmentPage(appointmentPageData.page);
  }, [appointmentPage, appointmentPageData.page, appointmentsQuery.data]);
  useEffect(() => {
    if (followupsQuery.data !== undefined && followupPageData.page !== followupPage) setFollowupPage(followupPageData.page);
  }, [followupPage, followupPageData.page, followupsQuery.data]);

  useEffect(() => {
    if (!matchedAppointmentPatient) return;
    setPatientName(text(matchedAppointmentPatient.name));
    setPatientGender((text(matchedAppointmentPatient.gender) || null) as PatientInput["gender"]);
    setForm((current) => ({ ...current, patientId: text(matchedAppointmentPatient._id) }));
  }, [matchedAppointmentPatient]);

  useEffect(() => {
    const open = () => {
      setEditingId(""); setError(""); setPatientPhone(""); setPatientName(""); setPatientGender(null);
      setForm({ ...blankAppointment(), date, isWalkIn: false }); setFormOpen(true);
    };
    window.addEventListener("skinveda:new-appointment", open);
    return () => window.removeEventListener("skinveda:new-appointment", open);
  }, [date]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("skinveda:appointment-form-state", { detail: formOpen }));
  }, [formOpen]);

  async function saveAppointment() {
    setError("");
    setSaved("");
    const submittedPhone = patientPhone;
    const submittedName = patientName.trim();
    const submittedGender = patientGender;
    if (!form.date || !form.slot) return setError("Choose an appointment date and time.");
    if (!editingId && !/^\d{10}$/.test(submittedPhone)) return setError("Enter a valid 10-digit phone number.");
    if (!editingId && !submittedName) return setError("Enter the patient name.");
    let patientId = form.patientId;
    let patientCreated = false;
    let patientUpdated = false;
    try {
      if (!editingId) {
        const refreshedPatients = await patientsQuery.refetch();
        if (refreshedPatients.isError) throw refreshedPatients.error;
        const digits = (value: unknown) => text(value).replace(/\D/g, "");
        const matched = rows(refreshedPatients.data).find((patient) => patient.archived !== true && digits(patient.phone).slice(-10) === submittedPhone);
        if (matched) {
          patientId = text(matched._id);
          const existingDraft = patientDraftFrom(matched);
          const updatedDraft: PatientInput = {
            ...existingDraft,
            dob: existingDraft.dob || null,
            name: submittedName,
            phone: storedIndianPhone(submittedPhone),
            gender: submittedGender,
          };
          if (updatedDraft.name !== existingDraft.name || updatedDraft.gender !== existingDraft.gender) {
            await updatePatient.mutateAsync({ id: patientId, data: updatedDraft });
            patientUpdated = true;
          }
        } else {
          const result = record(await createPatient.mutateAsync({ data: { name: submittedName, phone: storedIndianPhone(submittedPhone), gender: submittedGender } }));
          const patient = record(result.patient);
          patientId = text(patient._id);
          if (!patientId) throw new Error("Patient was created but could not be selected. Search the directory before trying again.");
          patientCreated = true;
          setForm((current) => ({ ...current, patientId }));
          await queryClient.invalidateQueries();
        }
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
      setError(`${errorMessage(mutationError, "Appointment could not be saved.")}${patientCreated ? " The patient was added to the directory; choose an available time and save again." : patientUpdated ? " The patient details were updated." : ""}`);
    }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveAppointment();
  }
  function reschedule(appointment: ApiRow) {
    const patient = record(appointment.patientId);
    setEditingId(text(appointment._id));
    setForm({
      patientId: text(patient._id, text(appointment.patientId)),
      date: text(appointment.date, todayString()),
      slot: text(appointment.slot) || null,
      type: (text(appointment.type) === "Laser session" ? "Procedure" : text(appointment.type, "New consultation")) as AppointmentInput["type"],
      note: text(appointment.note),
      isWalkIn: appointment.isWalkIn === true,
    });
    setPatientPhone(text(patient.phone).replace(/\D/g, "").slice(-10));
    setPatientName(text(patient.name));
    setPatientGender((text(patient.gender) || null) as PatientInput["gender"]);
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
  function requestAppointmentDelete(appointment: ApiRow) {
    const patient = record(appointment.patientId);
    setDeleteAppointmentError("");
    setPendingDeleteAppointment({
      id: text(appointment._id),
      patientName: text(patient.name, "this patient"),
      date: text(appointment.date),
      time: text(appointment.slot) || text(appointment.scheduledSlot) || (appointment.isWalkIn ? text(appointment.token, "Walk-in") : ""),
    });
  }
  function confirmDeleteAppointment() {
    if (!pendingDeleteAppointment) return;
    deleteAppointment.mutate({ id: pendingDeleteAppointment.id }, {
      onSuccess: () => {
        setPendingDeleteAppointment(null);
        setDeleteAppointmentError("");
        setSaved("Appointment deleted.");
        void queryClient.invalidateQueries();
      },
      onError: (mutationError) => setDeleteAppointmentError(errorMessage(mutationError, "Appointment could not be deleted.")),
    });
  }

  return pageFrame(
    <div className="appointment-module">
      {formOpen ? (
        <section className="space-y-5" data-testid="appointment-form-page">
          <PageTitle
            title={editingId ? "Reschedule appointment" : "New appointment"}
            detail="Patient and appointment details"
          />
          <form onSubmit={save} className="space-y-6">
            <section className="space-y-4">
              <div className="grid gap-5 md:grid-cols-2">
                <Field label="Phone number">
                  <div className="patient-phone-input">
                    <span className="patient-phone-prefix">+91</span>
                    <input className="input-control patient-phone-input-control" required type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" placeholder="98765 43210" aria-label="10-digit phone number" value={patientPhone} disabled={Boolean(editingId)} onChange={(event) => {
                      const value = event.target.value.replace(/\D/g, "").slice(0, 10);
                      setPatientPhone(value);
                      setPatientName("");
                      setPatientGender(null);
                      setForm((current) => ({ ...current, patientId: "" }));
                      setError("");
                    }} />
                  </div>
                </Field>
                <Field label="Patient name"><input className="input-control !rounded-none" required value={patientName} disabled={Boolean(editingId)} onChange={(event) => setPatientName(event.target.value)} /></Field>
                <Field label="Gender"><Select className="!rounded-none" value={patientGender ?? ""} disabled={Boolean(editingId)} onChange={(value) => setPatientGender((value || null) as PatientInput["gender"])}><option value="">Not recorded</option><option>Female</option><option>Male</option><option>Other</option></Select></Field>
              </div>
              {patientsQuery.isError && <div className="space-y-2"><ErrorNotice error={patientsQuery.error} fallback="Patients could not be loaded." /><Button type="button" onClick={() => void patientsQuery.refetch()}>Retry patient lookup</Button></div>}
              {!editingId && patientPhone.length === 10 && !matchedAppointmentPatient && <p className="text-sm text-muted-foreground">New phone number. A patient record will be added when you save this appointment.</p>}
            </section>
            <section className="space-y-4">
              <h2 className="appointment-form-section-title">Appointment details</h2>
              <div className="grid gap-5 md:grid-cols-2">
                <Field label="Appointment type"><ClinicDropdown
                  className="appointment-type-dropdown"
                  ariaLabel="Appointment type"
                  testId="appointment-type-dropdown"
                  placeholder="Choose appointment type"
                  value={form.type}
                  options={[
                    { value: "New consultation", label: "Consultation" },
                    { value: "Procedure", label: "Procedure" },
                    { value: "Follow-up", label: "Follow-up" },
                  ]}
                  onChange={(value) => setForm((current) => ({ ...current, type: value as AppointmentInput["type"] }))}
                /></Field>
                <div className="appointment-date-time-group">
                  <Field label="Date"><input className="input-control !rounded-none" type="date" required value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value, slot: null }))} /></Field>
                  <Field label="Time"><input className="input-control !rounded-none" type="time" required value={form.slot ?? ""} onChange={(event) => setForm((current) => ({ ...current, slot: event.target.value || null }))} /></Field>
                </div>
                <div className="md:col-span-2">
                  <Field label="Appointment note"><textarea className="input-control min-h-10 !rounded-none py-2" rows={2} value={form.note} onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))} /></Field>
                </div>
              </div>
            </section>
            {error && <ErrorNotice error={error} fallback="Appointment could not be saved." />}
            <div className="appointment-form-actions flex flex-wrap gap-3 border-t border-border pt-4">
              <Button type="submit" variant="primary" disabled={createPatient.isPending || updatePatient.isPending || createAppointment.isPending || updateAppointment.isPending || (!editingId && (patientsQuery.isLoading || patientsQuery.isError))}><Plus size={16} />{editingId ? "Save changes" : "Save appointment"}</Button>
              <Button type="button" onClick={() => { setEditingId(""); setError(""); setFormOpen(false); }}>Cancel</Button>
            </div>
          </form>
        </section>
      ) : (
        <>
      <div className="appointment-tabs" role="group" aria-label="Appointment sections">
        {([["schedule", "Schedule"], ["followups", "Follow-ups"]] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={section === key} className={`appointment-tab${section === key ? " is-active" : ""}`} onClick={() => setSection(key)}>{label}</button>)}
      </div>
      {section === "schedule" && <section>
        <div className="appointment-schedule-header">
          <label className="appointment-search-bar">
            <Search size={19} aria-hidden="true" />
            <input type="search" aria-label="Search appointments" placeholder="Search by patient, phone, type or note" value={appointmentSearch} onChange={(event) => { setAppointmentSearch(event.target.value); setAppointmentPage(1); }} />
          </label>
          <div className="appointment-schedule-controls">
            <input type="date" aria-label="Go to date" className="input-control appointment-date-input" value={date} onChange={(event) => { if (event.target.value) setDate(event.target.value); }} />
            <Button className="appointment-toolbar-button" type="button" onClick={() => { setView("day"); setDate(todayString()); }}><CalendarDays size={17} />Today</Button>
            <div className="appointment-view-switcher" aria-label="Calendar view">
              {(["day", "week", "month"] as const).map((option) => <Button className="appointment-toolbar-button" key={option} type="button" variant={view === option ? "primary" : "secondary"} aria-pressed={view === option} onClick={() => setView(option)}>{option[0]!.toUpperCase() + option.slice(1)}</Button>)}
            </div>
          </div>
        </div>
        {saved && <div className="mb-4"><Notice type="success">{saved}</Notice></div>}
        {statusError && <div className="mb-4"><ErrorNotice error={statusError} fallback="Status could not be changed." /></div>}
        {view !== "day" && !appointmentsQuery.isLoading && !appointmentsQuery.isError && <div className="appointment-calendar-scroll"><div className="appointment-calendar">
          <div className="appointment-calendar-weekdays">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="appointment-calendar-weekday">{day}</div>)}</div>
          <div className="appointment-calendar-days">{Array.from({ length: view === "week" ? 7 : 42 }, (_, index) => {
            const day = new Date(`${range.from}T12:00:00Z`); day.setUTCDate(day.getUTCDate() + index);
            const dayKey = day.toISOString().slice(0, 10);
            const dayAppointments = appointmentFilteredRows.filter((item) => text(item.date) === dayKey);
            return <button key={dayKey} type="button" aria-label={`${displayDate(dayKey)}, ${dayAppointments.length} appointments`} onClick={() => { setDate(dayKey); setView("day"); }} className={`appointment-calendar-day${dayKey === date ? " is-selected" : ""}${view === "month" && dayKey.slice(0, 7) !== date.slice(0, 7) ? " is-outside-month" : ""}`}><span className="appointment-calendar-day-number">{day.getUTCDate()}</span>{dayAppointments.slice(0, 2).map((item) => <span key={text(item._id)} className="appointment-calendar-day-event">{text(item.slot) || text(item.token, "Walk-in")} · {text(record(item.patientId).name, "Patient")}</span>)}{dayAppointments.length > 2 && <span className="appointment-calendar-day-more">+{dayAppointments.length - 2} more</span>}</button>;
          })}</div>
        </div></div>}
        {appointmentsQuery.isLoading ? <LoadingBlock /> : appointmentsQuery.isError ? <ErrorNotice error={appointmentsQuery.error} fallback="Appointments could not be loaded." /> : appointmentFilteredRows.length === 0 ? <EmptyState title={appointmentSearch ? "No matching appointments" : "No appointments in this range"} detail={appointmentSearch ? "Try a different patient name, phone, visit type, or note." : "Select New appointment to book a visit or add a walk-in."} /> : <>
          <div className="table-scroll appointment-table-scroll"><table className="data-table appointment-table"><thead><tr><th>Date</th><th>Time</th><th>Patient</th><th>Visit</th><th>Notes</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {appointmentPageData.items.map((appointment) => {
            const patient = record(appointment.patientId);
            return <tr key={text(appointment._id)}>
              <td>{displayDate(appointment.date)}</td>
              <td>{text(appointment.slot) || text(appointment.scheduledSlot) || (appointment.isWalkIn ? text(appointment.token, "Walk-in") : "—")}</td>
              <td><Link href={routeWithSource(`/patients/${text(patient._id)}`, appointmentSourceRoute)} className="font-semibold hover:text-primary">{text(patient.name, "Unknown patient")}</Link> <DemoTag value={patient.isDemo || appointment.isDemo} />{Array.isArray(patient.allergies) && patient.allergies.length > 0 && <div className="mt-1 text-sm font-semibold text-destructive">Allergies: {(patient.allergies as string[]).join(", ")}</div>}</td>
              <td>{text(appointment.type)}</td>
              <td>{text(appointment.note) || "—"}</td>
              <td><Select aria-label={`Status for ${text(patient.name, "patient")}`} className="appointment-status-select" value={text(appointment.status)} onChange={(value) => changeStatus(text(appointment._id), value as AppointmentStatusInput["status"])} disabled={updateStatus.isPending}><option>Booked</option><option>Waiting</option><option>In consultation</option><option>Completed</option><option>Cancelled</option><option>No-show</option></Select></td>
              <td><div className="appointment-row-actions"><Button type="button" onClick={() => reschedule(appointment)} disabled={["Completed", "Cancelled"].includes(text(appointment.status))}>Reschedule</Button><button type="button" className="icon-button" aria-label={`Delete appointment for ${text(patient.name, "patient")}`} title="Delete appointment" disabled={deleteAppointment.isPending} onClick={() => requestAppointmentDelete(appointment)}><img src={`${import.meta.env.BASE_URL}icons/patient-delete.png`} className="h-5 w-5 object-contain" alt="" /></button></div></td>
            </tr>;
          })}
        </tbody></table></div>
          <Pagination total={appointmentFilteredRows.length} page={appointmentPageData.page} onPageChange={setAppointmentPage} id="appointments" label="Appointments" pageSize={APPOINTMENTS_PER_PAGE} />
        </>}
      </section>}
      {section === "followups" && <section>
        <div className="appointment-followups-controls">
          <label className="appointment-search-bar">
            <Search size={19} aria-hidden="true" />
            <input type="search" aria-label="Search follow-ups" placeholder="Search by patient or phone" value={followupSearch} onChange={(event) => { setFollowupSearch(event.target.value); setFollowupPage(1); }} />
          </label>
          <input type="date" aria-label="Follow-up date" className="input-control appointment-date-input" value={followupDate} onChange={(event) => { if (event.target.value) setFollowupDate(event.target.value); }} />
          <Button className="appointment-toolbar-button" type="button" onClick={() => { setFollowupView("day"); setFollowupDate(todayString()); }}><CalendarDays size={17} />Today</Button>
          <div className="appointment-view-switcher" aria-label="Follow-up range">
            {(["day", "week", "month"] as const).map((option) => <Button key={option} className="appointment-toolbar-button" type="button" variant={followupView === option ? "primary" : "secondary"} aria-pressed={followupView === option} onClick={() => setFollowupView(option)}>{option[0]!.toUpperCase() + option.slice(1)}</Button>)}
          </div>
        </div>
        {followupView !== "day" && !followupsQuery.isLoading && !followupsQuery.isError && <div className="appointment-calendar-scroll"><div className="appointment-calendar">
          <div className="appointment-calendar-weekdays">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="appointment-calendar-weekday">{day}</div>)}</div>
          <div className="appointment-calendar-days">{Array.from({ length: followupView === "week" ? 7 : 42 }, (_, index) => {
            const day = new Date(`${followupCalendarRange.from}T12:00:00Z`); day.setUTCDate(day.getUTCDate() + index);
            const dayKey = day.toISOString().slice(0, 10);
            const dayFollowups = followupFilteredRows.filter((item) => text(item.followUpDate) === dayKey);
            return <button key={dayKey} type="button" aria-label={`${displayDate(dayKey)}, ${dayFollowups.length} follow-ups`} onClick={() => { setFollowupDate(dayKey); setFollowupView("day"); }} className={`appointment-calendar-day${dayKey === followupDate ? " is-selected" : ""}${followupView === "month" && dayKey.slice(0, 7) !== followupDate.slice(0, 7) ? " is-outside-month" : ""}`}><span className="appointment-calendar-day-number">{day.getUTCDate()}</span>{dayFollowups.slice(0, 2).map((item) => <span key={text(item._id)} className="appointment-calendar-day-event">Follow-up · {text(record(item.patientId).name, "Patient")}</span>)}{dayFollowups.length > 2 && <span className="appointment-calendar-day-more">+{dayFollowups.length - 2} more</span>}</button>;
          })}</div>
        </div></div>}
        {followupsQuery.isLoading ? <LoadingBlock /> : followupsQuery.isError ? <ErrorNotice error={followupsQuery.error} fallback="Follow-ups could not be loaded." /> : followupFilteredRows.length === 0 ? <EmptyState title={followupSearch ? "No matching follow-ups" : "No follow-ups found"} detail={followupSearch ? "Try a different patient name or phone number." : "Choose another date or range."} /> : <>
          <div className="table-scroll appointment-table-scroll"><table className="data-table appointment-table appointment-followup-table"><thead><tr><th>Patient</th><th>Phone</th><th>Follow-up date</th></tr></thead><tbody>{followupPageData.items.map((followup) => {
          const patient = record(followup.patientId);
          return <tr key={text(followup._id)}><td className="font-semibold">{text(patient.name)} <DemoTag value={followup.isDemo || patient.isDemo} /></td><td>{text(patient.phone)}</td><td>{displayDate(followup.followUpDate)}</td></tr>;
        })}</tbody></table></div>
          <Pagination total={followupFilteredRows.length} page={followupPageData.page} onPageChange={setFollowupPage} id="appointment-followups" label="Follow-ups" pageSize={APPOINTMENTS_PER_PAGE} />
        </>}
      </section>}
        </>
      )}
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
      {pendingDeleteAppointment && <ConfirmationDialog
        title={`Delete appointment for ${pendingDeleteAppointment.patientName}?`}
        description={`This permanently deletes the appointment${pendingDeleteAppointment.date ? ` on ${displayDate(pendingDeleteAppointment.date)}` : ""}${pendingDeleteAppointment.time ? ` at ${pendingDeleteAppointment.time}` : ""}. Patient and prescription records remain unchanged. An appointment linked to a prescription cannot be deleted.`}
        confirmLabel={deleteAppointment.isPending ? "Deleting…" : "Delete appointment"}
        cancelLabel="Keep appointment"
        onCancel={() => { setPendingDeleteAppointment(null); setDeleteAppointmentError(""); }}
        onConfirm={confirmDeleteAppointment}
        testId="delete-appointment"
        confirmDisabled={deleteAppointment.isPending}
      >
        {deleteAppointmentError && <ErrorNotice error={deleteAppointmentError} fallback="Appointment could not be deleted." />}
      </ConfirmationDialog>}
    </div>,
  );
}

function isHandwritingOnlyPrescription(source: ApiRow): boolean {
  const items = Array.isArray(source.items) ? source.items : [];
  const serviceIds = Array.isArray(source.serviceIds) ? source.serviceIds : [];
  const clinicalNotes = ["complaints", "findings", "diagnosis", "advice"]
    .some((key) => Boolean(text(source[key]).trim()));
  return Boolean(source.isHandwrittenOnly) || (!clinicalNotes && items.length === 0 && serviceIds.length === 0);
}

export function PrescriptionsPage() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [patientId, setPatientId] = useState(() => new URLSearchParams(window.location.search).get("patientId") ?? "");
  const [appointmentId, setAppointmentId] = useState(() => new URLSearchParams(window.location.search).get("appointmentId") ?? "");
  const [filterPatientId, setFilterPatientId] = useState(() => new URLSearchParams(window.location.search).get("patientId") ?? "");
  const [searchPrescription, setSearchPrescription] = useState(() => new URLSearchParams(window.location.search).get("search") ?? "");
  const [prescriptionListType, setPrescriptionListType] = useState<"prescriptions" | "handwritten">(() => new URLSearchParams(window.location.search).get("type") === "handwritten" ? "handwritten" : "prescriptions");
  const [prescriptionPage, setPrescriptionPage] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("page")) || 1));
  const [dateFrom, setDateFrom] = useState(() => new URLSearchParams(window.location.search).get("dateFrom") ?? "");
  const [dateTo, setDateTo] = useState(() => new URLSearchParams(window.location.search).get("dateTo") ?? "");
  const [formOpen, setFormOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("form") === "1" || Boolean(params.get("appointmentId"));
  });
  const prescriptionFilterKey = useRef(`${dateFrom}|${dateTo}|${filterPatientId}|${prescriptionListType}|${searchPrescription}`);
  const [viewedPrescription, setViewedPrescription] = useState<ApiRow | null>(null);
  const [previousPrescriptionsOpen, setPreviousPrescriptionsOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [selectedPrescription, setSelectedPrescription] = useState<ApiRow | null>(null);
  const [items, setItems] = useState<RxItemDraft[]>([emptyRxItem()]);
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [handwriting, setHandwriting] = useState<HandwritingStroke[]>([]);
  const [handwritingPages, setHandwritingPages] = useState<HandwritingStroke[][]>([]);
  const [loadingPrescriptionId, setLoadingPrescriptionId] = useState("");
  const [complaints, setComplaints] = useState("");
  const [findings, setFindings] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [advice, setAdvice] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const patientsQuery = useListPatients({});
  const prescriptionsQuery = useListPrescriptions(filterPatientId ? { patientId: filterPatientId } : {});
  const patientPrescriptionsQuery = useListPrescriptions({ patientId }, { query: { enabled: formOpen && Boolean(patientId) } });
  const medicinesQuery = useListMedicines({});
  const settingsQuery = useGetClinicSettings();
  const createPrescription = useCreatePrescription();
  const updatePrescription = useUpdatePrescription();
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
  const patientOptions = rows(patientsQuery.data)
    .filter((patient) => patient.archived !== true || text(patient._id) === patientId)
    .map((patient) => {
      const name = text(patient.name, "Patient");
      const patientNumber = text(patient.patientId);
      return {
        value: text(patient._id),
        label: `${patientNumber ? `${patientNumber} · ` : ""}${name}${demoSuffix(patient.isDemo)}`,
        searchText: `${patientNumber} ${name} ${text(patient.phone)}`,
      };
    })
    .filter((patient) => Boolean(patient.value));
  const clinicServices = Array.isArray(record(settingsQuery.data).services)
    ? (record(settingsQuery.data).services as unknown[]).map(record)
    : [];
  const selectedClinicServices = clinicServices.filter((service) => serviceIds.includes(text(service.id)));
  const previousPrescriptions = rows(patientPrescriptionsQuery.data).filter((prescription) => text(prescription._id) !== editingId);
  const viewedHandwritingPages = viewedPrescription ? handwritingPagesFrom(viewedPrescription) : [];
  const selectedHandwritingPages = selectedPrescription ? handwritingPagesFrom(selectedPrescription) : [];
  const prescriptionHomeRoute = routeWithQuery("/prescriptions", {
    patientId: filterPatientId,
    search: searchPrescription,
    type: prescriptionListType,
    page: prescriptionPage,
    dateFrom,
    dateTo,
  });

  useEffect(() => {
    const key = `${dateFrom}|${dateTo}|${filterPatientId}|${prescriptionListType}|${searchPrescription}`;
    if (prescriptionFilterKey.current === key) return;
    prescriptionFilterKey.current = key;
    setPrescriptionPage(1);
  }, [dateFrom, dateTo, filterPatientId, prescriptionListType, searchPrescription]);
  useEffect(() => {
    replaceCurrentQueryState({
      patientId: formOpen ? patientId : filterPatientId,
      appointmentId: formOpen ? appointmentId : null,
      form: formOpen ? "1" : null,
      search: searchPrescription,
      type: prescriptionListType,
      page: prescriptionPage,
      dateFrom,
      dateTo,
    });
  }, [appointmentId, dateFrom, dateTo, filterPatientId, formOpen, patientId, prescriptionListType, prescriptionPage, searchPrescription]);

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
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("skinveda:prescription-form-state", { detail: formOpen }));
  }, [formOpen]);

  function leaveForm() {
    resetForm();
    setFormOpen(false);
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
    setServiceIds([]);
    setHandwriting([]);
    setHandwritingPages([]);
  }
  function applyPrescription(source: ApiRow, id = "") {
    setEditingId(id);
    setPatientId(text(record(source.patientId)._id, text(source.patientId)));
    setAppointmentId(text(record(source.appointmentId)._id, text(source.appointmentId)));
    setComplaints(normalizeBulletPoints(text(source.complaints)));
    setFindings(normalizeBulletPoints(text(source.findings)));
    const savedPages = handwritingPagesFrom(source);
    const savedInk = savedPages[0] ?? [];
    setHandwriting(savedInk);
    setHandwritingPages(savedPages);
    setDiagnosis(normalizeBulletPoints(text(source.diagnosis)));
    setAdvice(normalizeBulletPoints(text(source.advice)));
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
  function repeatLast() {
    setError("");
    setSaved("");
    if (!patientId) return setError("Choose a patient before repeating their last prescription.");
    const latest = previousPrescriptions[0];
    if (!latest) return setError("No previous prescription is available for this patient.");
    if (!applyPrescription(latest)) return;
    setHandwriting([]);
    setHandwritingPages([]);
    setAppointmentId(appointmentId);
    setEditingId("");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaved("");
    const completedItems = items.filter((item) => item.medicineName.trim());
    const cleanComplaints = normalizeBulletPoints(complaints);
    const cleanFindings = normalizeBulletPoints(findings);
    const cleanDiagnosis = normalizeBulletPoints(diagnosis);
    const cleanAdvice = normalizeBulletPoints(advice);
    const incompleteMedicine = completedItems.find((item) => !item.dose.trim() || !item.frequency.trim() || !item.duration.trim() || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10000);
    if (incompleteMedicine) return setError("Complete the dose, frequency, duration and quantity for each medicine.");
    const cleanItems = completedItems.map((item) => ({
      medicineId: item.medicineId,
      medicineName: item.medicineName.trim(),
      dose: item.dose.trim(),
      frequency: item.frequency.trim(),
      timing: item.timing.trim(),
      duration: item.duration.trim(),
      quantity: item.quantity,
      instructions: item.instructions.trim(),
    }));
    if (!patientId) return setError("Choose a patient.");
    if (items.some((item) => !item.medicineName.trim() && (item.dose.trim() || item.timing.trim() || item.instructions.trim() || item.quantity !== 7 || item.frequency !== "1-0-0" || item.duration !== "7 days"))) return setError("Choose a medicine for each started medicine row.");
    if (!cleanDiagnosis && !cleanComplaints && !cleanFindings && !cleanAdvice && cleanItems.length === 0 && !handwritingPages.some((page) => page.length > 0) && handwriting.length === 0 && serviceIds.length === 0) return setError("Add a clinical note, service, medicine or handwriting.");
    const data: PrescriptionInput = {
      patientId,
      appointmentId: appointmentId || null,
      complaints: cleanComplaints,
      findings: cleanFindings,
      diagnosis: cleanDiagnosis,
      handwriting,
      ...(handwritingPages.length > 0 ? { handwritingPages } : {}),
      advice: cleanAdvice,
      followUpDate: followUpDate || null,
      serviceIds,
      items: cleanItems,
    };
    const mutation = editingId ? updatePrescription : createPrescription;
    mutation.mutate((editingId ? { id: editingId, data } : { data }) as never, {
      onSuccess: (result) => {
        void queryClient.invalidateQueries();
        setLocation(getReturnRoute(window.location.search, prescriptionHomeRoute));
      },
      onError: (mutationError) => setError(errorMessage(mutationError, "Prescription could not be saved.")),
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
          setLocation(routeWithSource(`/handwritten-prescriptions?prescriptionId=${encodeURIComponent(id)}`, getCurrentAppRoute()));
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
  const hasPrintDoctor = Boolean(
    text(printDoctor.name) || text(printDoctor.qualification) || text(printDoctor.registrationNumber),
  );
  const printAllergies = Array.isArray(printPatient.allergies) ? printPatient.allergies.map(String).filter(Boolean) : [];
  const printServices = (Array.isArray(selectedPrescription?.serviceIds) ? selectedPrescription.serviceIds : [])
    .map((id) => (Array.isArray(printSettings.services) ? printSettings.services as unknown[] : []).map(record).find((service) => text(service.id) === text(id)))
    .filter((service): service is ApiRow => Boolean(service));

  return pageFrame(
    <div className="prescription-page prescription-module">
      {!formOpen && <PageTitle title={prescriptionListType === "handwritten" ? "Handwritten Rx" : "Prescriptions"} detail="Create, review and manage patient prescriptions." />}
      {!formOpen && <PrescriptionAreaTabs active={prescriptionListType} onChange={setPrescriptionListType} />}
      {saved && !formOpen && <div className="mb-4"><Notice type="success">{saved}</Notice></div>}
      {error && !formOpen && <div className="mb-4"><ErrorNotice error={error} fallback="Prescription details could not be loaded." /></div>}
      {formOpen && <div className="prescription-editor">
        <PageTitle title={editingId ? "Edit prescription" : "New prescription"} detail="Enter the visit findings and prescribed treatment." />
        <section aria-labelledby="prescription-form-title" className="prescription-form-section prescription-visit-section">
          <div className="prescription-section-heading">
            <div><h2 id="prescription-form-title">Visit type</h2><p>Select consultation and any procedures for this visit.</p></div>
            <div className="prescription-service-control">
              {settingsQuery.isError
                ? <ErrorNotice error={settingsQuery.error} fallback="Clinic services could not be loaded." />
                : settingsQuery.isLoading
                  ? <p className="text-sm text-muted-foreground">Loading service types…</p>
                  : <ClinicServiceSelector
                    services={clinicServices}
                    selectedIds={serviceIds}
                    testId="admin-prescription-service"
                    compact
                    showPrices={false}
                    keepOpenOnSelect
                    onToggle={(id, selected) => {
                      setServiceIds((current) => selected ? (current.includes(id) ? current : [...current, id]) : current.filter((value) => value !== id));
                    }}
                  />}
            </div>
            {selectedClinicServices.length > 0 && <div className="prescription-selected-services" aria-label="Selected prescription types" data-testid="selected-prescription-services">
              {selectedClinicServices.map((service) => <span key={text(service.id)}>{displayServiceName(service.name)}</span>)}
            </div>}
          </div>
        </section>
        <form onSubmit={submit} className="prescription-form">
          <section className="prescription-form-section" aria-labelledby="prescription-patient-title">
            <div className="prescription-section-heading">
              <div><h2 id="prescription-patient-title">Patient and follow-up</h2><p>Confirm who this prescription is for and record the next review date.</p></div>
            </div>
            <div className="prescription-fields-grid">
              <Field label="Patient"><ClinicDropdown
                  options={patientOptions}
                  value={patientId}
                  onChange={setPatientId}
                  placeholder="Choose a patient"
                  searchable
                  searchPlaceholder="Search by name, ID, or phone…"
                  emptyMessage={patientsQuery.isLoading ? "Loading patients…" : patientsQuery.isError ? "Patients could not be loaded." : "No patients match your search."}
                  ariaLabel="Patient"
                  testId="select-prescription-patient"
                  disabled={Boolean(editingId || appointmentId)}
                /></Field>
              <Field label="Follow-up date"><input className="input-control" type="date" value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} /></Field>
            </div>
            {appointmentId && <p className="prescription-inline-note">Linked to the selected appointment.</p>}
            <div className="prescription-history-actions">
              <Button
                type="button"
                data-testid="button-view-previous-prescriptions"
                disabled={!patientId || patientPrescriptionsQuery.isLoading || Boolean(loadingPrescriptionId) || (!previousPrescriptions.length && !patientPrescriptionsQuery.isError)}
                title={!patientId ? "Choose a patient first" : patientPrescriptionsQuery.isError ? "Open history options and retry loading" : previousPrescriptions.length ? "View this patient’s previous prescriptions" : "No previous prescriptions for this patient"}
                onClick={() => setPreviousPrescriptionsOpen(true)}
              >
                <img src={previousPrescriptionIcon} alt="" aria-hidden="true" className="h-4 w-4 shrink-0 object-contain" />Previous prescriptions{previousPrescriptions.length ? ` (${previousPrescriptions.length})` : ""}
              </Button>
              <Button
                type="button"
                data-testid="button-repeat-last-prescription"
                disabled={!patientId || patientPrescriptionsQuery.isLoading || patientPrescriptionsQuery.isError || !previousPrescriptions.length || Boolean(loadingPrescriptionId)}
                title={!patientId ? "Choose a patient first" : previousPrescriptions.length ? "Copy the latest previous prescription into this draft" : "No previous prescription to repeat"}
                onClick={repeatLast}
              >
                <img src={repeatPrescriptionIcon} alt="" aria-hidden="true" className="h-4 w-4 shrink-0 object-contain" />Repeat last prescription
              </Button>
            </div>
          </section>
          <section className="prescription-form-section" aria-labelledby="prescription-notes-title">
            <div className="prescription-section-heading">
              <div><h2 id="prescription-notes-title">Clinical notes</h2><p>Record the patient’s concerns, examination findings, diagnosis and advice.</p></div>
            </div>
            {handwritingPages.some((page) => page.length > 0) && <p className="prescription-inline-note">This prescription includes handwriting. <Link className="font-semibold text-primary underline" href={routeWithSource(`/handwritten-prescriptions?prescriptionId=${encodeURIComponent(editingId)}`, getCurrentAppRoute())}>Open in Handwritten Rx</Link></p>}
            <div className="prescription-clinical-grid">
              <Field label="Complaints"><PrescriptionBulletTextarea rows={4} className="input-control prescription-clinical-textarea" value={complaints} onChange={setComplaints} data-testid="textarea-prescription-complaints" /></Field>
              <Field label="Findings"><PrescriptionBulletTextarea rows={4} className="input-control prescription-clinical-textarea" value={findings} onChange={setFindings} data-testid="textarea-prescription-findings" /></Field>
              <Field label="Diagnosis"><PrescriptionBulletTextarea rows={4} className="input-control prescription-clinical-textarea" value={diagnosis} onChange={setDiagnosis} data-testid="textarea-prescription-diagnosis" /></Field>
              <Field label="Advice"><PrescriptionBulletTextarea rows={4} className="input-control prescription-clinical-textarea" value={advice} onChange={setAdvice} data-testid="textarea-prescription-advice" /></Field>
            </div>
          </section>
          <section className="prescription-form-section prescription-medicines-section" aria-label="Prescribed medicines">
            <PrescriptionMedicineEditor
              items={items}
              medicines={medicines}
              medicinesLoading={medicinesQuery.isLoading}
              medicinesError={medicinesQuery.isError}
              onRetry={() => void medicinesQuery.refetch()}
              onChange={setItems}
            />
          </section>
          {error && <ErrorNotice error={error} fallback="Prescription could not be saved." />}
          {saved && <Notice type="success">{saved}</Notice>}
          <div className="prescription-form-actions"><Button variant="primary" type="submit" disabled={createPrescription.isPending || updatePrescription.isPending}><ClipboardPlus size={16} />{editingId ? "Save version" : "Save prescription"}</Button><Button type="button" onClick={leaveForm}>Cancel</Button></div>
        </form>
      </div>}
      {!formOpen && <><div className="prescription-list-filters">
            <Field label="Search"><span className="prescription-search-field"><Search size={17} aria-hidden="true" /><input className="input-control" placeholder="Name, patient ID, phone or diagnosis" value={searchPrescription} onChange={(event) => setSearchPrescription(event.target.value)} /></span></Field>
            <Field label="Patient"><Select value={filterPatientId} onChange={setFilterPatientId}><option value="">All patients</option>{rows(patientsQuery.data).map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {text(patient.name)}</option>)}</Select></Field>
            <Field label="From date"><input className="input-control" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></Field>
            <Field label="To date"><input className="input-control" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></Field>
          </div>
            {prescriptionsQuery.isLoading ? <LoadingBlock /> : prescriptionsQuery.isError ? <ErrorNotice error={prescriptionsQuery.error} fallback="Prescriptions could not be loaded." /> : prescriptions.length === 0 ? <EmptyState title={prescriptionListType === "handwritten" ? "No handwritten Rx found" : "No prescriptions found"} detail="Saved prescriptions appear here." /> : <>
               <div className="table-scroll prescription-list-table-scroll"><table className="data-table prescription-list-table"><thead><tr><th>Date</th><th>Patient</th><th>Type</th><th>Diagnosis</th><th>Follow-up</th><th>Version</th><th>Actions</th></tr></thead><tbody>{prescriptionPageData.items.map((prescription) => {
            const patient = record(prescription.patientId);
            const billed = Boolean(prescription.isBilled) || number(prescription.billingRevision) > 0;
              return <tr key={text(prescription._id)}><td>{displayDate(prescription.createdLocalDate)}</td><td className="font-semibold">{text(patient.name, "Patient")} <DemoTag value={prescription.isDemo || patient.isDemo} /></td><td>{Boolean(prescription.hasHandwriting) ? <span className="prescription-type-tag">Handwritten Rx</span> : "Prescription"}</td><td>{text(prescription.diagnosis) || "—"}</td><td>{displayDate(prescription.followUpDate)}</td><td>{number(prescription.version, 1)}</td><td><div className="prescription-table-actions"><Button type="button" disabled={Boolean(loadingPrescriptionId)} onClick={() => void openPrescription(prescription, "view")}>{loadingPrescriptionId === text(prescription._id) ? "Loading…" : "View"}</Button><Button type="button" disabled={Boolean(loadingPrescriptionId) || billed} title={billed ? "Billed prescriptions are read-only" : undefined} onClick={() => void openPrescription(prescription, "edit")}>Edit</Button><Button type="button" disabled={Boolean(loadingPrescriptionId)} onClick={() => void openPrescription(prescription, "print")}><Printer size={15} />Print</Button></div></td></tr>;
           })}</tbody></table></div>
              <Pagination total={prescriptions.length} page={prescriptionPageData.page} onPageChange={setPrescriptionPage} id="prescriptions" label="Prescriptions" />
             </>}</>}
      {previousPrescriptionsOpen && <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={(event) => { if (event.target === event.currentTarget) setPreviousPrescriptionsOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="previous-prescriptions-title" className="my-6 w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div><h2 id="previous-prescriptions-title" className="text-xl font-semibold">Previous prescriptions</h2><p className="mt-1 text-sm text-muted-foreground">{text(record(rows(patientsQuery.data).find((patient) => text(patient._id) === patientId)).name, "Selected patient")}</p></div>
            <button type="button" className="icon-button text-xl" aria-label="Close previous prescriptions" onClick={() => setPreviousPrescriptionsOpen(false)}>×</button>
          </div>
          {patientPrescriptionsQuery.isError ? <div className="mt-5"><ErrorNotice error={patientPrescriptionsQuery.error} fallback="Prescription history could not be loaded." /><Button type="button" className="mt-3" onClick={() => void patientPrescriptionsQuery.refetch()}>Retry</Button></div>
            : previousPrescriptions.length === 0 ? <p className="mt-5 rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">No previous prescriptions for this patient.</p>
              : <div className="mt-5 divide-y">{previousPrescriptions.map((previous) => <div className="flex flex-wrap items-center justify-between gap-3 py-3" key={text(previous._id)}>
                <div><p className="font-semibold">{displayDate(previous.createdLocalDate)} · {text(previous.diagnosis, "No diagnosis")}</p><p className="text-xs text-muted-foreground">Version {number(previous.version, 1)}</p></div>
                <Button type="button" disabled={Boolean(loadingPrescriptionId)} onClick={() => { setPreviousPrescriptionsOpen(false); void openPrescription(previous, "view"); }}>{loadingPrescriptionId === text(previous._id) ? "Loading…" : "View"}</Button>
              </div>)}</div>}
        </section>
      </div>}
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
      {selectedPrescription && <PrintPortal paperSize={text(record(record(settingsQuery.data).printPreferences).prescriptionPaper, "A4")}><div className={`print-only prescription-paper rx-prescription${selectedHandwritingPages.length ? " rx-with-handwriting" : ""}`}>
        <header className="rx-letterhead">
          <div className="rx-brand">
            <img src={skinVedaLogo} alt="SkinVeda clinic logo" className="rx-clinic-logo" />
            <div className="rx-clinic-details">
              <h1>{text(printClinic.name, "SkinVeda Skin, Hair and Laser Clinic")}</h1>
              {text(printClinic.address) && <p>{text(printClinic.address)}</p>}
              {text(printClinic.phone) && <p>Phone: {text(printClinic.phone)}</p>}
            </div>
          </div>
          {hasPrintDoctor && <div className="rx-doctor-details">
            <span className="rx-overline">Prescribing doctor</span>
            {text(printDoctor.name) && <strong>{text(printDoctor.name)}</strong>}
            {text(printDoctor.qualification) && <span>{text(printDoctor.qualification)}</span>}
            {text(printDoctor.registrationNumber) && <span>Reg. No. {text(printDoctor.registrationNumber)}</span>}
          </div>}
        </header>

        <div className="rx-title-row">
          <div><span className="rx-overline">Clinical record</span><h2>Prescription</h2></div>
          <div className="rx-date-block"><span>Prescription date</span><strong>{displayDate(selectedPrescription.createdLocalDate)}</strong></div>
        </div>

        <section className="rx-section rx-patient-section">
          <h3>Patient information</h3>
          <div className="rx-patient-grid">
            <div><span>Patient name</span><strong>{text(printPatient.name, "Patient")}</strong></div>
            <div><span>Patient ID</span><strong>{text(printPatient.patientId, "—")}</strong></div>
            {text(printPatient.gender) && <div><span>Gender</span><strong>{text(printPatient.gender)}</strong></div>}
            {text(printPatient.phone) && <div><span>Phone</span><strong>{text(printPatient.phone)}</strong></div>}
          </div>
          {printAllergies.length > 0 && <p className="rx-allergy-note"><strong>Known allergies:</strong> {printAllergies.join(", ")}</p>}
        </section>

        {(Boolean(selectedPrescription.complaints) || Boolean(selectedPrescription.findings) || Boolean(selectedPrescription.diagnosis) || printServices.length > 0) && (
          <section className="rx-section">
            <h3>Consultation and assessment</h3>
            <div className="rx-clinical-grid">
              {Boolean(selectedPrescription.complaints) && <div className="rx-detail"><span>Chief complaints</span><p>{text(selectedPrescription.complaints)}</p></div>}
              {Boolean(selectedPrescription.findings) && <div className="rx-detail"><span>Examination findings</span><p>{text(selectedPrescription.findings)}</p></div>}
              {Boolean(selectedPrescription.diagnosis) && <div className="rx-detail"><span>Diagnosis</span><p>{text(selectedPrescription.diagnosis)}</p></div>}
              {printServices.length > 0 && <div className="rx-detail"><span>Consultation and selected services</span><p>{printServices.map((service) => text(service.name)).join(" · ")}</p></div>}
            </div>
          </section>
        )}

        <section className="rx-section rx-medicine-section">
          <div className="rx-section-title"><span className="rx-rx-mark">Rx</span><div><span className="rx-overline">Treatment plan</span><h3>Medicines</h3></div></div>
          {Array.isArray(selectedPrescription.items) && selectedPrescription.items.length > 0 ? (
            <table className="rx-medicine-table">
              <thead><tr><th>Medicine</th><th>Dose &amp; instructions</th><th>Frequency / timing</th><th>Duration</th><th>Qty</th></tr></thead>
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
    </div>,
  );
}


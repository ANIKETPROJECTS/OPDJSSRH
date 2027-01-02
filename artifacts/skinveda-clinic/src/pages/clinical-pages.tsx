import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { DateRange } from "react-day-picker";
import {
  useDeleteAppointment,
  useDeletePatient,
  useDeletePrescription,
  getListPatientsQueryKey,
  getPrescription,
  useGetAdminSession,
  useCreateAppointment,
  useCreatePatient,
  useCreatePrescription,
  useGetClinicSettings,
  useGetAppointmentOptions,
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
  PatientCreateInput,
  PatientInput,
  PrescriptionInput,
  HandwritingStroke,
} from "@workspace/api-client-react";
import { CalendarDays, ClipboardPlus, Eye, History, LoaderCircle, Pencil, Plus, Printer, Search, ShieldAlert, Trash2, UserPlus, X } from "lucide-react";
import repeatPrescriptionIcon from "@assets/repeat_1797387024025.png";
import previousPrescriptionIcon from "@assets/back-arrow_1797387068471.png";
import prescriptionsNavIcon from "@assets/prescription_1796999977906.png";
import { ConfirmationDialog } from "../components/confirmation-dialog";
import { Pagination, paginate } from "../components/pagination";
import { BackButton } from "../components/back-button";
import { RouteLink as Link } from "../components/route-link";
import { emptyRxItem, PrescriptionMedicineEditor, type RxItemDraft } from "../components/prescription-medicine-editor";
import { PrescriptionAreaTabs } from "../components/prescription-area-tabs";
import { DIGITAL_WORKSPACE_ENABLED } from "@/lib/feature-flags";
import { PatientHistory } from "../components/patient-history";
import { PrintPortal } from "../components/print-portal";
import { PrescriptionDocument } from "../components/prescription-document";
import { ClinicServiceSelector, displayServiceName } from "../components/clinic-service-selector";
import { ClinicDropdown } from "../components/clinic-dropdown";
import {
  currentAppRouteWithQuery,
  getCurrentAppRoute,
  getPrescriptionEditorReturnRoute,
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
  money,
  notifySuccess,
  number,
  patientDisplayName,
  record,
  rows,
  text,
  todayString,
} from "../components/clinic-ui";

type PatientTitle = NonNullable<PatientInput["title"]>;
type PatientDraft = Omit<PatientInput, "title"> & { title: PatientTitle | "" };

const blankPatient = (): PatientDraft => ({
  name: "",
  phone: "",
  title: "",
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
  serviceIds: [],
  note: "",
  isWalkIn: true,
  doctorName: "Megha Patil",
  referralSource: "",
});

function appointmentTypeFromServices(
  serviceIds: string[],
  services: ApiRow[],
  fallback: AppointmentInput["type"],
): AppointmentInput["type"] {
  const selected = services.filter((service) => serviceIds.includes(text(service.id)));
  if (selected.some((service) => text(service.category).toLowerCase() !== "consultation")) return "Procedure";
  if (selected.some((service) => /follow[- ]?up/i.test(text(service.name)))) return "Follow-up";
  return selected.length ? "New consultation" : fallback;
}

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

function dateAfterDays(days: number): string {
  const [year, month, day] = todayString().split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

type TreatmentFrequency = "daily" | "alternateDays" | "selectedWeekdays";
const weekdayOptions = [
  { value: 0, shortLabel: "Sun", label: "Sunday" },
  { value: 1, shortLabel: "Mon", label: "Monday" },
  { value: 2, shortLabel: "Tue", label: "Tuesday" },
  { value: 3, shortLabel: "Wed", label: "Wednesday" },
  { value: 4, shortLabel: "Thu", label: "Thursday" },
  { value: 5, shortLabel: "Fri", label: "Friday" },
  { value: 6, shortLabel: "Sat", label: "Saturday" },
];

function treatmentDatesForPreview(firstDate: string, durationDays: number, frequency: TreatmentFrequency, weekdays: number[]): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDate) || !Number.isInteger(durationDays) || durationDays < 1 || durationDays > 90) return [];
  if (frequency === "selectedWeekdays" && weekdays.length === 0) return [];
  const start = new Date(`${firstDate}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== firstDate) return [];
  const dates: string[] = [];
  const interval = frequency === "daily" ? 1 : 2;
  for (let offset = 0; offset < durationDays; offset += frequency === "selectedWeekdays" ? 1 : interval) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + offset);
    if (frequency !== "selectedWeekdays" || weekdays.includes(date.getUTCDay())) {
      dates.push(date.toISOString().slice(0, 10));
    }
  }
  return dates;
}

function patientDraftFrom(patient: Record<string, unknown>): PatientDraft {
  return {
    name: text(patient.name),
    phone: localIndianPhone(patient.phone),
    title: text(patient.title) as PatientDraft["title"],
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
            <td>{text(patient.patientId)}</td><td><Link href={routeWithSource(`/patients/${text(patient._id)}`, directoryRoute)} className="font-semibold hover:text-primary">{patientDisplayName(patient)}</Link> <DemoTag value={patient.isDemo} /></td>
            <td>{displayIndianPhone(patient.phone)}</td><td>{text(patient.gender)}</td>
            <td><div className="flex items-center gap-2">{[["view", routeWithSource(`/patients/${text(patient._id)}`, directoryRoute), "View"], ["edit", routeWithSource(`/patients/${text(patient._id)}/edit`, directoryRoute), "Edit"]].map(([icon, href, label]) => <Link key={icon} href={href!} className="icon-button" aria-label={`${label} ${patientDisplayName(patient)}`} title={label}><img src={`${import.meta.env.BASE_URL}icons/patient-${icon}.png`} className="h-5 w-5 object-contain" alt="" /></Link>)}<button type="button" className="icon-button" aria-label={`Delete ${patientDisplayName(patient)}`} title="Delete" disabled={deletePatient.isPending} onClick={() => removePatient(text(patient._id), patientDisplayName(patient))}><img src={`${import.meta.env.BASE_URL}icons/patient-delete.png`} className="h-5 w-5 object-contain" alt="" /></button></div></td>
          </tr>)}
        </tbody></table></div>
        <Pagination total={patientRows.length} page={patientPageData.page} onPageChange={setPatientPage} id="patients" label="Patients" pageSize={PATIENTS_PER_PAGE} />
        </>
      )}
      {pendingDelete && <ConfirmationDialog
        title={`Delete ${pendingDelete.name}?`}
        description="This permanently deletes the patient and linked appointments and prescriptions. Patients with issued invoices cannot be deleted."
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
  const [draft, setDraft] = useState<PatientDraft>(blankPatient());
  const [loadedId, setLoadedId] = useState("");
  const [formError, setFormError] = useState("");
  const patientQuery = useGetPatient(id ?? "", { query: { enabled: Boolean(id), staleTime: 0, refetchOnWindowFocus: true } });
  const phoneLookupQuery = useListPatients(
    { q: draft.phone },
    { query: { enabled: !id && /^\d{10}$/.test(draft.phone), queryKey: getListPatientsQueryKey({ q: draft.phone }) } },
  );
  const createPatient = useCreatePatient();
  const updatePatient = useUpdatePatient();
  const matchingPatients = useMemo(() => {
    if (id || !/^\d{10}$/.test(draft.phone)) return [];
    const digits = (value: unknown) => text(value).replace(/\D/g, "");
    return rows(phoneLookupQuery.data).filter((patient) => digits(patient.phone).slice(-10) === draft.phone);
  }, [draft.phone, id, phoneLookupQuery.data]);

  if (id && patientQuery.data && loadedId !== id) {
    setLoadedId(id);
    setDraft(patientDraftFrom(record(patientQuery.data)));
  }

  function setField<K extends keyof PatientDraft>(key: K, value: PatientDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  function savePatient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    if (!draft.name.trim() || !draft.phone.trim()) return setFormError("Enter the patient name and phone number.");
    if (!id && !draft.title) return setFormError("Choose a patient title before registering.");
    const storedPhone = text(record(patientQuery.data).phone).trim();
    const localPhone = localIndianPhone(draft.phone);
    const phoneUnchanged = Boolean(id && (draft.phone.trim() === storedPhone || localPhone === localIndianPhone(storedPhone)));
    if (!/^\d{10}$/.test(localPhone) && !phoneUnchanged) {
      return setFormError("Enter a valid 10-digit phone number.");
    }
    const mutation = id ? updatePatient : createPatient;
    const { title, ...patientDetails } = draft;
    const patientData: PatientInput | PatientCreateInput = id
      ? { ...patientDetails, ...(title ? { title } : {}), phone: storedIndianPhone(draft.phone), dob: draft.dob || null }
      : {
          title: title as PatientCreateInput["title"],
          name: draft.name.trim(),
          phone: storedIndianPhone(draft.phone),
          gender: draft.gender,
          age: draft.age ?? null,
          address: draft.address?.trim() ?? "",
          notes: draft.notes,
        };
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
            <Field label="Title"><Select aria-label="Patient title" data-testid="select-patient-title" required={!id} value={draft.title} onChange={(value) => setField("title", value as PatientDraft["title"])}><option value="">Choose title</option><option value="Mr">Mr</option><option value="Mrs">Mrs</option><option value="Miss">Miss</option><option value="Baby">Baby</option></Select></Field>
            <Field label="Full name"><input className="input-control !rounded-none" autoComplete="name" value={draft.name} onChange={(event) => setField("name", event.target.value)} required /></Field>
            <Field label="Phone number">
              <div className="patient-phone-input">
                <span className="patient-phone-prefix">+91</span>
                <input className="input-control patient-phone-input-control" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} pattern="[0-9]{10}" placeholder="98765 43210" aria-label="10-digit phone number" value={draft.phone} onChange={(event) => setField("phone", event.target.value.replace(/\D/g, "").slice(0, 10))} required />
              </div>
            </Field>
            <Field label="Age"><input className="input-control patient-age-input !rounded-none" type="number" inputMode="numeric" min={0} max={120} step={1} value={draft.age ?? ""} onChange={(event) => setField("age", event.target.value === "" ? null : Number(event.target.value))} /></Field>
            <Field label="Gender"><Select value={draft.gender ?? ""} onChange={(value) => setField("gender", (value || null) as PatientInput["gender"])}><option value="">Not recorded</option><option>Female</option><option>Male</option><option>Other</option></Select></Field>
            <Field label="Address"><textarea className="input-control address-textarea !rounded-none" autoComplete="street-address" maxLength={1000} value={draft.address ?? ""} onChange={(event) => setField("address", event.target.value)} rows={3} /></Field>
            <Field label="Notes"><textarea className="input-control patient-notes-textarea !rounded-none" value={draft.notes} onChange={(event) => setField("notes", event.target.value)} rows={3} /></Field>
          </div>
          {!id && phoneLookupQuery.isFetching && <p role="status" className="text-sm text-muted-foreground">Checking for an existing patient…</p>}
          {!id && phoneLookupQuery.isError && <p role="status" data-testid="status-patient-phone-lookup" className="text-sm text-muted-foreground">The phone number could not be checked. You can still register this patient.</p>}
          {!id && matchingPatients.length > 0 && <p role="status" data-testid="status-shared-family-phone" className="text-sm text-muted-foreground">This number is already used by {matchingPatients.length} patient{matchingPatients.length === 1 ? "" : "s"}. You can still register a separate family member.</p>}
          {formError && <ErrorNotice error={formError} fallback="Review the patient details." />}
          <div className="patient-editor-actions flex flex-wrap gap-3 pt-2">
            <Button type="submit" variant="primary" disabled={createPatient.isPending || updatePatient.isPending}><UserPlus size={18} />{id ? "Save patient" : "Register patient"}</Button>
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
  const canEditPatient = Boolean(sessionQuery.data?.role === "admin"
    || (sessionQuery.data?.profile !== "doctor" && sessionQuery.data?.modules.includes("patients")));

  return pageFrame(
    <>
      <PageTitle title={patientDisplayName(activePatient, "Patient record")} action={canEditPatient ? <Link href={routeWithSource(`/patients/${id}/edit`, getCurrentAppRoute())} className="button-primary">Edit patient</Link> : undefined} />
      {patientQuery.isLoading ? <LoadingBlock /> : patientQuery.isError ? <ErrorNotice error={patientQuery.error} fallback="The patient could not be opened." /> : (
        <div className="space-y-6">
          <section className="rounded-xl border border-border bg-white p-5 shadow-sm md:p-7" aria-label="Patient registration details">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
              <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[.12em] text-muted-foreground">Patient record</p><p className="mt-1 break-all text-sm font-semibold text-foreground">{text(activePatient.patientId, "ID unavailable")}</p></div>
              <DemoTag value={activePatient.isDemo} />
            </div>
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-lg border border-border bg-slate-50/70 p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Title</dt><dd className="mt-2 text-sm font-medium">{text(activePatient.title) || "Not recorded"}</dd></div>
              <div className="rounded-lg border border-border bg-slate-50/70 p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Phone number</dt><dd className="mt-2 break-all text-sm font-medium">{displayIndianPhone(activePatient.phone) || "Not recorded"}</dd></div>
              <div className="rounded-lg border border-border bg-slate-50/70 p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Age</dt><dd className="mt-2 text-sm font-medium">{activePatient.age === 0 || typeof activePatient.age === "number" ? `${activePatient.age} years` : "Not recorded"}</dd></div>
              <div className="rounded-lg border border-border bg-slate-50/70 p-4"><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Gender</dt><dd className="mt-2 text-sm font-medium">{text(activePatient.gender, "Not recorded")}</dd></div>
              <div className="rounded-lg border border-border bg-slate-50/70 p-4 sm:col-span-2"><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Address</dt><dd className="mt-2 whitespace-pre-wrap break-words text-sm font-medium">{text(activePatient.address) || "Not recorded"}</dd></div>
              <div className="rounded-lg border border-border bg-slate-50/70 p-4 sm:col-span-2"><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Registered on</dt><dd className="mt-2 text-sm font-medium">{text(activePatient.createdAt) ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(text(activePatient.createdAt))) : "Not available"}</dd></div>
            </dl>
            <div className="mt-4 rounded-lg border border-border p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Registration notes</h2>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{text(activePatient.notes) || "No notes recorded."}</p>
            </div>
          </section>
          <div className="border-t border-border pt-6">
            <div className="mb-4 flex flex-wrap items-center gap-2"><History size={18} className="text-primary" /><h2 className="text-lg font-semibold">Visit history</h2>{sessionQuery.data && (sessionQuery.data.role === "admin" || (sessionQuery.data.profile === "doctor" && sessionQuery.data.modules.includes("prescriptions"))) && <Link href={routeWithSource(`/prescriptions?patientId=${encodeURIComponent(id)}`, getCurrentAppRoute())} className="button-secondary ml-auto">View prescriptions</Link>}</div>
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
  const sessionQuery = useGetAdminSession();
  const doctorOnly = sessionQuery.data?.profile === "doctor";
  const isAdmin = sessionQuery.data?.role === "admin";
  const canDeleteAppointments = isAdmin || (
    (sessionQuery.data?.role === "receptionist" || sessionQuery.data?.profile === "receptionist") &&
    sessionQuery.data.modules.includes("appointments")
  );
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
  const [forceNewFamilyMember, setForceNewFamilyMember] = useState(false);
  const [patientName, setPatientName] = useState("");
  const [patientTitle, setPatientTitle] = useState<PatientDraft["title"]>("");
  const [patientGender, setPatientGender] = useState<PatientInput["gender"]>(null);
  const [patientAge, setPatientAge] = useState<number | null>(null);
  const [patientAddress, setPatientAddress] = useState("");
  const [form, setForm] = useState<AppointmentInput>({ ...blankAppointment(), isWalkIn: false });
  const [newReferral, setNewReferral] = useState(false);
  const [paymentMode, setPaymentMode] = useState<"Cash" | "UPI" | "Card" | "Credit" | "Debit" | "Bank transfer">("Cash");
  const [discount, setDiscount] = useState("");
  const bookingKey = useRef(crypto.randomUUID());
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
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
  const appointmentsQuery = useListAppointments({ ...range, hidePrescribed: true });
  const patientsQuery = useListPatients({});
  const clinicSettingsQuery = useGetClinicSettings();
  const appointmentOptionsQuery = useGetAppointmentOptions();
  const followupsQuery = useListFollowups(followupRange);
  const createAppointment = useCreateAppointment();
  const createPatient = useCreatePatient();
  const updatePatient = useUpdatePatient();
  const updateAppointment = useUpdateAppointment();
  const deleteAppointment = useDeleteAppointment();
  const updateStatus = useUpdateAppointmentStatus();
  const activePatients = rows(patientsQuery.data).filter((patient) => patient.archived !== true);
  const clinicServices = Array.isArray(record(clinicSettingsQuery.data).services)
    ? (record(clinicSettingsQuery.data).services as unknown[]).map(record)
    : [];
  const selectedAppointmentServices = clinicServices.filter((service) => (form.serviceIds ?? []).includes(text(service.id)));
  const bookingGross = selectedAppointmentServices.reduce((sum, service) => sum + number(service.feePaise), 0);
  const discountAmount = discount.trim() === "" ? 0 : Number(discount);
  const discountPaise = Math.round(discountAmount * 100);
  const discountValid = Number.isFinite(discountAmount) && discountAmount >= 0 && Number.isSafeInteger(discountPaise) && Math.abs(discountAmount * 100 - discountPaise) < 0.00001 && discountPaise <= bookingGross;
  const clinicServicesById = new Map(clinicServices.map((service) => [text(service.id), service]));
  const serviceIdsForAppointment = (appointment: ApiRow) => Array.isArray(appointment.serviceIds)
    ? (appointment.serviceIds as unknown[]).map((id) => text(id)).filter(Boolean)
    : [];
  const servicesForAppointment = (appointment: ApiRow) => serviceIdsForAppointment(appointment)
      .map((id) => clinicServicesById.get(id))
      .filter((service): service is ApiRow => Boolean(service));
  const matchedAppointmentPatients = useMemo(() => {
    if (!/^\d{10}$/.test(patientPhone)) return [];
    const digits = (value: unknown) => text(value).replace(/\D/g, "");
    return activePatients.filter((patient) => digits(patient.phone).slice(-10) === patientPhone);
  }, [patientsQuery.data, patientPhone]);
  const matchedAppointmentPatient = matchedAppointmentPatients.length === 1 ? matchedAppointmentPatients[0] : null;
  function chooseAppointmentPatient(patient: ApiRow) {
    setForceNewFamilyMember(false);
    setPatientName(text(patient.name));
    setPatientTitle(text(patient.title) as PatientDraft["title"]);
    setPatientGender((text(patient.gender) || null) as PatientInput["gender"]);
    setPatientAge(typeof patient.age === "number" ? patient.age : null);
    setPatientAddress(text(patient.address));
    setForm((current) => ({ ...current, patientId: text(patient._id) }));
    setError("");
  }
  function startNewFamilyMember() {
    setForceNewFamilyMember(true);
    setPatientName("");
    setPatientTitle("");
    setPatientGender(null);
    setPatientAge(null);
    setPatientAddress("");
    setForm((current) => ({ ...current, patientId: "" }));
    setError("");
  }
  const appointmentRows = rows(appointmentsQuery.data);
  const appointmentFilteredRows = appointmentRows.filter((appointment) => {
    const patient = record(appointment.patientId);
    const query = appointmentSearch.trim().toLowerCase();
    return !query || [
      patientDisplayName(patient),
      patient.phone,
      appointment.type,
      ...servicesForAppointment(appointment).map((service) => service.name),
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
    return !query || [patientDisplayName(patient), patient.phone, followup.followUpDate]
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
    if (!matchedAppointmentPatient || forceNewFamilyMember) return;
    setPatientName(text(matchedAppointmentPatient.name));
    setPatientTitle(text(matchedAppointmentPatient.title) as PatientDraft["title"]);
    setPatientGender((text(matchedAppointmentPatient.gender) || null) as PatientInput["gender"]);
    setPatientAge(typeof matchedAppointmentPatient.age === "number" ? matchedAppointmentPatient.age : null);
    setPatientAddress(text(matchedAppointmentPatient.address));
    setForm((current) => ({ ...current, patientId: text(matchedAppointmentPatient._id) }));
  }, [forceNewFamilyMember, matchedAppointmentPatient]);

  useEffect(() => {
    const open = () => {
      setEditingId(""); setError(""); setPatientPhone(""); setForceNewFamilyMember(false); setPatientName(""); setPatientTitle(""); setPatientGender(null); setPatientAge(null); setPatientAddress("");
      setNewReferral(false); setPaymentMode("Cash"); setDiscount(""); bookingKey.current = crypto.randomUUID();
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
    const submittedPhone = patientPhone;
    const submittedName = patientName.trim();
    const submittedTitle = patientTitle;
    const submittedGender = patientGender;
    const submittedAge = patientAge;
    const submittedAddress = patientAddress.trim();
    if (!form.date) return setError("Choose an appointment date.");
    if (!form.serviceIds?.length) return setError("Select at least one consultation or procedure for this appointment.");
    if (!editingId && !discountValid) return setError("Enter a valid discount that does not exceed the service total.");
    if (!form.doctorName?.trim()) return setError("Choose a doctor.");
    if (!editingId && !/^\d{10}$/.test(submittedPhone)) return setError("Enter a valid 10-digit phone number.");
    if (!editingId && !submittedName) return setError("Enter the patient name.");
    if (!editingId && !submittedTitle) return setError("Choose a patient title before saving the appointment.");
    let patientId = form.patientId;
    let patientCreated = false;
    let patientUpdated = false;
    try {
      if (!editingId) {
        if (patientId) {
          const refreshedPatients = await patientsQuery.refetch();
          if (refreshedPatients.isError) throw refreshedPatients.error;
          const matched = rows(refreshedPatients.data).find((patient) =>
            patient.archived !== true && text(patient._id) === patientId,
          );
          if (!matched) throw new Error("The selected patient is no longer available. Choose a patient again.");
          const existingDraft = patientDraftFrom(matched);
          const updatedDraft: PatientInput = {
            ...existingDraft,
            title: submittedTitle || (existingDraft.title || undefined),
            dob: existingDraft.dob || null,
            name: submittedName,
            phone: storedIndianPhone(submittedPhone),
            gender: submittedGender,
            age: submittedAge,
            address: submittedAddress,
          };
          if (
            updatedDraft.name !== existingDraft.name ||
            updatedDraft.title !== existingDraft.title ||
            updatedDraft.gender !== existingDraft.gender ||
            updatedDraft.age !== existingDraft.age ||
            updatedDraft.address !== existingDraft.address
          ) {
            await updatePatient.mutateAsync({ id: patientId, data: updatedDraft });
            patientUpdated = true;
          }
        } else {
          const result = record(await createPatient.mutateAsync({
            data: {
              title: submittedTitle as PatientCreateInput["title"],
              name: submittedName,
              phone: storedIndianPhone(submittedPhone),
              gender: submittedGender,
              age: submittedAge,
              address: submittedAddress,
            },
          }));
          const patient = record(result.patient);
          patientId = text(patient._id);
          if (!patientId) throw new Error("Patient was created but could not be selected. Search the directory before trying again.");
          patientCreated = true;
          setForm((current) => ({ ...current, patientId }));
          await queryClient.invalidateQueries();
        }
      }
      if (!patientId) return setError("Choose a patient.");
      const variables = {
        ...form,
        patientId,
        type: appointmentTypeFromServices(form.serviceIds ?? [], clinicServices, form.type),
        isWalkIn: false,
        ...(!editingId ? {
          bookingKey: bookingKey.current,
          bookingPayment: { mode: paymentMode, discountPaise, totalPaise: bookingGross - discountPaise },
        } : {}),
      };
      if (editingId) await updateAppointment.mutateAsync({ id: editingId, data: variables });
      else await createAppointment.mutateAsync({ data: variables });
      notifySuccess(editingId ? "Appointment updated." : "Appointment saved.");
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
      serviceIds: Array.isArray(appointment.serviceIds) ? appointment.serviceIds.map((id: unknown) => text(id)).filter(Boolean) : [],
      note: text(appointment.note),
      isWalkIn: appointment.isWalkIn === true,
      doctorName: text(appointment.doctorName, "Megha Patil"),
      referralSource: text(appointment.referralSource),
      bookingKey: text(appointment.bookingKey) || undefined,
    });
    setPatientPhone(text(patient.phone).replace(/\D/g, "").slice(-10));
    setPatientName(text(patient.name));
    setPatientTitle(text(patient.title) as PatientDraft["title"]);
    setPatientGender((text(patient.gender) || null) as PatientInput["gender"]);
    setPatientAge(typeof patient.age === "number" ? patient.age : null);
    setPatientAddress(text(patient.address));
    setNewReferral(false);
    setFormOpen(true);
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function changeStatus(id: string, status: AppointmentStatusInput["status"]) {
    if (status === "Cancelled") {
      const appointment = rows(appointmentsQuery.data).find((item) => text(item._id) === id);
      setCancellationTarget({ id, patientName: patientDisplayName(record(appointment?.patientId), "this patient") });
      setCancellationReason("");
      setCancellationReasonError("");
      setStatusError("");
      return;
    }
    updateStatus.mutate({ id, data: { status, reason: "" } }, {
      onSuccess: () => { setStatusError(""); notifySuccess("Appointment status updated."); void queryClient.invalidateQueries(); },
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
        notifySuccess("Appointment cancelled.");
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
      patientName: patientDisplayName(patient, "this patient"),
      date: text(appointment.date),
      time: text(appointment.slot) || text(appointment.scheduledSlot),
    });
  }
  function confirmDeleteAppointment() {
    if (!pendingDeleteAppointment) return;
    deleteAppointment.mutate({ id: pendingDeleteAppointment.id }, {
      onSuccess: (result) => {
        setPendingDeleteAppointment(null);
        setDeleteAppointmentError("");
        notifySuccess(text(record(result).message, "Appointment and linked records deleted."));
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
            title={editingId ? "Edit appointment" : "New appointment"}
          />
          <form onSubmit={save} className="space-y-6">
            <section className="space-y-4">
              <div className="patient-editor-fields grid gap-5 md:grid-cols-2">
                <Field label="Phone number">
                  <div className="patient-phone-input">
                    <span className="patient-phone-prefix">+91</span>
                    <input className="input-control patient-phone-input-control" required type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" placeholder="98765 43210" aria-label="10-digit phone number" value={patientPhone} disabled={Boolean(editingId)} onChange={(event) => {
                      const value = event.target.value.replace(/\D/g, "").slice(0, 10);
                      setPatientPhone(value);
                      setForceNewFamilyMember(false);
                      setPatientName("");
                      setPatientTitle("");
                      setPatientGender(null);
                      setPatientAge(null);
                      setPatientAddress("");
                      setForm((current) => ({ ...current, patientId: "" }));
                      setError("");
                    }} />
                  </div>
                </Field>
                <Field label="Title"><Select aria-label="Patient title" data-testid="select-appointment-patient-title" required={!editingId} disabled={Boolean(editingId)} value={patientTitle} onChange={(value) => setPatientTitle(value as PatientDraft["title"])}><option value="">Choose title</option><option value="Mr">Mr</option><option value="Mrs">Mrs</option><option value="Miss">Miss</option><option value="Baby">Baby</option></Select></Field>
                <Field label="Patient name"><input className="input-control !rounded-none" required value={patientName} disabled={Boolean(editingId)} onChange={(event) => setPatientName(event.target.value)} /></Field>
                <Field label="Age"><input className="input-control patient-age-input !rounded-none" type="number" inputMode="numeric" min={0} max={120} step={1} value={patientAge ?? ""} disabled={Boolean(editingId)} onChange={(event) => setPatientAge(event.target.value === "" ? null : Number(event.target.value))} /></Field>
                <Field label="Gender"><Select className="!rounded-none" value={patientGender ?? ""} disabled={Boolean(editingId)} onChange={(value) => setPatientGender((value || null) as PatientInput["gender"])}><option value="">Not recorded</option><option>Female</option><option>Male</option><option>Other</option></Select></Field>
                <Field label="Address"><textarea className="input-control address-textarea !rounded-none" autoComplete="street-address" maxLength={1000} rows={3} value={patientAddress} disabled={Boolean(editingId)} onChange={(event) => setPatientAddress(event.target.value)} /></Field>
              </div>
              {patientsQuery.isError && <div className="space-y-2"><ErrorNotice error={patientsQuery.error} fallback="Patients could not be loaded." /><Button type="button" onClick={() => void patientsQuery.refetch()}>Retry patient lookup</Button></div>}
              {!editingId && patientPhone.length === 10 && patientsQuery.isLoading && <p role="status" data-testid="status-appointment-patient-check" className="text-sm text-muted-foreground">Checking patient records…</p>}
              {!editingId && patientPhone.length === 10 && !patientsQuery.isError && matchedAppointmentPatients.length === 0 && <p className="text-sm text-muted-foreground">A new patient record will be added when you save this appointment.</p>}
              {!editingId && patientPhone.length === 10 && matchedAppointmentPatients.length === 1 && (
                <div role="status" data-testid="status-appointment-family-phone" className="space-y-2 text-sm text-muted-foreground">
                  <p>{form.patientId === text(matchedAppointmentPatients[0]._id)
                    ? `${patientDisplayName(matchedAppointmentPatients[0])} is selected for this appointment.`
                    : "This number is already used by a patient. Register another family member or select the existing patient."}</p>
                  <button
                    type="button"
                    data-testid="button-toggle-family-patient"
                    aria-pressed={form.patientId !== text(matchedAppointmentPatients[0]._id)}
                    className="button-secondary"
                    onClick={() => form.patientId === text(matchedAppointmentPatients[0]._id)
                      ? startNewFamilyMember()
                      : chooseAppointmentPatient(matchedAppointmentPatients[0])}
                  >
                    {form.patientId === text(matchedAppointmentPatients[0]._id) ? "Register another family member" : "Use existing patient"}
                  </button>
                </div>
              )}
              {!editingId && patientPhone.length === 10 && matchedAppointmentPatients.length > 1 && (
                <div className="space-y-3 border border-border p-3" data-testid="appointment-family-patient-choices">
                  <p className="text-sm text-muted-foreground">Several patients share this number. Choose the patient for this appointment, or register a new family member.</p>
                  <div className="flex flex-wrap gap-2">
                    {matchedAppointmentPatients.map((patient) => {
                      const patientId = text(patient._id);
                      return <button key={patientId} type="button" data-testid={`button-select-family-patient-${patientId}`} aria-pressed={form.patientId === patientId} className={form.patientId === patientId ? "button-primary" : "button-secondary"} onClick={() => chooseAppointmentPatient(patient)}>{patientDisplayName(patient)} · {text(patient.patientId)}</button>;
                    })}
                    <button type="button" data-testid="button-new-family-member" aria-pressed={!form.patientId} className={!form.patientId ? "button-primary" : "button-secondary"} onClick={startNewFamilyMember}>Register new family member</button>
                  </div>
                </div>
              )}
            </section>
            <section className="space-y-4">
              <h2 className="appointment-form-section-title">Appointment details</h2>
              {appointmentOptionsQuery.isError && <div className="space-y-2"><ErrorNotice error={appointmentOptionsQuery.error} fallback="Doctor and reference choices could not be loaded." /><Button type="button" onClick={() => void appointmentOptionsQuery.refetch()}>Retry choices</Button></div>}
              <div className="grid gap-5 md:grid-cols-2">
                <div className="appointment-date-time-group md:col-span-2">
                  <Field label="Date"><input className="input-control !rounded-none" type="date" required value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value, slot: null }))} /></Field>
                  <Field label="Time (optional)"><input className="input-control !rounded-none" type="time" value={form.slot ?? ""} onChange={(event) => setForm((current) => ({ ...current, slot: event.target.value || null }))} /></Field>
                </div>
                <Field label="Doctor">
                  <Select value={form.doctorName ?? "Megha Patil"} onChange={(value) => setForm((current) => ({ ...current, doctorName: value }))}>
                    {[...new Set(["Megha Patil", ...(appointmentOptionsQuery.data?.doctors ?? []), form.doctorName ?? ""])].filter(Boolean).map((doctor) => <option key={doctor} value={doctor}>{doctor}</option>)}
                  </Select>
                </Field>
                <Field label="Reference">
                  <div className="space-y-2">
                    <Select value={newReferral ? "__new__" : (form.referralSource ?? "")} onChange={(value) => {
                      setNewReferral(value === "__new__");
                      setForm((current) => ({ ...current, referralSource: value === "__new__" ? "" : value }));
                    }}>
                      <option value="">Not provided</option>
                      {[...new Set(["Doctor", "Friend", "Google", ...(appointmentOptionsQuery.data?.referralSources ?? []), ...(!newReferral && form.referralSource ? [form.referralSource] : [])])].map((source) => <option key={source} value={source}>{source}</option>)}
                      <option value="__new__">Add new reference</option>
                    </Select>
                    {newReferral && <input className="input-control" maxLength={120} aria-label="New reference" placeholder="Enter reference" value={form.referralSource ?? ""} onChange={(event) => setForm((current) => ({ ...current, referralSource: event.target.value }))} />}
                  </div>
                </Field>
                <div className="md:col-span-2">
                  <Field label="Services for this visit">
                    <div className="space-y-3">
                      {clinicSettingsQuery.isLoading
                        ? <p className="text-sm text-muted-foreground">Loading clinic services…</p>
                        : clinicSettingsQuery.isError
                          ? <div className="space-y-2"><ErrorNotice error={clinicSettingsQuery.error} fallback="Clinic services could not be loaded." /><Button type="button" onClick={() => void clinicSettingsQuery.refetch()}>Retry clinic services</Button></div>
                          : <ClinicServiceSelector
                            services={clinicServices}
                            selectedIds={form.serviceIds ?? []}
                            testId="appointment-service"
                            compact
                            showPrices
                            keepOpenOnSelect
                            disabled={Boolean(editingId && form.bookingKey)}
                            onToggle={(id, selected) => setForm((current) => {
                              const next = new Set(current.serviceIds ?? []);
                              if (selected) next.add(id);
                              else next.delete(id);
                              return { ...current, serviceIds: [...next] };
                            })}
                          />}
                      {editingId && form.bookingKey && <p className="text-sm text-muted-foreground">Paid services cannot be changed while editing.</p>}
                      {selectedAppointmentServices.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Selected appointment services" data-testid="selected-appointment-services">
                        {selectedAppointmentServices.map((service) => <span key={text(service.id)} className="inline-flex min-h-8 items-center gap-1.5 border border-[#dfe7df] bg-[#f7faf6] px-2.5 text-xs font-medium">
                          {displayServiceName(service.name)} <span className="font-mono text-primary">{money(number(service.feePaise))}</span>
                        </span>)}
                      </div>}
                    </div>
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <Field label="Appointment note"><textarea className="input-control appointment-note-textarea !rounded-none" rows={3} value={form.note} onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))} /></Field>
                </div>
                {!editingId && <div className="md:col-span-2 space-y-3 border-t border-border pt-4">
                  <h2 className="appointment-form-section-title">Payment at booking</h2>
                  <div className="grid gap-5 md:grid-cols-2">
                    <Field label="Discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)} /></Field>
                    <Field label="Payment method"><Select value={paymentMode} onChange={(value) => setPaymentMode(value as typeof paymentMode)}><option>Cash</option><option>UPI</option><option>Card</option><option>Credit</option><option>Debit</option><option>Bank transfer</option></Select></Field>
                  </div>
                  <p className="text-sm">Service total: <strong>{money(bookingGross)}</strong> · Full payment to collect: <strong>{discountValid ? money(bookingGross - discountPaise) : "Invalid discount"}</strong></p>
                  <p className="text-sm text-muted-foreground">Saving records the full payment for the selected services.</p>
                </div>}
              </div>
            </section>
            {error && <ErrorNotice error={error} fallback="Appointment could not be saved." />}
            <div className="appointment-form-actions flex flex-wrap gap-3 border-t border-border pt-4">
              <Button type="submit" variant="primary" disabled={createPatient.isPending || updatePatient.isPending || createAppointment.isPending || updateAppointment.isPending || clinicSettingsQuery.isLoading || clinicSettingsQuery.isError || appointmentOptionsQuery.isLoading || appointmentOptionsQuery.isError || (!editingId && (patientsQuery.isLoading || patientsQuery.isError))}><Plus size={16} />{editingId ? "Save changes" : "Save appointment"}</Button>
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
        {statusError && <div className="mb-4"><ErrorNotice error={statusError} fallback="Status could not be changed." /></div>}
        {view !== "day" && !appointmentsQuery.isLoading && !appointmentsQuery.isError && <div className="appointment-calendar-scroll"><div className="appointment-calendar">
          <div className="appointment-calendar-weekdays">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="appointment-calendar-weekday">{day}</div>)}</div>
          <div className="appointment-calendar-days">{Array.from({ length: view === "week" ? 7 : 42 }, (_, index) => {
            const day = new Date(`${range.from}T12:00:00Z`); day.setUTCDate(day.getUTCDate() + index);
            const dayKey = day.toISOString().slice(0, 10);
            const dayAppointments = appointmentFilteredRows.filter((item) => text(item.date) === dayKey);
            return <button key={dayKey} type="button" aria-label={`${displayDate(dayKey)}, ${dayAppointments.length} appointments`} onClick={() => { setDate(dayKey); setView("day"); }} className={`appointment-calendar-day${dayKey === date ? " is-selected" : ""}${view === "month" && dayKey.slice(0, 7) !== date.slice(0, 7) ? " is-outside-month" : ""}`}><span className="appointment-calendar-day-number">{day.getUTCDate()}</span>{dayAppointments.slice(0, 2).map((item) => <span key={text(item._id)} className="appointment-calendar-day-event">{text(item.slot) || text(item.scheduledSlot) || "N/A"} · {patientDisplayName(record(item.patientId))}{number(item.sessionNumber) > 0 ? ` · ${number(item.sessionNumber)}/${number(item.sessionCount)}` : ""}</span>)}{dayAppointments.length > 2 && <span className="appointment-calendar-day-more">+{dayAppointments.length - 2} more</span>}</button>;
          })}</div>
        </div></div>}
        {appointmentsQuery.isLoading ? <LoadingBlock /> : appointmentsQuery.isError ? <ErrorNotice error={appointmentsQuery.error} fallback="Appointments could not be loaded." /> : appointmentFilteredRows.length === 0 ? <EmptyState title={appointmentSearch ? "No matching appointments" : "No appointments in this range"} detail={appointmentSearch ? "Try a different patient name, phone, visit type, or note." : "Select New appointment to book a visit or add a walk-in."} /> : <>
          <div className="table-scroll appointment-table-scroll"><table className="data-table appointment-table"><thead><tr><th>Date</th><th>Time</th><th>Patient</th><th>Visit</th><th>Notes</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {appointmentPageData.items.map((appointment) => {
            const patient = record(appointment.patientId);
            const appointmentServices = servicesForAppointment(appointment);
            const prescriptionRoute = routeWithSource(routeWithQuery("/prescriptions", {
              patientId: text(patient._id),
              appointmentId: text(appointment._id),
              serviceIds: appointmentServices.map((service) => text(service.id)).join(","),
            }), appointmentSourceRoute);
            return <tr key={text(appointment._id)}>
              <td>{displayDate(appointment.date)}</td>
              <td>{text(appointment.slot) || text(appointment.scheduledSlot) || "N/A"}</td>
              <td><Link href={routeWithSource(`/patients/${text(patient._id)}`, appointmentSourceRoute)} className="font-semibold hover:text-primary">{patientDisplayName(patient, "Unknown patient")}</Link> <DemoTag value={patient.isDemo || appointment.isDemo} />{Array.isArray(patient.allergies) && patient.allergies.length > 0 && <div className="mt-1 text-sm font-semibold text-destructive">Allergies: {(patient.allergies as string[]).join(", ")}</div>}</td>
              <td>{appointmentServices.length > 0
                ? <span data-testid={`text-appointment-services-${text(appointment._id)}`}>{appointmentServices.map((service) => displayServiceName(service.name)).join(", ")}</span>
                : "—"}{number(appointment.sessionNumber) > 0 && <span className="mt-1 block text-xs font-semibold text-primary" data-testid={`text-treatment-session-${text(appointment._id)}`}>Session {number(appointment.sessionNumber)} of {number(appointment.sessionCount)}</span>}</td>
              <td>{text(appointment.note) || "—"}</td>
              <td>{doctorOnly
                ? <span className="font-medium">{text(appointment.status)}</span>
                : <Select aria-label={`Status for ${patientDisplayName(patient, "patient")}`} className="appointment-status-select" value={text(appointment.status)} onChange={(value) => changeStatus(text(appointment._id), value as AppointmentStatusInput["status"])} disabled={updateStatus.isPending}><option>Booked</option><option>Waiting</option><option>In consultation</option><option>Completed</option><option>Cancelled</option><option>No-show</option></Select>}
              </td>
              <td>{doctorOnly
                ? <div className="appointment-row-actions">
                  <Link
                    href={prescriptionRoute}
                    className="button-secondary"
                    aria-label={`Create prescription for ${patientDisplayName(patient, "patient")}`}
                    title="Create prescription"
                    data-testid={`button-create-prescription-from-appointment-${text(appointment._id)}`}
                  ><img src={prescriptionsNavIcon} className="h-5 w-5 object-contain" alt="" aria-hidden="true" />Create prescription</Link>
                </div>
                : <div className="appointment-row-actions"><button type="button" className="icon-button" data-testid={`button-edit-appointment-${text(appointment._id)}`} aria-label={`Edit appointment for ${patientDisplayName(patient, "patient")}`} title="Edit appointment" disabled={["Completed", "Cancelled"].includes(text(appointment.status))} onClick={() => reschedule(appointment)}><Pencil size={18} aria-hidden="true" /></button>{canDeleteAppointments && <button type="button" className="icon-button" aria-label={`Delete appointment for ${patientDisplayName(patient, "patient")}`} title="Delete appointment and linked records" data-testid={`button-delete-appointment-${text(appointment._id)}`} disabled={deleteAppointment.isPending} onClick={() => requestAppointmentDelete(appointment)}><img src={`${import.meta.env.BASE_URL}icons/patient-delete.png`} className="h-5 w-5 object-contain" alt="" /></button>}</div>}
              </td>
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
            return <button key={dayKey} type="button" aria-label={`${displayDate(dayKey)}, ${dayFollowups.length} follow-ups`} onClick={() => { setFollowupDate(dayKey); setFollowupView("day"); }} className={`appointment-calendar-day${dayKey === followupDate ? " is-selected" : ""}${followupView === "month" && dayKey.slice(0, 7) !== followupDate.slice(0, 7) ? " is-outside-month" : ""}`}><span className="appointment-calendar-day-number">{day.getUTCDate()}</span>{dayFollowups.slice(0, 2).map((item) => <span key={text(item._id)} className="appointment-calendar-day-event">Follow-up · {patientDisplayName(record(item.patientId))}</span>)}{dayFollowups.length > 2 && <span className="appointment-calendar-day-more">+{dayFollowups.length - 2} more</span>}</button>;
          })}</div>
        </div></div>}
        {followupsQuery.isLoading ? <LoadingBlock /> : followupsQuery.isError ? <ErrorNotice error={followupsQuery.error} fallback="Follow-ups could not be loaded." /> : followupFilteredRows.length === 0 ? <EmptyState title={followupSearch ? "No matching follow-ups" : "No follow-ups found"} detail={followupSearch ? "Try a different patient name or phone number." : "Choose another date or range."} /> : <>
          <div className="table-scroll appointment-table-scroll"><table className="data-table appointment-table appointment-followup-table"><thead><tr><th>Patient</th><th>Phone</th><th>Follow-up date</th></tr></thead><tbody>{followupPageData.items.map((followup) => {
          const patient = record(followup.patientId);
          return <tr key={text(followup._id)}><td className="font-semibold">{patientDisplayName(patient)} <DemoTag value={followup.isDemo || patient.isDemo} /></td><td>{text(patient.phone)}</td><td>{displayDate(followup.followUpDate)}</td></tr>;
        })}</tbody></table></div>
          <Pagination total={followupFilteredRows.length} page={followupPageData.page} onPageChange={setFollowupPage} id="appointment-followups" label="Follow-ups" pageSize={APPOINTMENTS_PER_PAGE} />
        </>}
      </section>}
        </>
      )}
      {cancellationTarget && <ConfirmationDialog
        title={`Cancel appointment for ${cancellationTarget.patientName}?`}
        description="Enter the reason for cancellation. Issued invoices and recorded payments remain unchanged; cancelling does not issue a refund."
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
        description={`This permanently deletes the appointment${pendingDeleteAppointment.date ? ` on ${displayDate(pendingDeleteAppointment.date)}` : ""}${pendingDeleteAppointment.time ? ` at ${pendingDeleteAppointment.time}` : ""}. Any linked treatment course is deleted with all sessions. Linked prescriptions, invoices, payments, and return records are also deleted. The patient profile remains. Stock movement history is retained without invoice links, and current stock quantities are not changed.`}
        confirmLabel={deleteAppointment.isPending ? "Deleting…" : "Delete appointment and records"}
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

function prescriptionTypeLabel(prescription: ApiRow, services: ApiRow[]): string {
  const serviceIds = Array.isArray(prescription.serviceIds) ? prescription.serviceIds : [];
  const categories = new Set<string>(serviceIds
    .map((id) => services.find((service) => text(service.id) === text(id)))
    .filter((service): service is ApiRow => Boolean(service))
    .map((service) => text(service.category).toLowerCase() === "consultation" ? "Consultation" : "Procedure"));
  return ["Consultation", "Procedure"].filter((category) => categories.has(category)).join(" + ") || "—";
}

export function PrescriptionsPage() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const sessionQuery = useGetAdminSession();
  const doctorOnly = sessionQuery.data?.profile === "doctor";
  const isAdmin = sessionQuery.data?.role === "admin";
  const [patientId, setPatientId] = useState(() => new URLSearchParams(window.location.search).get("patientId") ?? "");
  const [appointmentId, setAppointmentId] = useState(() => new URLSearchParams(window.location.search).get("appointmentId") ?? "");
  const [filterPatientId, setFilterPatientId] = useState(() => new URLSearchParams(window.location.search).get("patientId") ?? "");
  const [searchPrescription, setSearchPrescription] = useState(() => new URLSearchParams(window.location.search).get("search") ?? "");
  const [prescriptionListType, setPrescriptionListType] = useState<"prescriptions" | "handwritten">(() => DIGITAL_WORKSPACE_ENABLED && new URLSearchParams(window.location.search).get("type") === "handwritten" ? "handwritten" : "prescriptions");
  const [prescriptionPage, setPrescriptionPage] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("page")) || 1));
  const [dateFrom, setDateFrom] = useState(() => new URLSearchParams(window.location.search).get("dateFrom") ?? "");
  const [dateTo, setDateTo] = useState(() => new URLSearchParams(window.location.search).get("dateTo") ?? "");
  const [dateRangeOpen, setDateRangeOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return sessionQuery.data?.profile === "doctor" || params.get("form") === "1" || Boolean(params.get("appointmentId"));
  });
  const showPrescriptionForm = doctorOnly || formOpen;
  const prescriptionFilterKey = useRef(`${dateFrom}|${dateTo}|${filterPatientId}|${prescriptionListType}|${searchPrescription}`);
  const [viewedPrescription, setViewedPrescription] = useState<ApiRow | null>(null);
  const [previousPrescriptionsOpen, setPreviousPrescriptionsOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [selectedPrescription, setSelectedPrescription] = useState<ApiRow | null>(null);
  const [pendingDeletePrescription, setPendingDeletePrescription] = useState<{id: string; patientName: string; prescriptionNo: string} | null>(null);
  const [deletePrescriptionError, setDeletePrescriptionError] = useState("");
  const [items, setItems] = useState<RxItemDraft[]>([emptyRxItem()]);
  const [serviceIds, setServiceIds] = useState<string[]>(() => {
    const values = new URLSearchParams(window.location.search).get("serviceIds") ?? "";
    return [...new Set(values.split(",").map((value) => value.trim()).filter(Boolean))];
  });
  const [handwriting, setHandwriting] = useState<HandwritingStroke[]>([]);
  const [handwritingPages, setHandwritingPages] = useState<HandwritingStroke[][]>([]);
  const [loadingPrescriptionId, setLoadingPrescriptionId] = useState("");
  const [complaints, setComplaints] = useState("");
  const [findings, setFindings] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [advice, setAdvice] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [treatmentScheduleEnabled, setTreatmentScheduleEnabled] = useState(false);
  const [treatmentFirstDate, setTreatmentFirstDate] = useState(() => dateAfterDays(1));
  const [treatmentDurationDays, setTreatmentDurationDays] = useState(7);
  const [treatmentFrequency, setTreatmentFrequency] = useState<TreatmentFrequency>("daily");
  const [selectedTreatmentWeekdays, setSelectedTreatmentWeekdays] = useState<number[]>([]);
  const [treatmentSlot, setTreatmentSlot] = useState("");
  const [error, setError] = useState("");
  const patientsQuery = useListPatients({});
  const prescriptionsQuery = useListPrescriptions(filterPatientId ? { patientId: filterPatientId } : {}, { query: { enabled: Boolean(sessionQuery.data && !doctorOnly) } });
  const patientPrescriptionsQuery = useListPrescriptions({ patientId }, { query: { enabled: (formOpen || showPrescriptionForm) && Boolean(patientId) } });
  const medicinesQuery = useListMedicines({});
  const settingsQuery = useGetClinicSettings();
  const createPrescription = useCreatePrescription();
  const updatePrescription = useUpdatePrescription();
  const deletePrescription = useDeletePrescription();
  const prescriptions = rows(prescriptionsQuery.data).filter((prescription) => {
    const patient = record(prescription.patientId);
    const query = searchPrescription.trim().toLowerCase();
    const matches = !query || [patientDisplayName(patient), patient.patientId, patient.phone, prescription.diagnosis].some((value) => text(value).toLowerCase().includes(query));
    const isHandwritten = Boolean(prescription.hasHandwriting);
    const matchesType = prescriptionListType === "handwritten" ? isHandwritten : !isHandwritten;
    const date = text(prescription.createdLocalDate);
    return matchesType && matches && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  });
  const prescriptionPageData = paginate(prescriptions, prescriptionPage);
  const prescriptionFromDate = parseFilterDate(dateFrom);
  const prescriptionToDate = parseFilterDate(dateTo);
  const selectedPrescriptionDateRange: DateRange | undefined = prescriptionFromDate ? { from: prescriptionFromDate, to: prescriptionToDate } : undefined;
  const prescriptionDateRangeLabel = dateFrom && dateTo
    ? `${filterDateLabel(dateFrom)} – ${filterDateLabel(dateTo)}`
    : dateFrom ? `${filterDateLabel(dateFrom)} – choose end date`
      : dateTo ? `Through ${filterDateLabel(dateTo)}` : "Choose a date range";
  const medicines = rows(medicinesQuery.data);
  const patientOptions = rows(patientsQuery.data)
    .filter((patient) => patient.archived !== true || text(patient._id) === patientId)
    .map((patient) => {
      const name = patientDisplayName(patient);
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
  const treatmentDates = treatmentDatesForPreview(treatmentFirstDate, treatmentDurationDays, treatmentFrequency, selectedTreatmentWeekdays);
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
      patientId: showPrescriptionForm ? patientId : filterPatientId,
      appointmentId: showPrescriptionForm ? appointmentId : null,
      serviceIds: showPrescriptionForm && appointmentId ? serviceIds.join(",") : null,
      form: showPrescriptionForm ? "1" : null,
      search: searchPrescription,
      type: prescriptionListType,
      page: prescriptionPage,
      dateFrom,
      dateTo,
    });
  }, [appointmentId, dateFrom, dateTo, filterPatientId, formOpen, patientId, prescriptionListType, prescriptionPage, searchPrescription, serviceIds, showPrescriptionForm]);

  useEffect(() => {
    const open = () => {
      resetForm();
      setPatientId("");
      setError("");
      setFormOpen(true);
    };
    window.addEventListener("skinveda:new-prescription", open);
    return () => window.removeEventListener("skinveda:new-prescription", open);
  }, []);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("skinveda:prescription-form-state", { detail: formOpen || showPrescriptionForm }));
  }, [formOpen, showPrescriptionForm]);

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
    setTreatmentScheduleEnabled(false);
    setTreatmentFirstDate(dateAfterDays(1));
    setTreatmentDurationDays(7);
    setTreatmentFrequency("daily");
    setSelectedTreatmentWeekdays([]);
    setTreatmentSlot("");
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
    setTreatmentScheduleEnabled(false);
    setTreatmentFirstDate(dateAfterDays(1));
    setTreatmentDurationDays(7);
    setTreatmentFrequency("daily");
    setSelectedTreatmentWeekdays([]);
    setTreatmentSlot("");
    setServiceIds(Array.isArray(source.serviceIds) ? source.serviceIds.map((id) => text(id)).filter(Boolean) : []);
    const oldItems: ApiRow[] = Array.isArray(source.items) ? (source.items as unknown[]).map((value) => record(value)) : [];
    setItems(oldItems.length ? oldItems.map((item) => ({
      medicineId: text(item.medicineId) || null,
      medicineName: text(item.medicineName),
      dose: text(item.dose),
      frequency: text(item.frequency, "1-0-0"),
      timing: text(item.timing),
      duration: text(item.duration, "7 days"),
      instructions: text(item.instructions),
    })) : [emptyRxItem()]);
    setViewedPrescription(null);
    setFormOpen(true);
    return true;
  }
  function repeatLast() {
    setError("");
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
    const completedItems = items.filter((item) => item.medicineName.trim());
    const cleanComplaints = normalizeBulletPoints(complaints);
    const cleanFindings = normalizeBulletPoints(findings);
    const cleanDiagnosis = normalizeBulletPoints(diagnosis);
    const cleanAdvice = normalizeBulletPoints(advice);
    const incompleteMedicine = completedItems.find((item) => !item.dose.trim() || !item.frequency.trim() || !item.duration.trim());
    if (incompleteMedicine) return setError("Complete the dose, frequency and duration for each medicine.");
    const cleanItems = completedItems.map((item) => ({
      medicineId: item.medicineId,
      medicineName: item.medicineName.trim(),
      dose: item.dose.trim(),
      frequency: item.frequency.trim(),
      timing: item.timing.trim(),
      duration: item.duration.trim(),
      instructions: item.instructions.trim(),
    }));
    if (!patientId) return setError("Choose a patient.");
    if (treatmentScheduleEnabled && !editingId && !selectedClinicServices.some((service) => text(service.category) !== "consultation")) return setError("Choose a procedure for the treatment schedule.");
    if (treatmentScheduleEnabled && !editingId && (!treatmentSlot || treatmentDates.length === 0)) return setError("Choose valid session dates, course length and time.");
    if (items.some((item) => !item.medicineName.trim() && (item.dose.trim() || item.timing.trim() || item.instructions.trim() || item.frequency !== "1-0-0" || item.duration !== "7 days"))) return setError("Choose a medicine for each started medicine row.");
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
      ...(!editingId && treatmentScheduleEnabled ? {
        treatmentSchedule: {
          firstDate: treatmentFirstDate,
          durationDays: treatmentDurationDays,
          frequency: treatmentFrequency,
          ...(treatmentFrequency === "selectedWeekdays" ? { weekdays: selectedTreatmentWeekdays } : {}),
          slot: treatmentSlot,
        },
      } : {}),
      serviceIds,
      items: cleanItems,
    };
    const mutation = editingId ? updatePrescription : createPrescription;
    mutation.mutate((editingId ? { id: editingId, data } : { data }) as never, {
      onSuccess: (result) => {
        const treatmentAppointments = record(result).treatmentAppointments;
        const sessionCount = Array.isArray(treatmentAppointments) ? treatmentAppointments.length : 0;
        notifySuccess(sessionCount
          ? `Prescription saved. ${sessionCount} treatment session appointments booked.`
          : "Prescription saved.");
        void queryClient.invalidateQueries();
         setLocation(getPrescriptionEditorReturnRoute(window.location.search, prescriptionHomeRoute));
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
  function requestPrescriptionDelete(prescription: ApiRow, patient: ApiRow) {
    if (!isAdmin || Boolean(prescription.isBilled) || number(prescription.billingRevision) > 0) return;
    setDeletePrescriptionError("");
    setPendingDeletePrescription({
      id: text(prescription._id),
      patientName: patientDisplayName(patient, "patient"),
      prescriptionNo: text(prescription.prescriptionNo),
    });
  }
  function confirmDeletePrescription() {
    if (!pendingDeletePrescription) return;
    const id = pendingDeletePrescription.id;
    deletePrescription.mutate({id}, {
      onSuccess: () => {
        setPendingDeletePrescription(null);
        setViewedPrescription((current) => text(current?._id) === id ? null : current);
        setSelectedPrescription((current) => text(current?._id) === id ? null : current);
        notifySuccess("Prescription deleted.");
        void queryClient.invalidateQueries();
      },
      onError: (mutationError) => setDeletePrescriptionError(errorMessage(mutationError, "Prescription could not be deleted.")),
    });
  }
  const printSettings = record(settingsQuery.data);
  const prescriptionPaperSize = text(record(printSettings.printPreferences).prescriptionPaper, "A4") === "A5" ? "A5" : "A4";
  const resolvePatient = (prescription: ApiRow | null) => {
    const patientRef = prescription?.patientId;
    const patientId = text(record(patientRef)._id, text(patientRef));
    return rows(patientsQuery.data).find((patient) => text(patient._id) === patientId) ?? record(patientRef);
  };
  const printPatient = resolvePatient(selectedPrescription);
  const viewedPatient = resolvePatient(viewedPrescription);
  const serviceRows = Array.isArray(printSettings.services) ? (printSettings.services as unknown[]).map(record) : [];
  const servicesFor = (prescription: ApiRow | null) => (Array.isArray(prescription?.serviceIds) ? prescription.serviceIds : [])
    .map((id) => serviceRows.find((service) => text(service.id) === text(id)))
    .filter((service): service is ApiRow => Boolean(service));
  const printServices = servicesFor(selectedPrescription);
  const viewedServices = servicesFor(viewedPrescription);
  const allergiesFor = (patient: ApiRow) => Array.isArray(patient.allergies) ? patient.allergies.map(String).filter(Boolean) : [];
  const printAllergies = allergiesFor(printPatient);
  const viewedAllergies = allergiesFor(viewedPatient);

  return pageFrame(
    <div className="prescription-page prescription-module">
      {!showPrescriptionForm && <PageTitle title={prescriptionListType === "handwritten" ? "Digital" : "Prescriptions"} />}
      {!showPrescriptionForm && DIGITAL_WORKSPACE_ENABLED && <PrescriptionAreaTabs active={prescriptionListType} onChange={setPrescriptionListType} />}
      {error && !showPrescriptionForm && <div className="mb-4"><ErrorNotice error={error} fallback="Prescription details could not be loaded." /></div>}
      {showPrescriptionForm && <div className="prescription-editor">
        <PageTitle title={editingId ? "Edit prescription" : "New prescription"} />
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
              {selectedClinicServices.map((service) => <span className="prescription-selected-service" key={text(service.id)}>
                <span>{displayServiceName(service.name)}</span>
                <button
                  type="button"
                  className="prescription-remove-service"
                  aria-label={`Remove ${displayServiceName(service.name)} from this prescription`}
                  title={`Remove ${displayServiceName(service.name)}`}
                  data-testid={`button-remove-prescription-service-${text(service.id)}`}
                  onClick={() => setServiceIds((current) => current.filter((id) => id !== text(service.id)))}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </span>)}
            </div>}
          </div>
        </section>
        <form onSubmit={submit} className="prescription-form">
          <section className="prescription-form-section" aria-labelledby="prescription-patient-title">
            <div className="prescription-section-heading">
              <div><h2 id="prescription-patient-title">Patient</h2><p>Select the patient for this prescription.</p></div>
            </div>
            <div className="prescription-fields-grid prescription-patient-grid">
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
              <div className="prescription-history-actions">
                <Button
                  type="button"
                  className="prescription-history-icon-button"
                  data-testid="button-view-previous-prescriptions"
                  disabled={!patientId || patientPrescriptionsQuery.isLoading || Boolean(loadingPrescriptionId) || (!previousPrescriptions.length && !patientPrescriptionsQuery.isError)}
                  title={!patientId ? "Choose a patient first" : patientPrescriptionsQuery.isError ? "Open history options and retry loading" : previousPrescriptions.length ? `View previous prescriptions (${previousPrescriptions.length})` : "No previous prescriptions for this patient"}
                  aria-label={!patientId ? "Choose a patient to view previous prescriptions" : `View previous prescriptions${previousPrescriptions.length ? ` (${previousPrescriptions.length})` : ""}`}
                  onClick={() => setPreviousPrescriptionsOpen(true)}
                >
                  <img src={previousPrescriptionIcon} alt="" aria-hidden="true" className="h-5 w-5 shrink-0 object-contain" />Previous
                </Button>
                <Button
                  type="button"
                  className="prescription-history-icon-button"
                  data-testid="button-repeat-last-prescription"
                  disabled={!patientId || patientPrescriptionsQuery.isLoading || patientPrescriptionsQuery.isError || !previousPrescriptions.length || Boolean(loadingPrescriptionId)}
                  title={!patientId ? "Choose a patient first" : previousPrescriptions.length ? "Copy the latest previous prescription into this draft" : "No previous prescription to repeat"}
                  aria-label="Repeat the latest prescription"
                  onClick={repeatLast}
                >
                  <img src={repeatPrescriptionIcon} alt="" aria-hidden="true" className="h-5 w-5 shrink-0 object-contain" />Repeat
                </Button>
              </div>
            </div>
            {appointmentId && <p className="prescription-inline-note">Linked to the selected appointment.</p>}
          </section>
          <section className="prescription-form-section" aria-labelledby="prescription-notes-title">
            <div className="prescription-section-heading">
              <div><h2 id="prescription-notes-title">Clinical notes</h2><p>Record the patient’s concerns, examination findings, diagnosis and advice.</p></div>
            </div>
            {DIGITAL_WORKSPACE_ENABLED && handwritingPages.some((page) => page.length > 0) && <p className="prescription-inline-note">This prescription includes handwriting. <Link className="font-semibold text-primary underline" href={routeWithSource(`/handwritten-prescriptions?prescriptionId=${encodeURIComponent(editingId)}`, getCurrentAppRoute())}>Open in Digital</Link></p>}
            <div className="prescription-clinical-grid">
              <Field label="Diagnosis"><PrescriptionBulletTextarea rows={4} className="input-control prescription-clinical-textarea" value={diagnosis} onChange={setDiagnosis} data-testid="textarea-prescription-diagnosis" /></Field>
              <Field label="Complaints"><PrescriptionBulletTextarea rows={4} className="input-control prescription-clinical-textarea" value={complaints} onChange={setComplaints} data-testid="textarea-prescription-complaints" /></Field>
              <Field label="Findings"><PrescriptionBulletTextarea rows={4} className="input-control prescription-clinical-textarea" value={findings} onChange={setFindings} data-testid="textarea-prescription-findings" /></Field>
              <Field label="Advice"><PrescriptionBulletTextarea rows={4} className="input-control prescription-clinical-textarea" value={advice} onChange={setAdvice} data-testid="textarea-prescription-advice" /></Field>
            </div>
          </section>
          <section className="prescription-form-section prescription-follow-up-section" aria-label="Prescription follow-up">
            <Field label="Follow-up date">
              <div className="flex flex-nowrap items-center gap-2">
                <div className="flex shrink-0 gap-2" aria-label="Quick follow-up dates">
                  {[15, 30].map((days) => {
                    const date = dateAfterDays(days);
                    return <Button
                      key={days}
                      type="button"
                      aria-pressed={followUpDate === date}
                      aria-label={`Set follow-up date ${days} days from today`}
                      data-testid={`button-follow-up-${days}-days`}
                      className={`whitespace-nowrap ${followUpDate === date ? "border-primary bg-[#eaf2ed] text-primary" : ""}`}
                      onClick={() => setFollowUpDate(date)}
                    >{days} days</Button>;
                  })}
                </div>
                <input className="input-control min-w-0 flex-1" type="date" value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} />
              </div>
            </Field>
          </section>
          {!editingId && <section className="prescription-form-section" aria-labelledby="treatment-sessions-title">
            <div className="prescription-section-heading">
              <h2 id="treatment-sessions-title">Treatment session bookings</h2>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#28675c]"
                checked={treatmentScheduleEnabled}
                data-testid="checkbox-schedule-treatment-sessions"
                onChange={(event) => setTreatmentScheduleEnabled(event.target.checked)}
              />
              Schedule treatment sessions
            </label>
            {treatmentScheduleEnabled && <>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Field label="First session date">
                  <input
                    className="input-control"
                    type="date"
                    min={todayString()}
                    required
                    value={treatmentFirstDate}
                    onChange={(event) => setTreatmentFirstDate(event.target.value)}
                    data-testid="input-treatment-first-date"
                  />
                </Field>
                <Field label="Course length (days)">
                  <input
                    className="input-control"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    minLength={1}
                    maxLength={2}
                    required
                    value={treatmentDurationDays}
                    onChange={(event) => setTreatmentDurationDays(Number(event.target.value))}
                    data-testid="input-treatment-duration"
                  />
                </Field>
                <Field label="Session frequency">
                  <Select
                    value={treatmentFrequency}
                    onChange={(value) => setTreatmentFrequency(value as TreatmentFrequency)}
                    data-testid="select-treatment-frequency"
                  >
                    <option value="daily">Daily</option>
                    <option value="alternateDays">Every other day</option>
                    <option value="selectedWeekdays">Choose weekdays</option>
                  </Select>
                </Field>
                <Field label="Time for each session">
                  <input
                    className="input-control"
                    type="time"
                    required
                    value={treatmentSlot}
                    onChange={(event) => setTreatmentSlot(event.target.value)}
                    data-testid="input-treatment-time"
                  />
                </Field>
              </div>
              {treatmentFrequency === "selectedWeekdays" && <div className="mt-4">
                <span className="mb-2 block text-sm font-semibold">Session days</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Choose treatment weekdays">
                  {weekdayOptions.map((weekday) => {
                    const selected = selectedTreatmentWeekdays.includes(weekday.value);
                    return <Button
                      key={weekday.value}
                      type="button"
                      aria-pressed={selected}
                      aria-label={weekday.label}
                      data-testid={`button-treatment-weekday-${weekday.value}`}
                      className={`min-h-11 min-w-12 ${selected ? "border-primary bg-[#eaf2ed] text-primary" : ""}`}
                      onClick={() => setSelectedTreatmentWeekdays((current) => selected
                        ? current.filter((day) => day !== weekday.value)
                        : [...current, weekday.value].sort((first, second) => first - second))}
                    >{weekday.shortLabel}</Button>;
                  })}
                </div>
              </div>}
              <div className="mt-3 flex flex-wrap gap-2" aria-label="Generated treatment session dates" data-testid="treatment-session-preview">
                {treatmentDates.map((date, index) => <span key={date} className="inline-flex min-h-9 items-center border border-border bg-[#f8faf7] px-3 text-sm">
                  Session {index + 1}: {displayDate(date)}
                </span>)}
              </div>
            </>}
          </section>}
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
          <div className="prescription-form-actions"><Button variant="primary" type="submit" disabled={createPrescription.isPending || updatePrescription.isPending}><ClipboardPlus size={16} />{editingId ? "Save version" : "Save prescription"}</Button><Button type="button" onClick={leaveForm}>Cancel</Button></div>
        </form>
      </div>}
      {!showPrescriptionForm && <><div className="prescription-list-filters">
            <Field label="Search"><span className="prescription-search-field"><Search size={17} aria-hidden="true" /><input className="input-control" placeholder="Name, patient ID, phone or diagnosis" value={searchPrescription} onChange={(event) => setSearchPrescription(event.target.value)} /></span></Field>
            <Field label="Date range" className="prescription-date-range-field">
              <Popover open={dateRangeOpen} onOpenChange={setDateRangeOpen}>
                <PopoverTrigger asChild>
                  <button type="button" className="patient-directory-date-trigger prescription-date-range-trigger" aria-label={`Prescription date range: ${prescriptionDateRangeLabel}`} aria-expanded={dateRangeOpen}>
                    <CalendarDays size={19} aria-hidden="true" />
                    <span>{prescriptionDateRangeLabel}</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" side="bottom" sideOffset={8} collisionPadding={12} className="patient-date-range-popover">
                  <CalendarPicker
                    className="patient-date-range-calendar"
                    mode="range"
                    selected={selectedPrescriptionDateRange}
                    defaultMonth={prescriptionFromDate ?? new Date()}
                    numberOfMonths={1}
                    onSelect={(range) => {
                      setDateFrom(range?.from ? filterDateValue(range.from) : "");
                      setDateTo(range?.to ? filterDateValue(range.to) : "");
                      setPrescriptionPage(1);
                      if (range?.from && range.to) setDateRangeOpen(false);
                    }}
                  />
                </PopoverContent>
              </Popover>
            </Field>
          </div>
            {prescriptionsQuery.isLoading ? <LoadingBlock /> : prescriptionsQuery.isError ? <ErrorNotice error={prescriptionsQuery.error} fallback="Prescriptions could not be loaded." /> : prescriptions.length === 0 ? <EmptyState title={prescriptionListType === "handwritten" ? "No handwritten Rx found" : "No prescriptions found"} detail="Saved prescriptions appear here." /> : <>
               <div className="table-scroll prescription-list-table-scroll"><table className="data-table prescription-list-table"><thead><tr><th>Date</th><th title="Patient ID">ID</th><th>Patient</th><th>Type</th><th>Actions</th></tr></thead><tbody>{prescriptionPageData.items.map((prescription) => {
            const patient = record(prescription.patientId);
            const billed = Boolean(prescription.isBilled) || number(prescription.billingRevision) > 0;
               return <tr key={text(prescription._id)}>
                 <td>{displayDate(prescription.createdLocalDate)}</td>
                 <td>{text(patient.patientId, "—")}</td>
                 <td className="font-semibold">{patientDisplayName(patient)} <DemoTag value={prescription.isDemo || patient.isDemo} /></td>
                 <td>{prescriptionTypeLabel(prescription, clinicServices)}</td>
                 <td><div className="prescription-table-actions">
                   <button type="button" className="icon-button prescription-action-icon" aria-label={`View prescription for ${patientDisplayName(patient, "patient")}`} title="View" disabled={Boolean(loadingPrescriptionId)} aria-busy={loadingPrescriptionId === text(prescription._id)} data-testid={`button-view-prescription-${text(prescription._id)}`} onClick={() => void openPrescription(prescription, "view")}>
                     {loadingPrescriptionId === text(prescription._id) ? <LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> : <img src={`${import.meta.env.BASE_URL}icons/patient-view.png`} className="h-5 w-5 object-contain" alt="" />}
                   </button>
                   <button type="button" className="icon-button prescription-action-icon" aria-label={`Edit prescription for ${patientDisplayName(patient, "patient")}`} title={billed ? "Billed prescriptions are read-only" : "Edit"} disabled={Boolean(loadingPrescriptionId) || billed} data-testid={`button-edit-prescription-${text(prescription._id)}`} onClick={() => void openPrescription(prescription, "edit")}>
                     <img src={`${import.meta.env.BASE_URL}icons/patient-edit.png`} className="h-5 w-5 object-contain" alt="" />
                   </button>
                   <button type="button" className="icon-button prescription-action-icon" aria-label={`Print prescription for ${patientDisplayName(patient, "patient")}`} title="Print" disabled={Boolean(loadingPrescriptionId)} data-testid={`button-print-prescription-${text(prescription._id)}`} onClick={() => void openPrescription(prescription, "print")}>
                     <Printer size={18} aria-hidden="true" />
                   </button>
                   {isAdmin && <button
                     type="button"
                     className="icon-button prescription-action-icon prescription-action-delete"
                     aria-label={`Delete prescription for ${patientDisplayName(patient, "patient")}`}
                     title={billed ? "Prescriptions with invoice history cannot be deleted" : "Delete prescription"}
                     disabled={Boolean(loadingPrescriptionId) || deletePrescription.isPending || billed}
                     data-testid={`button-delete-prescription-${text(prescription._id)}`}
                     onClick={() => requestPrescriptionDelete(prescription, patient)}
                   >
                     <Trash2 size={18} aria-hidden="true" />
                   </button>}
                 </div></td>
               </tr>;
           })}</tbody></table></div>
              <Pagination total={prescriptions.length} page={prescriptionPageData.page} onPageChange={setPrescriptionPage} id="prescriptions" label="Prescriptions" />
             </>}</>}
      {previousPrescriptionsOpen && <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/40 p-3 sm:p-4" onClick={(event) => { if (event.target === event.currentTarget) setPreviousPrescriptionsOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="previous-prescriptions-title" className="prescription-history-dialog">
          <div className="prescription-history-dialog-header">
            <h2 id="previous-prescriptions-title">Previous prescriptions</h2>
            <button type="button" className="icon-button prescription-history-close-button" aria-label="Close previous prescriptions" onClick={() => setPreviousPrescriptionsOpen(false)}><X size={18} aria-hidden="true" /></button>
          </div>
          {patientPrescriptionsQuery.isError ? <div className="mt-5"><ErrorNotice error={patientPrescriptionsQuery.error} fallback="Prescription history could not be loaded." /><Button type="button" className="mt-3" onClick={() => void patientPrescriptionsQuery.refetch()}>Retry</Button></div>
            : previousPrescriptions.length === 0 ? <p className="prescription-history-empty">No previous prescriptions for this patient.</p>
              : <div className="prescription-history-list" role="list">{previousPrescriptions.map((previous) => {
                const prescriptionDate = displayDate(previous.createdLocalDate);
                const prescriptionId = text(previous._id);
                const isLoading = loadingPrescriptionId === prescriptionId;
                return <div className="prescription-history-row" role="listitem" key={prescriptionId}>
                  <time>{prescriptionDate}</time>
                  <button
                    type="button"
                    className="icon-button prescription-history-view-button"
                    aria-label={`View prescription dated ${prescriptionDate}`}
                    title="View prescription"
                    data-testid={`button-view-history-prescription-${prescriptionId}`}
                    disabled={Boolean(loadingPrescriptionId)}
                    onClick={() => { setPreviousPrescriptionsOpen(false); void openPrescription(previous, "view"); }}
                  >
                    {isLoading ? <LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>;
              })}</div>}
        </section>
      </div>}
      {viewedPrescription && <div className="rx-preview-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/45 p-2 sm:p-4" onClick={(event) => { if (event.target === event.currentTarget) setViewedPrescription(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="prescription-view-title" className="rx-preview-dialog my-0 w-full">
          <div className="rx-preview-toolbar">
            <div className="min-w-0"><h2 id="prescription-view-title">Prescription preview</h2></div>
            <div className="rx-preview-actions">
              <Button type="button" onClick={() => printPrescription(viewedPrescription)}><Printer size={15} />Print</Button>
              <Button type="button" aria-label="Close prescription preview" onClick={() => setViewedPrescription(null)}>Close</Button>
            </div>
          </div>
          {Boolean(viewedPrescription.isBilled) && <div className="rx-preview-warning"><Notice type="warning">This prescription has been billed and is read-only.</Notice></div>}
          <div className={`rx-document-canvas${prescriptionPaperSize === "A5" ? " is-a5" : ""}`}>
            <div className={`rx-document-scale-frame${prescriptionPaperSize === "A5" ? " is-a5" : ""}`}>
              <PrescriptionDocument
                prescription={viewedPrescription}
                patient={viewedPatient}
                services={viewedServices}
                allergies={viewedAllergies}
                handwritingPages={DIGITAL_WORKSPACE_ENABLED ? viewedHandwritingPages : []}
                signatureImageDataUrl={text(record(printSettings.printPreferences).signatureImageDataUrl)}
                stampImageDataUrl={text(record(printSettings.printPreferences).stampImageDataUrl)}
                className={`rx-document-preview${prescriptionPaperSize === "A5" ? " paper-a5" : " paper-a4"}`}
              />
            </div>
          </div>
        </section>
      </div>}
      {pendingDeletePrescription && <ConfirmationDialog
        title={`Delete prescription for ${pendingDeletePrescription.patientName}?`}
        description={`This permanently deletes the unbilled prescription${pendingDeletePrescription.prescriptionNo ? ` ${pendingDeletePrescription.prescriptionNo}` : ""}. Prescriptions with invoice history cannot be deleted.`}
        confirmLabel={deletePrescription.isPending ? "Deleting…" : "Delete prescription"}
        cancelLabel="Keep prescription"
        onCancel={() => { setPendingDeletePrescription(null); setDeletePrescriptionError(""); }}
        onConfirm={confirmDeletePrescription}
        testId="delete-prescription"
        confirmDisabled={deletePrescription.isPending}
      >
        {deletePrescriptionError && <ErrorNotice error={deletePrescriptionError} fallback="Prescription could not be deleted." />}
      </ConfirmationDialog>}
      {selectedPrescription && <PrintPortal paperSize={prescriptionPaperSize}>
        <PrescriptionDocument
          prescription={selectedPrescription}
          patient={printPatient}
          services={printServices}
          allergies={printAllergies}
          handwritingPages={DIGITAL_WORKSPACE_ENABLED ? selectedHandwritingPages : []}
          signatureImageDataUrl={text(record(printSettings.printPreferences).signatureImageDataUrl)}
          stampImageDataUrl={text(record(printSettings.printPreferences).stampImageDataUrl)}
          className="print-only prescription-paper"
        />
      </PrintPortal>}
    </div>,
  );
}


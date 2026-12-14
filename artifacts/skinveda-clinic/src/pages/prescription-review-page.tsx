import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  getGetClinicSettingsQueryKey,
  getGetPatientQueryKey,
  getGetPrescriptionQueryKey,
  getListBillsQueryKey,
  getListPrescriptionsQueryKey,
  useGetClinicSettings,
  useGetPatient,
  useGetPrescription,
  useListBills,
  useListPrescriptions,
  type HandwritingStroke,
} from "@workspace/api-client-react";
import {
  ArrowUpRight,
  ArrowLeft,
  CalendarDays,
  Check,
  ClipboardList,
  Clock3,
  FileText,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { PrescriptionBilling } from "../components/prescription-billing";
import { HandwritingPreview } from "../components/prescription-handwriting";
import { ReceptionPrescriptionEditor, type ReceptionBillingDraft } from "../components/reception-prescription-editor";
import { Pagination, paginate } from "../components/pagination";
import skinVedaLogo from "@assets/image_1796997899164.png";
import {
  Button,
  EmptyState,
  ErrorNotice,
  LoadingBlock,
  Notice,
  PageTitle,
  Panel,
  displayDate,
  record,
  rows,
  text,
  todayString,
  type ApiRow,
} from "../components/clinic-ui";

function readId(value: unknown): string {
  return typeof value === "string" ? value : text(record(value)._id);
}

function dateTime(value: unknown): string {
  const raw = typeof value === "number" ? new Date(value).toISOString() : text(value);
  if (!raw) return "Not recorded";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function ReadonlyBlock({ label, value }: { label: string; value: unknown }) {
  const content = text(value).trim();
  return (
    <div className="min-w-0 border-l-2 border-[#c9dcd2] pl-3">
      <p className="text-[10px] font-bold uppercase tracking-[.13em] text-muted-foreground">{label}</p>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-foreground">{content || "Not recorded"}</p>
    </div>
  );
}

function PrescriptionRow({
  prescription,
  bill,
  billingUnavailable,
  onSelect,
}: {
  prescription: ApiRow;
  bill?: ApiRow;
  billingUnavailable: boolean;
  onSelect: () => void;
}) {
  const patient = record(prescription.patientId);
  const patientName = text(patient.name, "Patient details unavailable");
  const id = text(prescription._id);
  const patientCode = text(patient.patientId);
  const created = text(prescription.createdLocalDate) || text(prescription.createdAt);
  return (
    <button
      type="button"
      data-testid={`button-select-prescription-${id}`}
      onClick={onSelect}
      className="group grid w-full grid-cols-1 gap-3 rounded-xl border border-[#e3e9e3] bg-white px-4 py-3.5 text-left shadow-[0_3px_12px_rgba(37,62,50,.025)] transition hover:border-[#b8d2c1] hover:bg-[#f8faf7] sm:grid-cols-[minmax(0,1.4fr)_minmax(140px,.7fr)_minmax(190px,1fr)_auto] sm:items-center"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-[#273b35]" data-testid={`text-prescription-patient-${id}`}>{patientName}</p>
        <p className="mt-1 truncate font-mono text-[11px] tracking-wide text-muted-foreground">{patientCode || "Patient ID pending"} · {text(prescription.prescriptionNo, "Prescription ID pending")}</p>
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground sm:block">
        <span className="inline-flex items-center gap-1.5"><CalendarDays size={12} />{displayDate(created.slice(0, 10))}</span>
        <span className="sm:mt-1 sm:block">{Array.isArray(prescription.items) ? prescription.items.length : 0} medicines</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px]">
        <span className={`rounded-full px-2 py-1 font-semibold ${bill ? "bg-[#edf4ef] text-[#28675c]" : "bg-[#f4f3ed] text-[#786e51]"}`} data-testid={`status-invoice-${id}`}>
          {billingUnavailable ? "Invoice status unavailable" : bill ? `${text(bill.invoiceNo, "Invoice")} · ${text(bill.status, "Unknown")}` : "Not invoiced"}
        </span>
        {bill && Array.isArray(bill.lines) && bill.lines.some((value) => text(record(value).type) === "medicine") && (
          <span className={`rounded-full px-2 py-1 font-semibold ${Boolean(bill.medicinesProvided) ? "bg-[#edf4ef] text-[#28675c]" : "bg-[#fbf3e2] text-[#8b681f]"}`} data-testid={`status-medicines-${id}`}>
            {Boolean(bill.medicinesProvided) ? "Medicines provided" : "Medicines pending"}
          </span>
        )}
      </div>
      <ArrowUpRight size={16} className="hidden shrink-0 text-[#9aa7a0] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 sm:block" aria-hidden="true" />
    </button>
  );
}

function HandwrittenSheetPreview({ strokes, patient, settings, date }: {
  strokes: HandwritingStroke[];
  patient: ApiRow;
  settings: ApiRow;
  date: unknown;
}) {
  const clinic = record(settings.clinic);
  const doctor = record(settings.doctor);
  return (
    <div className="mx-auto max-w-[760px] overflow-hidden rounded-lg border border-[#cfdcd6] bg-white shadow-sm" data-testid="preview-doctor-prescription-sheet">
      <div className="select-none border-b border-[#cfdcd6] bg-[#fbfcfa]" data-testid="preview-sheet-header">
        <div className="grid grid-cols-[76px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 pt-4 sm:grid-cols-[100px_minmax(150px,1fr)_minmax(250px,auto)] sm:gap-4 md:px-6">
          <img src={skinVedaLogo} alt="SkinVeda clinic logo" className="h-auto max-h-[72px] w-[100px] object-contain" />
          <div className="min-w-0">
            <p className="font-display text-lg font-bold tracking-tight text-primary sm:text-xl">{text(clinic.name, "SkinVeda Skin, Hair and Laser Clinic")}</p>
            {text(clinic.address) && <p className="mt-0.5 text-xs text-muted-foreground">{text(clinic.address)}</p>}
          </div>
          <div className="col-span-2 min-w-0 border-t border-[#dfe7e2] pt-2 sm:col-span-1 sm:border-0 sm:pt-0 sm:text-right">
            <p className="font-semibold text-primary">{text(doctor.name, "Doctor name not set")}</p>
            <p className="text-xs leading-snug text-muted-foreground">{text(doctor.qualification)}</p>
            {text(doctor.registrationNumber) && <p className="mt-0.5 text-xs text-muted-foreground">Reg. No.: {text(doctor.registrationNumber)}</p>}
            {text(clinic.phone) && <p className="mt-0.5 text-xs font-semibold text-primary">For Appointment: {text(clinic.phone)}</p>}
          </div>
        </div>
        <div className="mx-4 mb-2 mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t border-[#dfe7e2] pt-3 text-sm sm:mx-6 md:mx-8" data-testid="preview-sheet-patient">
          <div className="min-w-0">
            <p className="font-semibold"><b>Name:</b> {text(patient.name, "Patient details unavailable")}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">S/B: {text(doctor.name)}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{text(patient.patientId) && <>Patient ID: {text(patient.patientId)}</>}{text(patient.patientId) && text(patient.phone) && " · "}{text(patient.phone) && <>Phone: {text(patient.phone)}</>}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground"><b>Age / Gender</b></p>
            <p className="font-semibold">{patient.age == null ? "—" : String(patient.age)} / {text(patient.gender, "—")}</p>
            <p className="mt-1 text-xs text-muted-foreground"><b>Date:</b> {displayDate(date)}</p>
          </div>
        </div>
      </div>
      {strokes.length > 0
        ? <HandwritingPreview strokes={strokes} className="mx-auto max-w-[760px]" />
        : <div className="aspect-[1000/1414] bg-white" aria-label="Blank handwritten prescription area" />}
    </div>
  );
}

export function PrescriptionReviewPage() {
  const queryClient = useQueryClient();
  const [location, setLocation] = useLocation();
  const [searchName, setSearchName] = useState("");
  const [searchId, setSearchId] = useState("");
  const [searchDate, setSearchDate] = useState("");
  const [activeQueue, setActiveQueue] = useState<"today" | "previous">("today");
  const [listPage, setListPage] = useState(1);
  const [handoffWarning, setHandoffWarning] = useState("");
  const locationPath = location.split("?")[0] || "/prescription-review";
  const legacyQueryId = new URLSearchParams(location.split("?")[1] || "").get("prescriptionId") || "";
  const routePrescriptionId = locationPath.match(/^\/prescription-review\/([^/]+)\/?$/)?.[1] ?? "";
  const selectedId = routePrescriptionId ? decodeURIComponent(routePrescriptionId) : legacyQueryId;
  const [receptionDraft, setReceptionDraft] = useState<ReceptionBillingDraft | null>(null);
  const handleReceptionDraftChange = useCallback((draft: ReceptionBillingDraft) => setReceptionDraft(draft), []);
  const listQuery = useListPrescriptions({}, {
    query: {
      queryKey: getListPrescriptionsQueryKey({}),
      refetchInterval: 30_000,
      refetchOnWindowFocus: true,
    },
  });
  const billsQuery = useListBills({}, {
    query: {
      queryKey: getListBillsQueryKey({}),
      refetchInterval: 30_000,
      refetchOnWindowFocus: true,
    },
  });
  const detailQuery = useGetPrescription(selectedId, {
    query: {
      enabled: Boolean(selectedId),
      queryKey: getGetPrescriptionQueryKey(selectedId),
      refetchInterval: selectedId ? 30_000 : false,
      refetchOnWindowFocus: true,
    },
  });
  const settingsQuery = useGetClinicSettings({
    query: {
      queryKey: getGetClinicSettingsQueryKey(),
      staleTime: 30_000,
      refetchInterval: 30_000,
      refetchOnWindowFocus: true,
    },
  });
  const prescription = record(detailQuery.data);
  const populatedPatient = record(prescription.patientId);
  const patientId = readId(prescription.patientId);
  const patientQuery = useGetPatient(patientId, {
    query: {
      enabled: Boolean(patientId),
      queryKey: getGetPatientQueryKey(patientId),
      refetchOnWindowFocus: true,
    },
  });
  const patient = record(patientQuery.data ?? populatedPatient);
  const prescriptionRows = rows(listQuery.data);
  const billForPrescription = useMemo(() => {
    const byPrescription = new Map<string, ApiRow>();
    for (const bill of rows(billsQuery.data)) {
      const prescriptionId = text(bill.prescriptionId);
      if (!prescriptionId || byPrescription.has(prescriptionId)) continue;
      byPrescription.set(prescriptionId, bill);
    }
    return byPrescription;
  }, [billsQuery.data]);
  const sortedPrescriptions = useMemo(() => [...prescriptionRows].sort((left, right) => {
    const leftDate = text(left.createdLocalDate) || text(left.createdAt).slice(0, 10);
    const rightDate = text(right.createdLocalDate) || text(right.createdAt).slice(0, 10);
    return rightDate.localeCompare(leftDate) || text(right.createdAt).localeCompare(text(left.createdAt));
  }), [prescriptionRows]);
  const filteredRows = useMemo(() => {
    const nameNeedle = searchName.trim().toLowerCase();
    const idNeedle = searchId.trim().toLowerCase();
    if (!nameNeedle && !idNeedle && !searchDate) return sortedPrescriptions;
    return sortedPrescriptions.filter((prescription) => {
      const patient = record(prescription.patientId);
      const prescriptionDate = text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10);
      const nameMatches = !nameNeedle || text(patient.name).toLowerCase().includes(nameNeedle);
      const idMatches = !idNeedle || [patient.patientId, prescription.prescriptionNo, prescription._id]
        .some((value) => text(value).toLowerCase().includes(idNeedle));
      return nameMatches && idMatches && (!searchDate || prescriptionDate === searchDate);
    });
  }, [sortedPrescriptions, searchDate, searchId, searchName]);
  const today = todayString();
  const todaysRows = filteredRows.filter((prescription) => (text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10)) === today);
  const previousRows = filteredRows.filter((prescription) => (text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10)) !== today);
  const visibleRows = activeQueue === "today" ? todaysRows : previousRows;
  const visiblePrescriptionPage = paginate(visibleRows, listPage);
  const todayCount = sortedPrescriptions.filter((prescription) => (text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10)) === today).length;
  const previousCount = sortedPrescriptions.length - todayCount;

  useEffect(() => {
    if (legacyQueryId && !routePrescriptionId) {
      setLocation(`/prescription-review/${encodeURIComponent(legacyQueryId)}`);
    }
  }, [legacyQueryId, routePrescriptionId, setLocation]);
  useEffect(() => {
    setListPage(1);
  }, [activeQueue, searchDate, searchId, searchName]);

  function selectPrescription(id: string) {
    setHandoffWarning("");
    setLocation(`/prescription-review/${encodeURIComponent(id)}`);
  }

  function returnToQueue() {
    setHandoffWarning("");
    setLocation("/prescription-review");
  }

  function handleReceptionSave(savedPrescription: ApiRow) {
    const nextId = text(savedPrescription._id);
    if (nextId && nextId !== selectedId) {
      setLocation(`/prescription-review/${encodeURIComponent(nextId)}`);
    }
  }

  async function refreshAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey({}) }),
      queryClient.invalidateQueries({ queryKey: getListBillsQueryKey({}) }),
      ...(selectedId ? [queryClient.invalidateQueries({ queryKey: getGetPrescriptionQueryKey(selectedId) })] : []),
      queryClient.invalidateQueries({ queryKey: getGetClinicSettingsQueryKey() }),
    ]);
  }

  const items = Array.isArray(prescription.items) ? prescription.items.map(record) : [];
  const serviceIds = Array.isArray(prescription.serviceIds) ? prescription.serviceIds.map(String) : [];
  const currentReceptionDraft = receptionDraft?.prescriptionId === text(prescription._id) ? receptionDraft : null;
  const billingItems = currentReceptionDraft?.items ?? items.map((item) => ({
    medicineId: text(item.medicineId) || null,
    medicineName: text(item.medicineName),
    quantity: typeof item.quantity === "number" ? item.quantity : Number(item.quantity) || 1,
  }));
  const billingServiceIds = currentReceptionDraft?.serviceIds ?? serviceIds;
  const settings = record(settingsQuery.data);
  const vitals = record(prescription.vitals);
  const handwriting = Array.isArray(prescription.handwriting) ? prescription.handwriting as HandwritingStroke[] : [];
  const billed = Boolean(prescription.isBilled) || Number(prescription.billingRevision) > 0;
  const hasClinicalNotes = Boolean(
    text(prescription.complaints) || text(prescription.findings) || text(prescription.diagnosis) ||
    text(prescription.advice) || text(prescription.procedures) || text(prescription.investigations) ||
    Object.keys(vitals).length,
  );
  const loadingDetail = Boolean(selectedId && detailQuery.isLoading);

  return (
    <div className="w-full px-4 pb-12 pt-5 sm:px-6 md:px-8">
      <PageTitle
        title={selectedId ? "Prescription details" : "Prescription review"}
        detail={selectedId ? "Review this patient’s saved prescription and complete the reception handoff." : "Choose today’s or a previous prescription to continue the handoff."}
        action={
          selectedId
            ? <Button type="button" data-testid="button-back-to-prescription-list" onClick={returnToQueue}><ArrowLeft size={15} />Back to prescriptions</Button>
            : <Button type="button" data-testid="button-refresh-prescription-review" onClick={() => void refreshAll()} disabled={listQuery.isFetching || detailQuery.isFetching}>
              <RefreshCw size={15} className={listQuery.isFetching || detailQuery.isFetching ? "animate-spin" : ""} />
              Refresh
            </Button>
        }
      />

      {handoffWarning && <div className="mb-4" role="alert"><Notice type="error">{handoffWarning}</Notice></div>}
      {selectedId && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dce8df] bg-[#f2f7f2] px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-primary shadow-sm"><ShieldCheck size={18} /></span>
          <div>
            <p className="text-sm font-semibold text-[#27483e]">Doctor’s handwriting stays intact</p>
            <p className="text-xs text-[#64756d]">Reception can update structured details, then invoice and complete the handoff below. Billed records remain read-only.</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d4e2d7] bg-white px-3 py-1.5 text-[11px] font-medium text-[#4d685a]">
          <Clock3 size={13} /> Live refresh · 30 sec
        </span>
      </div>}

      {!selectedId && <div className="mb-4 grid gap-2 sm:grid-cols-2" role="tablist" aria-label="Prescription date">
            <button
              type="button"
              role="tab"
              aria-selected={activeQueue === "today"}
              aria-controls="panel-prescriptions"
              data-testid="tab-todays-prescriptions"
              onClick={() => setActiveQueue("today")}
              className={`flex min-h-12 items-center justify-between rounded-lg border px-4 text-left text-sm font-semibold transition ${activeQueue === "today" ? "border-[#b8d2c1] bg-[#edf5ef] text-[#254f43]" : "border-[#e3e9e3] bg-white text-[#53675d] hover:bg-[#f8faf7]"}`}
            >
              <span>Today’s prescriptions</span><span className="rounded-full bg-white/80 px-2.5 py-1 text-xs">{todayCount}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeQueue === "previous"}
              aria-controls="panel-prescriptions"
              data-testid="tab-previous-prescriptions"
              onClick={() => setActiveQueue("previous")}
              className={`flex min-h-12 items-center justify-between rounded-lg border px-4 text-left text-sm font-semibold transition ${activeQueue === "previous" ? "border-[#b8d2c1] bg-[#edf5ef] text-[#254f43]" : "border-[#e3e9e3] bg-white text-[#53675d] hover:bg-[#f8faf7]"}`}
            >
              <span>Previous prescriptions</span><span className="rounded-full bg-white/80 px-2.5 py-1 text-xs">{previousCount}</span>
            </button>
          </div>}

      {!selectedId ? (
        <div className="space-y-4" data-testid="panel-prescription-queue">
          <div className="mb-5 grid gap-3 md:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#52675d]">Patient name</span>
              <span className="relative block"><Search size={15} className="field-icon !left-3" />
                <input aria-label="Search by patient name" data-testid="input-search-prescription-name" className="input-control !min-h-10 !rounded-lg !border-[#e2e7df] !bg-[#fafbf8] !pl-9 !text-xs" placeholder="Search name" value={searchName} onChange={(event) => setSearchName(event.target.value)} />
              </span>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#52675d]">Date</span>
              <input aria-label="Filter by prescription date" data-testid="input-filter-prescription-date" className="input-control !min-h-10 !rounded-lg !border-[#e2e7df] !bg-[#fafbf8] !text-xs" type="date" value={searchDate} onChange={(event) => {
                const value = event.target.value;
                setSearchDate(value);
                if (value) setActiveQueue(value === today ? "today" : "previous");
              }} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#52675d]">Patient or prescription ID</span>
              <input aria-label="Search by patient or prescription ID" data-testid="input-search-prescription-id" className="input-control !min-h-10 !rounded-lg !border-[#e2e7df] !bg-[#fafbf8] !text-xs" placeholder="Enter an ID" value={searchId} onChange={(event) => setSearchId(event.target.value)} />
            </label>
          </div>
          <div id="panel-prescriptions" role="tabpanel" data-testid="list-prescriptions">
            {listQuery.isLoading ? (
              <div className="space-y-2" aria-label="Loading prescriptions">
                {[0, 1, 2].map((item) => <div key={item} className="skeleton h-[70px] rounded-xl" />)}
              </div>
            ) : listQuery.isError ? (
              <div className="rounded-lg border border-[#efd0cc] bg-[#fff8f6] p-4">
                <ErrorNotice error={listQuery.error} fallback="Saved prescriptions could not be loaded." />
                <Button type="button" data-testid="button-retry-prescriptions" className="mt-3" onClick={() => void listQuery.refetch()}>Retry</Button>
              </div>
            ) : visibleRows.length === 0 ? (
              <EmptyState
                title={searchName.trim() || searchId.trim() || searchDate ? "No matching prescriptions" : activeQueue === "today" ? "No prescriptions for today" : "No previous prescriptions"}
                detail={searchName.trim() || searchId.trim() || searchDate ? "Try another patient name, date or ID." : "Prescriptions in this section will appear here when available."}
              />
            ) : (
              <div className="space-y-2" data-testid="list-prescriptions-items">
                {visiblePrescriptionPage.items.map((row) => <PrescriptionRow key={text(row._id)} prescription={row} bill={billForPrescription.get(text(row._id))} billingUnavailable={billsQuery.isError} onSelect={() => selectPrescription(text(row._id))} />)}
              </div>
            )}
            {!listQuery.isLoading && !listQuery.isError && visibleRows.length > 0 && <Pagination total={visibleRows.length} page={visiblePrescriptionPage.page} onPageChange={setListPage} id={`reception-${activeQueue}`} label={`${activeQueue} prescriptions`} />}
          </div>
          <div className="pt-2 text-[10px] text-muted-foreground">Updated {listQuery.dataUpdatedAt ? dateTime(listQuery.dataUpdatedAt) : "when opened"}</div>
        </div>
      ) : (
        <main className="min-w-0">
          {loadingDetail && (
            <section className="rounded-xl border border-[#e2e7df] bg-white p-5">
              <LoadingBlock label="Opening saved prescription" />
              <div className="mt-4 grid gap-3 sm:grid-cols-2"><span className="skeleton h-16 rounded-lg" /><span className="skeleton h-16 rounded-lg" /></div>
            </section>
          )}
          {selectedId && detailQuery.isError && (
            <section className="rounded-xl border border-[#e2e7df] bg-white p-5">
              <ErrorNotice error={detailQuery.error} fallback="This saved prescription could not be opened." />
              <Button type="button" className="mt-4" data-testid="button-retry-prescription-detail" onClick={() => void detailQuery.refetch()}>Retry loading record</Button>
            </section>
          )}
          {selectedId && !detailQuery.isLoading && !detailQuery.isError && detailQuery.data && (
            <div className="space-y-5 fade-in">
              <section className="overflow-hidden rounded-xl border border-[#dce5dc] bg-white shadow-[0_5px_22px_rgba(37,62,50,.045)]" data-testid="panel-prescription-record">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e7ece5] bg-[linear-gradient(110deg,#f3f7f1,#fbfaf5)] px-5 py-4 md:px-6">
                  <div>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d2e2d7] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.1em] text-primary"><Check size={12} /> Saved by doctor</span>
                      <span className="font-mono text-[10px] text-muted-foreground">VERSION {text(prescription.version, "—")}</span>
                    </div>
                    <h2 className="font-display text-2xl font-semibold tracking-[-.04em] text-[#273b35]">Prescription details</h2>
                    <p className="mt-1 text-xs text-muted-foreground" data-testid="text-prescription-created">Created {dateTime(prescription.createdAt)}</p>
                  </div>
                  <div className="rounded-lg border border-[#e3e8e1] bg-white/80 px-3 py-2 text-right">
                    <p className="text-[9px] font-bold uppercase tracking-[.14em] text-muted-foreground">Prescription ID</p>
                    <p className="mt-1 font-mono text-xs font-semibold text-[#39564b]" data-testid="text-prescription-id">{text(prescription.prescriptionNo, "Prescription ID pending")}</p>
                  </div>
                </div>

                <div className="grid gap-4 border-b border-[#e7ece5] px-5 py-4 sm:grid-cols-2 md:px-6">
                  <div className="flex min-w-0 gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#eaf2ed] text-primary"><UserRound size={19} /></span>
                    <div className="min-w-0">
                      <p className="text-[9px] font-bold uppercase tracking-[.14em] text-muted-foreground">Patient</p>
                      <p className="mt-0.5 truncate text-base font-semibold text-[#273b35]" data-testid="text-review-patient-name">{text(patient.name, "Patient details unavailable")}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{text(patient.patientId, "ID not recorded")} <span className="mx-1 text-[#c0c9c2]">/</span> {text(patient.phone, "Phone not recorded")}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#5c7067] sm:justify-end">
                    <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} className="text-primary" />{displayDate(text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10))}</span>
                    {text(patient.phone) && <a href={`tel:${text(patient.phone)}`} data-testid="link-call-patient" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"><Phone size={13} />Call patient</a>}
                  </div>
                </div>

                {!billed && <div className="px-5 pt-5 md:px-6">
                  <ReceptionPrescriptionEditor
                    prescription={prescription}
                    services={Array.isArray(settings.services) ? settings.services.map(record) : []}
                    servicesLoading={settingsQuery.isLoading}
                    servicesError={settingsQuery.isError}
                    onRetryServices={() => void settingsQuery.refetch()}
                    billed={billed}
                    onSaved={handleReceptionSave}
                    onPartialSave={setHandoffWarning}
                    onDraftChange={handleReceptionDraftChange}
                  />
                </div>}

                {billed && <>
                <div className="space-y-5 px-5 py-5 md:px-6">
                  {!hasClinicalNotes && <Notice type="info">No clinical notes or vitals were recorded on this prescription.</Notice>}
                  {(text(prescription.complaints) || text(prescription.findings) || text(prescription.diagnosis) || Object.keys(vitals).length > 0) && (
                    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                      <ReadonlyBlock label="Chief complaints" value={prescription.complaints} />
                      <ReadonlyBlock label="Examination findings" value={prescription.findings} />
                      <ReadonlyBlock label="Diagnosis" value={prescription.diagnosis} />
                      {Object.keys(vitals).length > 0 && (
                        <div className="min-w-0 border-l-2 border-[#c9dcd2] pl-3">
                          <p className="text-[10px] font-bold uppercase tracking-[.13em] text-muted-foreground">Vitals</p>
                          <div className="mt-1 flex flex-wrap gap-2">
                            {Object.entries(vitals).map(([key, value]) => <span key={key} data-testid={`text-vital-${key}`} className="rounded-md bg-[#f2f6f2] px-2 py-1 text-xs text-[#3d594e]"><span className="font-medium">{key.replace(/([A-Z])/g, " $1")}</span> {String(value)}</span>)}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {(text(prescription.procedures) || text(prescription.investigations) || text(prescription.advice) || text(prescription.followUpDate)) && (
                    <div className="grid gap-x-6 gap-y-4 border-t border-[#edf0eb] pt-4 sm:grid-cols-2">
                      <ReadonlyBlock label="Procedures" value={prescription.procedures} />
                      <ReadonlyBlock label="Investigations" value={prescription.investigations} />
                      <ReadonlyBlock label="Doctor’s advice" value={prescription.advice} />
                      <ReadonlyBlock label="Follow-up" value={prescription.followUpDate ? displayDate(prescription.followUpDate) : ""} />
                    </div>
                  )}
                </div>
              <Panel
                title="Prescribed medicines"
                detail={`${items.length} item${items.length === 1 ? "" : "s"} · saved exactly as prescribed`}
                className="rounded-xl border border-[#e2e7df] p-5 shadow-[0_4px_18px_rgba(37,62,50,.035)] md:p-6"
              >
                {items.length ? (
                  <div className="overflow-x-auto rounded-lg border border-[#e8ece6]">
                    <table className="w-full min-w-[680px] border-collapse text-left">
                      <thead className="bg-[#f6f8f4]">
                        <tr className="text-[9px] font-bold uppercase tracking-[.12em] text-[#708077]">
                          <th className="px-3 py-2.5">Medicine</th><th className="px-3 py-2.5">Dose / timing</th><th className="px-3 py-2.5">Frequency</th><th className="px-3 py-2.5">Duration</th><th className="px-3 py-2.5 text-right">Qty</th><th className="px-3 py-2.5">Instructions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item, index) => <tr key={`${text(item.medicineId)}-${index}`} data-testid={`row-prescribed-medicine-${index}`} className="border-t border-[#edf0eb] text-xs hover:bg-[#fbfcfa]">
                          <td className="px-3 py-3 font-semibold text-[#31483e]">{text(item.medicineName, "Medicine name unavailable")}</td>
                          <td className="px-3 py-3 text-[#53675d]">{[text(item.dose), text(item.timing)].filter(Boolean).join(" · ") || "—"}</td>
                          <td className="px-3 py-3 text-[#53675d]">{text(item.frequency, "—")}</td>
                          <td className="px-3 py-3 text-[#53675d]">{text(item.duration, "—")}</td>
                          <td className="px-3 py-3 text-right font-mono text-[#31483e]">{item.quantity == null ? "—" : String(item.quantity)}</td>
                          <td className="max-w-[180px] whitespace-pre-wrap px-3 py-3 text-[#53675d]">{text(item.instructions, "—")}</td>
                        </tr>)}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[#dfe7df] bg-[#fafbf8] px-4 py-5 text-center text-xs text-muted-foreground">No medicine items are attached to this prescription.</div>
                )}
                <p className="mt-3 flex items-center gap-1.5 text-[10px] text-[#7b8981]"><FileText size={12} /> Medicine names, directions and quantities are read-only here.</p>
              </Panel>
                </>}
              </section>

              {handwriting.length > 0 && (
                <Panel
                  title="Handwritten prescription"
                  detail="Full sheet preview from the doctor’s saved handwriting"
                  className="rounded-xl border border-[#e2e7df] p-5 shadow-[0_4px_18px_rgba(37,62,50,.035)] md:p-6"
                >
                  <div className="max-h-[680px] overflow-auto rounded-lg border border-[#e8ece6] bg-white">
                    <HandwrittenSheetPreview
                      strokes={handwriting}
                      patient={patient}
                      settings={settings}
                      date={text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10)}
                    />
                  </div>
                </Panel>
              )}

              {settingsQuery.isError ? (
                <section className="rounded-xl border border-[#e2e7df] bg-white p-5">
                  <ErrorNotice error={settingsQuery.error} fallback="Clinic services could not be loaded for billing." />
                  <Button type="button" data-testid="button-retry-clinic-settings" className="mt-4" onClick={() => void settingsQuery.refetch()}>Retry services</Button>
                </section>
              ) : settingsQuery.isLoading ? (
                <section className="rounded-xl border border-[#e2e7df] bg-white p-5"><LoadingBlock label="Loading clinic services for billing" /></section>
              ) : (
                <section className="rounded-xl border border-[#dce5dc] bg-white px-5 py-5 shadow-[0_5px_22px_rgba(37,62,50,.045)] md:px-6" data-testid="section-reception-billing">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#eaf2ed] text-primary"><ClipboardList size={16} /></span>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[.14em] text-primary">Reception handoff</p>
                      <h2 className="text-lg font-semibold text-[#273b35]">Invoice & fulfilment</h2>
                    </div>
                  </div>
                  <PrescriptionBilling
                    patientId={readId(prescription.patientId)}
                    prescriptionId={text(prescription._id)}
                    items={billingItems}
                    settings={settings}
                    serviceIds={billingServiceIds}
                    draftDirty={currentReceptionDraft?.dirty ?? false}
                    mode="receptionist"
                  />
                </section>
              )}
            </div>
          )}
        </main>
      )}
    </div>
  );
}


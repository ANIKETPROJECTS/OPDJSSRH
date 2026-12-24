import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import {
  getReturnRoute,
  normalizeInternalAppRoute,
  replaceCurrentQueryState,
  routeWithQuery,
  routeWithSource,
} from "../lib/navigation";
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
  CalendarDays,
  Phone,
  Printer,
  Search,
} from "lucide-react";
import { PrescriptionBilling } from "../components/prescription-billing";
import { HandwritingPreview } from "../components/prescription-handwriting";
import { PrintPortal } from "../components/print-portal";
import { ReceptionPrescriptionDetail } from "../components/reception-prescription-editor";
import { Pagination, paginate } from "../components/pagination";
import skinVedaLogo from "@assets/image_1796997899164.png";
import {
  Button,
  EmptyState,
  ErrorNotice,
  LoadingBlock,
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

function expectedInvoiceCategories(prescription: ApiRow, services: ApiRow[]): string[] {
  const expected = new Set<string>();
  const selectedServiceIds = new Set(
    Array.isArray(prescription.serviceIds) ? prescription.serviceIds.map(String) : [],
  );
  for (const service of services) {
    if (!selectedServiceIds.has(text(service.id))) continue;
    expected.add(text(service.category) === "consultation" ? "consultation" : "procedure");
  }
  if (Array.isArray(prescription.items) && prescription.items.length > 0) expected.add("medicine");
  return [...expected];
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

function PrescriptionRow({
  prescription,
  bills,
  requiredCategories,
  billingUnavailable,
  onSelect,
}: {
  prescription: ApiRow;
  bills: ApiRow[];
  requiredCategories: string[];
  billingUnavailable: boolean;
  onSelect: () => void;
}) {
  const patient = record(prescription.patientId);
  const patientName = text(patient.name, "Patient details unavailable");
  const id = text(prescription._id);
  const patientCode = text(patient.patientId);
  const created = text(prescription.createdLocalDate) || text(prescription.createdAt);
  const activeBills = bills.filter((bill) => bill.cancelledAt == null && text(bill.status) !== "Cancelled");
  const billingComplete =
    !billingUnavailable &&
    requiredCategories.length > 0 &&
    requiredCategories.every((category) => activeBills.some((bill) =>
      text(bill.invoiceCategory) === category || text(bill.invoiceCategory) === "mixed",
    )) &&
    activeBills.every((bill) => ["Paid", "Returned"].includes(text(bill.status)));
  return (
    <button
      type="button"
      data-testid={`button-select-prescription-${id}`}
      aria-label={`Open prescription for ${patientName}, ${displayDate(created.slice(0, 10))}, ${patientCode || "patient ID unavailable"}, ${text(prescription.prescriptionNo, "prescription ID unavailable")}`}
      onClick={onSelect}
      className="grid w-full min-w-[860px] grid-cols-[120px_125px_185px_minmax(180px,1fr)_125px] items-center gap-3 border-b border-[#e3e9e3] bg-white px-3 py-3 text-left text-xs transition hover:bg-[#f7faf7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#28675c]"
    >
      <span className="whitespace-nowrap text-[#53675d]" data-testid={`text-prescription-date-${id}`}>{displayDate(created.slice(0, 10))}</span>
      <span className="truncate font-mono text-[#53675d]" data-testid={`text-prescription-patient-id-${id}`}>{patientCode || "—"}</span>
      <span className="truncate font-mono tracking-wide text-[#53675d]" data-testid={`text-prescription-number-${id}`}>{text(prescription.prescriptionNo, "Pending")}</span>
      <span className="truncate text-sm font-semibold text-[#273b35]" data-testid={`text-prescription-patient-${id}`}>{patientName}</span>
      <span
        className={`inline-flex w-fit min-w-[88px] justify-center border px-2 py-1 font-semibold ${billingUnavailable ? "border-[#e3e9e3] bg-[#f5f6f4] text-[#65736c]" : billingComplete ? "border-[#d4e5da] bg-[#edf4ef] text-[#28675c]" : "border-[#eee5cf] bg-[#f7f3e9] text-[#786e51]"}`}
        data-testid={`status-invoice-${id}`}
      >
        {billingUnavailable ? "Unavailable" : billingComplete ? "Completed" : "Incomplete"}
      </span>
    </button>
  );
}

function HandwrittenSheetPreview({ strokes, patient, settings, date, print = false, breakAfter = false }: {
  strokes: HandwritingStroke[];
  patient: ApiRow;
  settings: ApiRow;
  date: unknown;
  print?: boolean;
  breakAfter?: boolean;
}) {
  const clinic = record(settings.clinic);
  const doctor = record(settings.doctor);
  return (
    <div
      className={print ? "print-only handwriting-print-page overflow-hidden rounded-lg border border-[#cfdcd6] bg-white" : "mx-auto max-w-[760px] overflow-hidden rounded-lg border border-[#cfdcd6] bg-white shadow-sm"}
      style={print ? { width: "100%", maxWidth: "none", breakAfter: breakAfter ? "page" : "auto" } : undefined}
      data-testid="preview-doctor-prescription-sheet"
    >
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
            <p className="text-xs text-muted-foreground"><b>Gender</b></p>
            <p className="font-semibold">{text(patient.gender, "—")}</p>
            <p className="mt-1 text-xs text-muted-foreground"><b>Date:</b> {displayDate(date)}</p>
          </div>
        </div>
      </div>
      {strokes.length > 0
        ? <HandwritingPreview strokes={strokes} className={print ? "handwriting-print" : "mx-auto max-w-[760px]"} />
        : <div className={`aspect-[1000/1414] bg-white ${print ? "handwriting-print" : ""}`} aria-label="Blank handwritten prescription area" />}
    </div>
  );
}

export function PrescriptionReviewPage() {
  const [location, setLocation] = useLocation();
  const initialParams = (() => {
    const current = new URLSearchParams(window.location.search);
    const source = normalizeInternalAppRoute(current.get("from"));
    const safeSource = source ? new URL(source, window.location.origin) : null;
    return safeSource ? safeSource.searchParams : current;
  })();
  const today = todayString();
  const [searchName, setSearchName] = useState(() => initialParams.get("name") ?? "");
  const [searchId, setSearchId] = useState(() => initialParams.get("id") ?? "");
  const [activeQueue, setActiveQueue] = useState<"today" | "previous">(() => initialParams.get("queue") === "previous" ? "previous" : "today");
  const [searchDate, setSearchDate] = useState(() => initialParams.get("date") ?? (activeQueue === "today" ? today : ""));
  const [listPage, setListPage] = useState(() => Math.max(1, Number(initialParams.get("page")) || 1));
  const filterKey = useRef(`${activeQueue}|${searchDate}|${searchId}|${searchName}`);
  const locationPath = location.split("?")[0] || "/prescription-review";
  const legacyQueryId = new URLSearchParams(location.split("?")[1] || "").get("prescriptionId") || "";
  const routePrescriptionId = locationPath.match(/^\/prescription-review\/([^/]+)\/?$/)?.[1] ?? "";
  const selectedId = routePrescriptionId ? decodeURIComponent(routePrescriptionId) : legacyQueryId;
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
      staleTime: 0,
      refetchOnWindowFocus: true,
    },
  });
  const patient = record(patientQuery.data ?? populatedPatient);
  const prescriptionRows = rows(listQuery.data);
  const settings = record(settingsQuery.data);
  const services = Array.isArray(settings.services) ? settings.services.map(record) : [];
  const billForPrescription = useMemo(() => {
    const byPrescription = new Map<string, ApiRow[]>();
    for (const bill of rows(billsQuery.data)) {
      const prescriptionId = text(bill.prescriptionId);
      if (!prescriptionId) continue;
      byPrescription.set(prescriptionId, [...(byPrescription.get(prescriptionId) ?? []), bill]);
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
  const todaysRows = filteredRows.filter((prescription) => (text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10)) === today);
  const previousRows = filteredRows.filter((prescription) => (text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10)) !== today);
  const visibleRows = activeQueue === "today" ? todaysRows : previousRows;
  const visiblePrescriptionPage = paginate(visibleRows, listPage);
  const todayCount = sortedPrescriptions.filter((prescription) => (text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10)) === today).length;
  const previousCount = sortedPrescriptions.length - todayCount;
  const queuePath = routeWithQuery("/prescription-review", {
    name: searchName,
    id: searchId,
    date: searchDate,
    queue: activeQueue,
    page: listPage,
  });
  const currentSource = normalizeInternalAppRoute(new URLSearchParams(window.location.search).get("from"));
  const queueSource = selectedId && currentSource
    ? normalizeInternalAppRoute(new URL(currentSource, window.location.origin).searchParams.get("from"))
    : currentSource;
  const queueRoute = queueSource ? routeWithSource(queuePath, queueSource) : queuePath;

  useEffect(() => {
    if (legacyQueryId && !routePrescriptionId) {
      setLocation(routeWithSource(`/prescription-review/${encodeURIComponent(legacyQueryId)}`, getReturnRoute(window.location.search, queueRoute)));
    }
  }, [legacyQueryId, queueRoute, routePrescriptionId, setLocation]);
  useEffect(() => {
    const key = `${activeQueue}|${searchDate}|${searchId}|${searchName}`;
    if (filterKey.current === key) return;
    filterKey.current = key;
    setListPage(1);
  }, [activeQueue, searchDate, searchId, searchName]);
  useEffect(() => {
    if (!selectedId) replaceCurrentQueryState({ name: searchName, id: searchId, date: searchDate, queue: activeQueue, page: listPage });
  }, [activeQueue, listPage, searchDate, searchId, searchName, selectedId]);

  function selectPrescription(id: string) {
    setLocation(routeWithSource(`/prescription-review/${encodeURIComponent(id)}`, queueRoute));
  }

  const items = Array.isArray(prescription.items) ? prescription.items.map(record) : [];
  const serviceIds = Array.isArray(prescription.serviceIds) ? prescription.serviceIds.map(String) : [];
  const billingItems = items.map((item) => ({
    medicineId: text(item.medicineId) || null,
    medicineName: text(item.medicineName),
    quantity: typeof item.quantity === "number" ? item.quantity : Number(item.quantity) || 1,
  }));
  const billingServiceIds = serviceIds;
  const legacyHandwriting = Array.isArray(prescription.handwriting) ? prescription.handwriting as HandwritingStroke[] : [];
  const handwritingPages = Array.isArray(prescription.handwritingPages) && prescription.handwritingPages.length > 0
    ? prescription.handwritingPages.map((page) => Array.isArray(page) ? page as HandwritingStroke[] : [])
    : legacyHandwriting.length > 0 ? [legacyHandwriting] : [];
  const loadingDetail = Boolean(selectedId && detailQuery.isLoading);

  return (
    <div className="receptionist-review-page w-full px-4 pb-12 pt-5 sm:px-6 md:px-8">
      {selectedId && <div className="mb-5 flex min-h-11 items-center justify-end gap-3 border-b border-[#dfe6df] pb-3">
        <span className="font-mono text-xs font-semibold tracking-wide text-[#53675d]" data-testid="text-prescription-id">{text(prescription.prescriptionNo, "Prescription ID pending")}</span>
      </div>}

      {!selectedId && <div className="mb-4 grid gap-2 sm:grid-cols-2" role="tablist" aria-label="Prescription date">
            <button
              type="button"
              role="tab"
              aria-selected={activeQueue === "today"}
              aria-controls="panel-prescriptions"
              data-testid="tab-todays-prescriptions"
              onClick={() => { setActiveQueue("today"); setSearchDate(today); }}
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
              onClick={() => { setActiveQueue("previous"); setSearchDate(""); }}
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
              <div className="overflow-x-auto" data-testid="list-prescriptions-items">
                <div className="min-w-[860px]">
                  <div className="grid grid-cols-[120px_125px_185px_minmax(180px,1fr)_125px] items-center gap-3 border-b border-[#cfdcd4] bg-[#f7faf7] px-3 py-2 text-[10px] font-bold uppercase tracking-[.08em] text-[#5b6e63]" aria-hidden="true">
                    <span>Date</span><span>Patient ID</span><span>Prescription ID</span><span>Patient name</span><span>Billing</span>
                  </div>
                  {visiblePrescriptionPage.items.map((row) => {
                    const id = text(row._id);
                    const bills = billForPrescription.get(id) ?? [];
                    return <PrescriptionRow
                      key={id}
                      prescription={row}
                      bills={bills}
                      requiredCategories={expectedInvoiceCategories(row, services)}
                      billingUnavailable={billsQuery.isError}
                      onSelect={() => selectPrescription(id)}
                    />;
                  })}
                </div>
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
          {selectedId && !detailQuery.isLoading && !detailQuery.isError && detailQuery.data && patientQuery.isLoading && (
            <section className="py-5" aria-label="Loading patient record">
              <LoadingBlock label="Loading patient record" />
              <div className="mt-4 grid gap-4 sm:grid-cols-2"><span className="skeleton h-12" /><span className="skeleton h-12" /></div>
            </section>
          )}
          {selectedId && !detailQuery.isLoading && !detailQuery.isError && detailQuery.data && patientQuery.isError && (
            <section className="py-5">
              <ErrorNotice error={patientQuery.error} fallback="Patient details could not be loaded." />
              <Button type="button" className="mt-4" data-testid="button-retry-review-patient" onClick={() => void patientQuery.refetch()}>Retry patient details</Button>
            </section>
          )}
          {selectedId && !detailQuery.isLoading && !detailQuery.isError && detailQuery.data && !patientQuery.isLoading && !patientQuery.isError && (!patientId || patientQuery.data) && (
            <div className="space-y-5 fade-in">
              <section className="prescription-review-record" data-testid="panel-prescription-record">
                <div className="prescription-review-record-meta">
                  <span className="inline-flex items-center gap-1.5 text-sm text-[#53675d]" data-testid="text-prescription-created"><CalendarDays size={14} />{dateTime(prescription.createdAt)}</span>
                  {text(patient.phone) && <a href={`tel:${text(patient.phone)}`} data-testid="link-call-patient" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary hover:underline"><Phone size={15} />Call patient</a>}
                </div>
                <ReceptionPrescriptionDetail
                  prescription={prescription}
                  patient={patient}
                  services={Array.isArray(settings.services) ? settings.services.map(record) : []}
                />
              </section>

              {handwritingPages.length > 0 && (
                <section className="prescription-review-handwriting" aria-labelledby="handwriting-review-title">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div><h2 id="handwriting-review-title" className="text-lg font-semibold text-[#273b35]">Handwritten prescription</h2><p className="text-xs text-[#68766f]">{handwritingPages.length} page{handwritingPages.length === 1 ? "" : "s"}</p></div>
                    <Button type="button" data-testid="button-print-handwriting" onClick={() => window.print()}><Printer size={15} />Print all pages</Button>
                  </div>
                  <div className="max-h-[680px] space-y-5 overflow-auto p-3" data-testid="reception-handwriting-pages">
                    {handwritingPages.map((strokes, index) => <section key={index} data-testid={`reception-handwriting-page-${index + 1}`}>
                      <p className="mx-auto mb-2 max-w-[760px] text-xs font-semibold text-muted-foreground">Page {index + 1} of {handwritingPages.length}</p>
                      <HandwrittenSheetPreview
                        strokes={strokes}
                        patient={patient}
                        settings={settings}
                        date={text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10)}
                      />
                    </section>)}
                  </div>
                  <PrintPortal paperSize={text(record(settings.printPreferences).prescriptionPaper, "A4")}>
                    {handwritingPages.map((strokes, index) => <HandwrittenSheetPreview
                      key={index}
                      strokes={strokes}
                      patient={patient}
                      settings={settings}
                      date={text(prescription.createdLocalDate) || text(prescription.createdAt).slice(0, 10)}
                      print
                      breakAfter={index < handwritingPages.length - 1}
                    />)}
                  </PrintPortal>
                </section>
              )}

              {settingsQuery.isError ? (
                <section className="rounded-xl border border-[#e2e7df] bg-white p-5">
                  <ErrorNotice error={settingsQuery.error} fallback="Clinic services could not be loaded for billing." />
                  <Button type="button" data-testid="button-retry-clinic-settings" className="mt-4" onClick={() => void settingsQuery.refetch()}>Retry services</Button>
                </section>
              ) : settingsQuery.isLoading ? (
                <section className="rounded-xl border border-[#e2e7df] bg-white p-5"><LoadingBlock label="Loading clinic services for billing" /></section>
              ) : (
                <section className="prescription-review-billing" data-testid="section-reception-billing">
                  <PrescriptionBilling
                    patientId={readId(prescription.patientId)}
                    prescriptionId={text(prescription._id)}
                    items={billingItems}
                    settings={settings}
                    serviceIds={billingServiceIds}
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


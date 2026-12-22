import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAddBillPayment,
  useCancelBill,
  useCreateBill,
  useCreatePrescriptionInvoices,
  useExportClinicData,
  useGetClinicSettings,
  useGetReport,
  useGetStock,
  getListBillsQueryKey,
  useListBills,
  useListMedicines,
  useListPatients,
  useListPrescriptions,
  useReturnBill,
  type BillInput,
  type GetReportParams,
} from "@workspace/api-client-react";
import { ChevronDown, CreditCard, Download, Eye, Plus, Printer, ReceiptText, RotateCcw } from "lucide-react";
import skinVedaLogo from "@assets/image_1796997899164.png";
import { ConfirmationDialog } from "../components/confirmation-dialog";
import { Pagination, paginate } from "../components/pagination";
import { BackButton } from "../components/back-button";
import { hasSafeReturnRoute, replaceCurrentQueryState } from "../lib/navigation";
import { PrintPortal } from "../components/print-portal";
import {
  type ApiRow,
  Button,
  DemoTag,
  demoSuffix,
  EmptyState,
  ErrorNotice,
  Field,
  LoadingBlock,
  Notice,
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

type LineDraft = {
  type: "medicine" | "service";
  medicineId: string;
  serviceId: string;
  batchId: string;
  quantity: number;
  discountPaise: number;
};
type PaymentDraft = { mode: "Cash" | "UPI" | "Card"; amount: string };
const emptyLine = (): LineDraft => ({ type: "medicine", medicineId: "", serviceId: "", batchId: "", quantity: 1, discountPaise: 0 });
const blankPayment = (): PaymentDraft => ({ mode: "Cash", amount: "" });
const reportTypes = [
  ["collections", "Collections"],
  ["sales-purchases-gst", "Sales, purchases & GST"],
  ["stock", "Stock valuation"],
  ["schedule-sales", "Schedule H / H1 sales"],
  ["dues", "Patient and supplier dues"],
  ["appointments", "Appointments"],
];

function pageFrame(children: ReactNode) {
  return <div className="w-full px-6 pb-12 pt-6 md:px-10">{children}</div>;
}

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadCsv(data: unknown, fileName: string, headerLabels: Record<string, string> = {}) {
  const result = record(data);
  const items = Array.isArray(result.items) ? result.items.map((value) => record(value)) : [];
  const headers = [...new Set(items.flatMap((item) => Object.keys(item).filter((key) => typeof item[key] !== "object")))];
  const quote = (value: unknown) => { const raw = String(value ?? ""); const safe = typeof value === "string" && /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw; return `"${safe.replaceAll('"', '""')}"`; };
  const csv = [headers.map((header) => quote(headerLabels[header] ?? header)).join(","), ...items.map((item) => headers.map((header) => quote(item[header])).join(","))].join("\r\n");
  downloadFile(fileName, csv, "text/csv;charset=utf-8");
}

function invoiceCategoryLabel(bill: ApiRow, services: ApiRow[]) {
  const category = text(bill.invoiceCategory);
  const labels: Record<string, string> = { consultation: "Consultation", procedure: "Procedure", medicine: "Medicines", other: "Procedure", mixed: "Mixed" };
  if (category && category !== "mixed") return labels[category] ?? "Other";
  const lines = Array.isArray(bill.lines) ? bill.lines as ApiRow[] : [];
  const categories = new Set(lines.map((line) => {
    if (line.type === "medicine") return "medicine";
    const service = services.find((entry) => text(entry.id) === text(line.serviceId));
    const serviceCategory = text(service?.category);
    return serviceCategory === "consultation" ? "consultation" : "procedure";
  }));
  return categories.size === 1 ? labels[[...categories][0] ?? ""] ?? "Other" : "Mixed";
}

function sortInvoiceRows(source: ApiRow[]) {
  const rank = (bill: ApiRow) => {
    const category = text(bill.invoiceCategory);
    if (category === "consultation") return 0;
    if (category === "procedure" || category === "other") return 1;
    if (category === "medicine") return 2;
    return 3;
  };
  return [...source].sort((left, right) => {
    const dateOrder = text(right.date).localeCompare(text(left.date));
    if (dateOrder) return dateOrder;
    const samePrescription = text(left.prescriptionId) && text(left.prescriptionId) === text(right.prescriptionId);
    if (samePrescription) return rank(left) - rank(right);
    const nameOrder = text(record(left.patientId).name).localeCompare(text(record(right.patientId).name));
    return nameOrder || text(left.invoiceNo).localeCompare(text(right.invoiceNo));
  });
}

function isDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function paymentDateKey(value: unknown): string {
  const raw = text(value);
  if (!raw) return "";
  if (isDateOnly(raw)) return raw;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw.slice(0, 10);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function paymentDateTimeLabel(value: unknown): string {
  const raw = text(value);
  if (!raw) return "—";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return displayDate(raw.slice(0, 10));
  const dateLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
  if (date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0) {
    return `${dateLabel} · Time not recorded`;
  }
  const timeLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  return `${dateLabel} · ${timeLabel}`;
}

function paymentDateFromUrl(): string {
  const value = new URLSearchParams(window.location.search).get("paymentDate") ?? "";
  return isDateOnly(value) ? value : "";
}

export function BillingPage() {
  const queryClient = useQueryClient();
  const [patientId, setPatientId] = useState("");
  const [walkInName, setWalkInName] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const [payments, setPayments] = useState<PaymentDraft[]>([blankPayment()]);
  const [billDiscount, setBillDiscount] = useState("");
  const [selectedBill, setSelectedBill] = useState<ApiRow | null>(null);
  const [printOnNextRender, setPrintOnNextRender] = useState(false);
  const [screen, setScreen] = useState<"list" | "create" | "view" | "action">("list");
  const [action, setAction] = useState<{ type: "payment" | "return" | "cancel"; bill: ApiRow; line?: ApiRow } | null>(null);
  const [actionAmount, setActionAmount] = useState("");
  const [actionReason, setActionReason] = useState("");
  const [actionMode, setActionMode] = useState<"Cash" | "UPI" | "Card">("Cash");
  const [actionPaymentDate, setActionPaymentDate] = useState(todayString());
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get("search") ?? "");
  const [statusFilter, setStatusFilter] = useState(() => new URLSearchParams(window.location.search).get("status") ?? "all");
  const [paymentDate, setPaymentDate] = useState(paymentDateFromUrl);
  const [invoiceTab, setInvoiceTab] = useState<"register" | "patients" | "payments">(() => {
    const value = new URLSearchParams(window.location.search).get("tab");
    return value === "patients" || value === "payments" ? value : paymentDateFromUrl() ? "payments" : "register";
  });
  const [invoiceCategoryTab] = useState<"consultation" | "procedure" | "pharmacy">(() => {
    const value = new URLSearchParams(window.location.search).get("category");
    return value === "procedure" || value === "pharmacy" ? value : "consultation";
  });
  const [invoicePage, setInvoicePage] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("page")) || 1));
  const [patientGroupPage, setPatientGroupPage] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("patientPage")) || 1));
  const [patientInvoicePage, setPatientInvoicePage] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("patientInvoicePage")) || 1));
  const [patientInvoiceScope, setPatientInvoiceScope] = useState<"latest" | "all">(() => new URLSearchParams(window.location.search).get("scope") === "latest" ? "latest" : "all");
  const [expandedPatientIds, setExpandedPatientIds] = useState<Set<string>>(() => new Set());
  const [prescriptionId, setPrescriptionId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [billRange, setBillRange] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const fallback = { from: `${todayString().slice(0, 7)}-01`, to: todayString() };
    const from = params.get("dateFrom") ?? "";
    const to = params.get("dateTo") ?? "";
    return { from: isDateOnly(from) ? from : fallback.from, to: isDateOnly(to) ? to : fallback.to };
  });
  const invoiceFilterKey = useRef(`${billRange.from}|${billRange.to}|${invoiceCategoryTab}|${invoiceTab}|${patientInvoiceScope}|${paymentDate}|${search}|${statusFilter}`);
  const patientsQuery = useListPatients({});
  const prescriptionsQuery = useListPrescriptions({});
  const medicinesQuery = useListMedicines({});
  const stockQuery = useGetStock();
  const settingsQuery = useGetClinicSettings();
  const billsQuery = useListBills(invoiceTab === "payments" ? { paymentDate: paymentDate || todayString() } : billRange, {
    query: { enabled: invoiceTab !== "patients", refetchInterval: 30_000, refetchOnWindowFocus: true },
  });
  const allPatientBillsQuery = useListBills({}, { query: { enabled: invoiceTab === "patients", queryKey: getListBillsQueryKey({}), refetchInterval: 30_000, refetchOnWindowFocus: true } });
  const createBill = useCreateBill();
  const createPrescriptionInvoices = useCreatePrescriptionInvoices();
  const addPayment = useAddBillPayment();
  const returnBill = useReturnBill();
  const cancelBill = useCancelBill();
  const patientRows = rows(patientsQuery.data).filter((patient) => patient.archived !== true);
  const prescriptionRows = rows(prescriptionsQuery.data);
  const medicineRows = rows(medicinesQuery.data).filter((medicine) => medicine.active !== false);
  const stockRows = rows(stockQuery.data);
  const settings = record(settingsQuery.data);
  const allServiceRows = Array.isArray(settings.services) ? settings.services.map((value) => record(value)) : [];
  const serviceRows = allServiceRows.filter((service) => service.active !== false);
  const flatBatches = useMemo(() => stockRows.flatMap((entry) => Array.isArray(entry.batches) ? entry.batches as ApiRow[] : []), [stockRows]);
  const filterBills = (source: ApiRow[]) => source.filter((bill) => {
    if (invoiceTab !== "payments" && statusFilter === "all" && Array.isArray(bill.replacedByInvoiceNos) && bill.replacedByInvoiceNos.length > 0) return false;
    const patient = record(bill.patientId);
    const query = search.trim().toLowerCase();
    const searchable = invoiceTab === "patients" ? [bill.invoiceNo] : [bill.invoiceNo, patient.name, patient.patientId, patient.phone, bill.walkInName];
    return (!query || searchable.some((value) => text(value).toLowerCase().includes(query))) && (statusFilter === "all" || text(bill.status) === statusFilter);
  });
  const filteredBills = sortInvoiceRows(filterBills(rows(billsQuery.data)));
  const allFilteredPatientBills = sortInvoiceRows(filterBills(rows(allPatientBillsQuery.data)));
  const patientGroups = new Map<string, { name: string; patientId: string; isDemo: unknown; bills: ApiRow[] }>();
  for (const bill of allFilteredPatientBills) {
    const patient = record(bill.patientId);
    const name = text(patient.name, text(bill.walkInName, "Walk-in"));
    const patientId = text(patient.patientId);
    const key = text(patient._id, `walk-in:${name}`);
    const group = patientGroups.get(key) ?? { name, patientId, isDemo: bill.isDemo || patient.isDemo, bills: [] };
    group.bills.push(bill);
    patientGroups.set(key, group);
  }
  const patientInvoiceGroups = [...patientGroups.entries()].map(([id, group]) => {
    const sortedBills = sortInvoiceRows(group.bills);
    const latestDate = text(sortedBills[0]?.date);
    const bills = patientInvoiceScope === "latest" && latestDate
      ? sortedBills.filter((bill) => text(bill.date) === latestDate)
      : sortedBills;
    return { id, ...group, bills, latestDate };
  }).filter((group) => group.bills.length > 0)
    .sort((left, right) => right.latestDate.localeCompare(left.latestDate) || left.name.localeCompare(right.name));
  const patientGroupPageData = paginate(patientInvoiceGroups, patientGroupPage);
  const displayedBills = filteredBills;
  const displayedBillsLoading = invoiceTab === "patients" ? allPatientBillsQuery.isLoading : billsQuery.isLoading;
  const displayedBillsError = invoiceTab === "patients" ? allPatientBillsQuery.isError : billsQuery.isError;
  const selectedPaymentDate = paymentDate || todayString();
  const paymentTransactions = filteredBills.flatMap((bill) => {
    const billPayments = Array.isArray(bill.payments) ? bill.payments as ApiRow[] : [];
    return billPayments
      .map((payment, index) => ({ bill, payment, index }))
      .filter(({ payment }) => paymentDateKey(payment.paidAt) === selectedPaymentDate);
  }).sort((left, right) => new Date(text(right.payment.paidAt)).getTime() - new Date(text(left.payment.paidAt)).getTime());
  const paymentPageData = paginate(paymentTransactions, invoicePage);
  const displayedPaymentTotal = paymentTransactions.reduce((sum, entry) => sum + number(entry.payment.amountPaise), 0);
  useEffect(() => {
    const key = `${billRange.from}|${billRange.to}|${invoiceCategoryTab}|${invoiceTab}|${patientInvoiceScope}|${paymentDate}|${search}|${statusFilter}`;
    if (invoiceFilterKey.current === key) return;
    invoiceFilterKey.current = key;
    setInvoicePage(1);
    setPatientGroupPage(1);
    setPatientInvoicePage(1);
  }, [billRange.from, billRange.to, invoiceCategoryTab, invoiceTab, patientInvoiceScope, paymentDate, search, statusFilter]);
  useEffect(() => {
    replaceCurrentQueryState({
      tab: invoiceTab,
      search,
      status: statusFilter,
      paymentDate: invoiceTab === "payments" ? paymentDate : null,
      dateFrom: billRange.from,
      dateTo: billRange.to,
      category: invoiceCategoryTab,
      page: invoicePage,
      patientPage: patientGroupPage,
      patientInvoicePage,
      scope: patientInvoiceScope,
    });
  }, [billRange.from, billRange.to, invoiceCategoryTab, invoicePage, invoiceTab, patientGroupPage, patientInvoicePage, patientInvoiceScope, paymentDate, search, statusFilter]);
  useEffect(() => {
    const open = () => { setScreen("create"); setPatientId(""); setWalkInName(""); setPrescriptionId(""); setLines([emptyLine()]); setPayments([blankPayment()]); setBillDiscount(""); setError(""); setSuccess(""); };
    window.addEventListener("skinveda:new-invoice", open);
    return () => window.removeEventListener("skinveda:new-invoice", open);
  }, []);
  useEffect(() => {
    if (!printOnNextRender || !selectedBill) return;
    const frame = window.requestAnimationFrame(() => {
      window.print();
      setPrintOnNextRender(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [printOnNextRender, selectedBill]);

  function selectInvoiceTab(tab: "register" | "patients" | "payments") {
    setInvoiceTab(tab);
    const url = new URL(window.location.href);
    if (tab === "payments") {
      const date = paymentDate || todayString();
      setPaymentDate(date);
      setStatusFilter("all");
      url.searchParams.set("paymentDate", date);
    } else {
      url.searchParams.delete("paymentDate");
    }
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function selectPaymentDate(value: string) {
    const date = isDateOnly(value) ? value : todayString();
    setPaymentDate(date);
    const url = new URL(window.location.href);
    url.searchParams.set("paymentDate", date);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function updateLine(index: number, patch: Partial<LineDraft>) {
    setLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  }
  function chooseMedicine(index: number, medicineId: string) {
    updateLine(index, { medicineId, batchId: "" });
  }
  function chooseService(index: number, serviceId: string) {
    updateLine(index, { serviceId, medicineId: "", batchId: "" });
  }
  function updatePayment(index: number, patch: Partial<PaymentDraft>) {
    setPayments((current) => current.map((payment, paymentIndex) => paymentIndex === index ? { ...payment, ...patch } : payment));
  }
  function loadPrescription(id: string) {
    setPrescriptionId(id);
    setPayments([blankPayment()]);
    setBillDiscount("");
    const prescription = prescriptionRows.find((item) => text(item._id) === id);
    if (!prescription) return;
    const patient = record(prescription.patientId);
    setPatientId(text(patient._id, text(prescription.patientId)));
    const rxItems = Array.isArray(prescription.items) ? prescription.items as ApiRow[] : [];
    const medicineLines: LineDraft[] = rxItems.filter((item) =>
      item.medicineId && medicineRows.some((medicine) => text(medicine._id) === text(item.medicineId)),
    ).map((item) => ({
      type: "medicine",
      medicineId: text(item.medicineId),
      serviceId: "",
      batchId: "",
      quantity: Math.max(1, number(item.quantity, 1)),
      discountPaise: 0,
    }));
    const selectedServiceIds = Array.isArray(prescription.serviceIds) ? prescription.serviceIds.map((id) => text(id)) : [];
    const serviceLines: LineDraft[] = selectedServiceIds.filter((id) => serviceRows.some((service) => text(service.id) === id)).map((id) => ({ type: "service", medicineId: "", serviceId: id, batchId: "", quantity: 1, discountPaise: 0 }));
    if (rxItems.length > medicineLines.length || selectedServiceIds.length > serviceLines.length) setError("Some prescription items or services are unavailable and were skipped. Review the invoice before saving.");
    const billLines = [...serviceLines, ...medicineLines];
    setLines(billLines.length ? billLines : [emptyLine()]);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!patientId && !walkInName.trim()) return setError("Choose a patient or enter a walk-in customer name.");
    if (!prescriptionId && lines.some((line) => line.type === "medicine" ? !line.medicineId : !line.serviceId)) return setError("Choose a medicine or clinic service for each line.");
    if (prescriptionId) {
      const prescription = prescriptionRows.find((item) => text(item._id) === prescriptionId);
      if (!prescription) return setError("The saved prescription could not be found. Refresh and try again.");
      const rxItems = Array.isArray(prescription.items) ? prescription.items as ApiRow[] : [];
      const includeMedicines = rxItems.some((item) => text(item.medicineId) || text(item.medicineName).trim());
      createPrescriptionInvoices.mutate({ id: prescriptionId, data: { includeMedicines } }, {
        onSuccess: (result) => {
          const createdCount = rows(result).length;
          setSuccess(`Created ${createdCount} separate category invoice${createdCount === 1 ? "" : "s"}. Record payment on each invoice individually.`);
          setLines([emptyLine()]);
          setPayments([blankPayment()]);
          setBillDiscount("");
          setPrescriptionId("");
          setWalkInName("");
          setInvoiceTab("register");
          setScreen("list");
          void queryClient.invalidateQueries();
        },
        onError: (mutationError) => setError(errorMessage(mutationError, "Separate category invoices could not be created.")),
      });
      return;
    }
    const billPayments = payments.filter((payment) => Number(payment.amount) > 0).map((payment) => ({
      mode: payment.mode,
      amountPaise: Math.round(Number(payment.amount) * 100),
    }));
    const data: BillInput = {
      patientId: patientId || null,
      walkInName: patientId ? "" : walkInName.trim(),
      prescriptionId: prescriptionId || null,
      discountPaise: Math.round(Number(billDiscount || 0) * 100),
      lines: lines.map((line) => ({
        type: line.type,
        medicineId: line.type === "medicine" ? line.medicineId : null,
        serviceId: line.type === "service" ? line.serviceId : null,
        batchId: line.batchId || null,
        quantity: line.quantity,
        discountPaise: line.discountPaise,
      })),
      payments: billPayments,
    };
    createBill.mutate({ data }, {
      onSuccess: (result) => {
        const saved = record(result);
        const patient = patientRows.find((entry) => text(entry._id) === patientId);
        setSelectedBill({ ...saved, patientId: patient ?? saved.patientId });
        setSuccess(`Invoice ${text(record(result).invoiceNo)} created. The server calculated GST and updated stock.`);
        setLines([emptyLine()]);
        setPayments([blankPayment()]);
        setBillDiscount("");
        setPrescriptionId("");
        setWalkInName("");
        setScreen("view");
        void queryClient.invalidateQueries();
      },
      onError: (mutationError) => setError(errorMessage(mutationError, "Bill could not be saved.")),
    });
  }
  function addBillPayment(bill: ApiRow) {
    setAction({ type: "payment", bill }); setActionAmount((number(bill.duePaise) / 100).toFixed(2)); setActionReason(""); setActionMode("Cash"); setActionPaymentDate(todayString()); setError("");
  }
  function recordReturn(bill: ApiRow, targetLine?: ApiRow) {
    const saleLines = Array.isArray(bill.lines) ? (bill.lines as ApiRow[]).filter((line) => line.type === "medicine" && line.batchId) : [];
    const line = targetLine ?? saleLines[0];
    if (!line) return setError("This bill has no medicine batch that can be returned.");
    setAction({ type: "return", bill, line }); setActionAmount(""); setActionReason(""); setError(""); setScreen("action");
  }
  function printInvoice(bill: ApiRow) {
    setSelectedBill(bill);
    setPrintOnNextRender(true);
  }
  function submitAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    setError("");
    const amount = Number(actionAmount);
    if (action.type !== "cancel" && (!Number.isFinite(amount) || amount <= 0 || (action.type === "return" && !Number.isInteger(amount)))) return setError("Enter a valid positive amount.");
    if (action.type === "payment" && Math.abs(amount * 100 - Math.round(amount * 100)) > 0.0001) return setError("Enter a payment amount with up to two decimal places.");
    if (action.type !== "payment" && !actionReason.trim()) return setError("Enter a reason.");
    if (action.type === "payment" && !/^\d{4}-\d{2}-\d{2}$/.test(actionPaymentDate)) return setError("Choose a valid payment date.");
    const done = (message: string) => { setSuccess(message); setScreen("list"); setAction(null); setSelectedBill(null); void queryClient.invalidateQueries(); };
    const fail = (failure: unknown) => setError(errorMessage(failure, "Billing action could not be completed."));
    if (action.type === "payment") {
      const amountPaise = Math.round(amount * 100);
      if (amountPaise > number(action.bill.duePaise)) return setError("Payment exceeds the outstanding balance.");
      addPayment.mutate({ id: text(action.bill._id), data: { payments: [{ mode: actionMode, amountPaise, paidAt: actionPaymentDate }] } }, { onSuccess: () => done(amountPaise === number(action.bill.duePaise) ? "Invoice fully paid and payment recorded." : "Partial payment recorded for this invoice."), onError: fail });
    } else if (action.type === "return") {
      returnBill.mutate({ id: text(action.bill._id), data: { items: [{ batchId: text(action.line?.batchId), quantity: amount }], reason: actionReason.trim() } }, { onSuccess: () => done("Return recorded and stock restored. Any refund due is shown in the register."), onError: fail });
    } else {
      cancelBill.mutate({ id: text(action.bill._id), data: { reason: actionReason.trim() } }, { onSuccess: () => done("Invoice cancelled and remaining medicine stock restored. Handle any refund separately."), onError: fail });
    }
  }

  const calculateEstimate = () => {
    const bases = lines.map((line) => {
      const medicine = medicineRows.find((item) => text(item._id) === line.medicineId);
      const service = serviceRows.find((item) => text(item.id) === line.serviceId);
      const batch = line.batchId ? flatBatches.find((item) => text(item._id) === line.batchId) : flatBatches.filter((item) => text(item.medicineId) === line.medicineId && text(item.expiry) >= todayString() && number(item.quantity) >= line.quantity).sort((a, b) => text(a.expiry).localeCompare(text(b.expiry)) || text(a.createdAt).localeCompare(text(b.createdAt)))[0];
      const priceIncludesGst = line.type === "medicine";
      const gross = (priceIncludesGst ? number(batch?.mrpPaise) : number(service?.feePaise)) * line.quantity;
      return { base: Math.max(0, gross - Math.min(gross, line.discountPaise)), gst: priceIncludesGst ? number(medicine?.gstPercent) : number(service?.gstPercent), priceIncludesGst };
    });
    const baseTotal = bases.reduce((sum, line) => sum + line.base, 0);
    const discount = Math.min(baseTotal, Math.max(0, Math.round(Number(billDiscount || 0) * 100)));
    const allocations = bases.map((line) => baseTotal ? Math.floor(discount * line.base / baseTotal) : 0);
    let remaining = discount - allocations.reduce((sum, amount) => sum + amount, 0);
    for (let i = 0; i < bases.length && remaining > 0; i++) { const extra = Math.min(bases[i].base - allocations[i], remaining); allocations[i] += extra; remaining -= extra; }
    return bases.reduce((sum, line, index) => {
      const afterDiscount = Math.max(0, line.base - allocations[index]);
      if (line.priceIncludesGst) return sum + afterDiscount;
      return sum + afterDiscount + Math.round(afterDiscount * line.gst / 100);
    }, 0);
  };
  const actionDuePaise = action?.type === "payment" ? number(action.bill.duePaise) : 0;
  const actionEnteredPaise = Math.round(Number(actionAmount) * 100);
  const actionRemainingPaise = Math.max(0, actionDuePaise - (Number.isFinite(actionEnteredPaise) ? actionEnteredPaise : 0));
  const printClinic = record(settings.clinic);
  const printDoctor = record(settings.doctor);

  function renderRegister(invoiceRows: ApiRow[]) {
    const groups = new Map<string, ApiRow[]>();
    for (const bill of invoiceRows) {
      const prescription = text(bill.prescriptionId, text(record(bill.prescriptionId)._id));
      const key = prescription ? `prescription:${prescription}` : `invoice:${text(bill._id)}`;
      groups.set(key, [...(groups.get(key) ?? []), bill]);
    }
    const grouped = [...groups.entries()];
    const page = paginate(grouped, invoicePage);
    return <><div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Patient</th><th>Invoices</th><th>Total</th><th>Actions</th></tr></thead><tbody>
      {page.items.map(([key, bills]) => {
        const first = bills[0]!;
        const patient = record(first.patientId);
        return <tr key={key}>
          <td>{displayDate(first.date)}</td>
          <td>{text(patient.name, text(first.walkInName, "Walk-in"))} <DemoTag value={first.isDemo || patient.isDemo} /></td>
          <td>{bills.map((bill) => <div key={text(bill._id)} className="mb-2"><strong>{invoiceCategoryLabel(bill, allServiceRows)}</strong><div className="text-sm text-muted-foreground">{text(bill.invoiceNo)} · {text(bill.status)}</div>{number(bill.refundDuePaise) > 0 && <div className="text-sm text-destructive">Refund to handle: {money(number(bill.refundDuePaise))}</div>}</div>)}</td>
          <td>{money(bills.reduce((sum, bill) => sum + number(bill.totalPaise), 0))}</td>
          <td><div className="flex flex-col gap-2">{bills.map((bill) => <div key={text(bill._id)} className="flex flex-wrap items-center gap-2">
            <button type="button" className="icon-button" aria-label={`View ${invoiceCategoryLabel(bill, allServiceRows)} invoice ${text(bill.invoiceNo)}`} title={`View ${invoiceCategoryLabel(bill, allServiceRows)} invoice`} onClick={() => { setSelectedBill(bill); setScreen("view"); }}><Eye size={18} /></button>
            <button type="button" className="icon-button" aria-label={`Print ${text(bill.invoiceNo)}`} title="Print invoice" onClick={() => printInvoice(bill)}><Printer size={18} /></button>
            {bill.status !== "Cancelled" && bill.status !== "Returned" && number(bill.duePaise) > 0 && <button type="button" className="icon-button" aria-label={`Record payment for ${text(bill.invoiceNo)}`} title="Record payment" onClick={() => addBillPayment(bill)}><CreditCard size={18} /></button>}
            {bill.status !== "Cancelled" && bill.status !== "Returned" && Array.isArray(bill.lines) && (bill.lines as ApiRow[]).filter((line) => line.type === "medicine").map((line, index) => <button key={index} type="button" className="icon-button" aria-label={`Return ${text(line.name, "medicine")}`} title={`Return ${text(line.name, "medicine")}`} onClick={() => recordReturn(bill, line)}><RotateCcw size={18} /></button>)}
          </div>)}</div></td>
        </tr>;
      })}
    </tbody></table></div><Pagination total={grouped.length} page={page.page} onPageChange={setInvoicePage} id="billing-register" label="Visits" /></>;
  }

  function renderInvoiceTable(invoiceRows: ApiRow[], showPatientColumn: boolean, id: string, page: number, onPageChange: (page: number) => void) {
    const pageData = paginate(invoiceRows, page);
    return <><div className="table-scroll"><table className="data-table"><thead><tr><th>Invoice / date</th><th>Category</th>{showPatientColumn && <th>Patient</th>}<th>Total</th><th>Status</th><th>Actions</th></tr></thead><tbody>{pageData.items.map((bill) => {
      const patient = record(bill.patientId);
      const hasMedicineLines = Array.isArray(bill.lines) && (bill.lines as ApiRow[]).some((line) => line.type === "medicine");
      return <tr key={text(bill._id)}>
        <td><strong>{text(bill.invoiceNo)}</strong><div className="text-sm text-muted-foreground">{displayDate(bill.date)}</div></td>
        <td><span className="inline-flex rounded-full bg-[#edf4ef] px-2 py-1 text-[11px] font-semibold text-[#3d6251]" data-testid={`text-invoice-category-${text(bill._id)}`}>{Array.isArray(bill.replacedByInvoiceNos) && bill.replacedByInvoiceNos.length > 0 ? "Replaced" : invoiceCategoryLabel(bill, allServiceRows)}</span></td>
        {showPatientColumn && <td>{text(patient.name, text(bill.walkInName, "Walk-in"))} <DemoTag value={bill.isDemo || patient.isDemo} /></td>}
        <td>{money(number(bill.totalPaise))}</td>
        <td><div className="flex flex-col items-start gap-1"><StatusPill value={text(bill.status)} />{hasMedicineLines && <span className="text-[11px] text-muted-foreground" data-testid={`status-admin-medicines-provided-${text(bill._id)}`}>Medicines {bill.medicinesProvided ? "provided" : "pending"}</span>}</div></td>
        <td>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="icon-button" aria-label={`View ${text(bill.invoiceNo)}`} title="View invoice" onClick={() => { setSelectedBill(bill); setScreen("view"); }}><Eye size={18} /></button>
            <button type="button" className="icon-button" aria-label={`Print ${text(bill.invoiceNo)}`} title="Print invoice" onClick={() => printInvoice(bill)}><Printer size={18} /></button>
            {bill.status !== "Cancelled" && bill.status !== "Returned" && number(bill.duePaise) > 0 && <button type="button" className="icon-button" aria-label={`Record payment for ${text(bill.invoiceNo)}`} title="Record payment" onClick={() => addBillPayment(bill)}><CreditCard size={18} /></button>}
            {bill.status !== "Cancelled" && bill.status !== "Returned" && (Array.isArray(bill.lines) ? (bill.lines as ApiRow[]).filter((line) => line.type === "medicine").map((line, index) => {
              const returnLabel = `Return ${text(line.name, "medicine")}`;
              return <button key={index} type="button" className="icon-button" aria-label={returnLabel} title={returnLabel} onClick={() => recordReturn(bill, line)}><RotateCcw size={18} /></button>;
            }) : null)}
          </div>
        </td>
      </tr>;
    })}</tbody></table></div><Pagination total={invoiceRows.length} page={pageData.page} onPageChange={onPageChange} id={id} label="Invoices" /></>;
  }

  function renderPaymentHistory() {
    if (displayedBillsLoading) return <LoadingBlock />;
    if (displayedBillsError) return <ErrorNotice error={billsQuery.error} fallback="Payment history could not be loaded." />;
    if (paymentTransactions.length === 0) {
      return <EmptyState title="No payments on this date" detail="Choose another payment date or change the search and invoice status filters." />;
    }
    return <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#f3f7f4] px-4 py-3">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Collected on {displayDate(selectedPaymentDate)}</p><p className="mt-1 text-xs text-muted-foreground">{paymentTransactions.length} payment {paymentTransactions.length === 1 ? "entry" : "entries"}</p></div>
        <strong className="text-xl text-primary">{money(displayedPaymentTotal)}</strong>
      </div>
      <div className="table-scroll"><table className="data-table">
        <thead><tr><th>Payment date / time</th><th>Invoice</th><th>Patient</th><th>Category</th><th>Amount paid</th><th>Method</th><th>Actions</th></tr></thead>
        <tbody>{paymentPageData.items.map(({ bill, payment, index }) => {
          const patient = record(bill.patientId);
          return <tr key={`${text(bill._id)}-${index}`}>
            <td>{paymentDateTimeLabel(payment.paidAt)}</td>
            <td><strong>{text(bill.invoiceNo)}</strong></td>
            <td>{text(patient.name, text(bill.walkInName, "Walk-in"))}</td>
            <td>{invoiceCategoryLabel(bill, allServiceRows)}</td>
            <td><strong>{money(number(payment.amountPaise))}</strong></td>
            <td>{text(payment.mode, "—")}</td>
            <td><button type="button" className="icon-button" aria-label={`View invoice ${text(bill.invoiceNo)}`} title="View invoice" onClick={() => { setSelectedBill(bill); setScreen("view"); }}><Eye size={18} /></button></td>
          </tr>;
        })}</tbody>
      </table></div>
      <Pagination total={paymentTransactions.length} page={paymentPageData.page} onPageChange={setInvoicePage} id="billing-payments" label="Payments" />
    </>;
  }

  return pageFrame(
    <div className="billing-page">
      {error && <div className="mb-4"><ErrorNotice error={error} fallback="Billing action could not be completed." /></div>}
      {success && <div className="mb-4"><Notice type="success">{success}</Notice></div>}
      {screen === "action" && action && action.type !== "payment" && <Panel title={action.type === "return" ? "Return medicine" : "Cancel invoice"} detail={`Invoice ${text(action.bill.invoiceNo)}`} action={<BackButton fallback="/billing" label="Back to invoices" onClick={() => { setScreen("list"); setAction(null); setError(""); }} />}>
        {action.type === "cancel" && <div className="mb-4"><Notice type="warning">Cancelling restores remaining stock. Payments are not refunded automatically; arrange any refund separately.</Notice></div>}
        {action.type === "return" && <div className="mb-4"><Notice type="warning">Returning {text(action.line?.name)} restores stock. Any refund is handled separately.</Notice></div>}
        <form onSubmit={submitAction} className="max-w-xl space-y-4">
          {action.type === "return" && <Field label={`Return quantity, billed ${number(action.line?.quantity)}`}><input className="input-control" type="number" required min="1" step="1" value={actionAmount} onChange={(event) => setActionAmount(event.target.value)} /></Field>}
          <Field label="Reason"><textarea className="input-control min-h-[80px] py-3" required value={actionReason} onChange={(event) => setActionReason(event.target.value)} /></Field>
          <Button type="submit" variant={action.type === "cancel" ? "danger" : "primary"} disabled={addPayment.isPending || returnBill.isPending || cancelBill.isPending}>Confirm {action.type}</Button>
        </form>
      </Panel>}
      {action?.type === "payment" && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !addPayment.isPending) { setAction(null); setError(""); } }}>
        <section role="dialog" aria-modal="true" aria-labelledby="payment-dialog-title" className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
          <div className="mb-5"><h2 id="payment-dialog-title" className="text-xl font-semibold">Record invoice payment</h2><p className="mt-1 text-sm text-muted-foreground">Invoice {text(action.bill.invoiceNo)} · Outstanding {money(number(action.bill.duePaise))}</p></div>
          <form onSubmit={submitAction} className="space-y-4">
            <Field label="Payment amount (₹)"><input className="input-control" type="number" required min="0.01" step="0.01" max={(number(action.bill.duePaise) / 100).toFixed(2)} value={actionAmount} onChange={(event) => setActionAmount(event.target.value)} /></Field>
            <p className="text-xs text-muted-foreground">You can record a partial payment. Remaining after this payment: {money(actionRemainingPaise)}.</p>
            <Field label="Payment date"><input className="input-control" type="date" required value={actionPaymentDate} onChange={(event) => setActionPaymentDate(event.target.value)} /></Field>
            <Field label="Payment method"><Select value={actionMode} onChange={(value) => setActionMode(value as typeof actionMode)}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
            <p className="rounded-lg bg-[#f3f7f4] px-4 py-3 text-sm">This payment applies only to this {invoiceCategoryLabel(action.bill, allServiceRows).toLowerCase()} invoice.</p>
            {error && <ErrorNotice error={error} fallback="Payment could not be recorded." />}
            <div className="flex justify-end gap-2"><Button type="button" onClick={() => { setAction(null); setError(""); }} disabled={addPayment.isPending}>Cancel</Button><Button type="submit" variant="primary" disabled={addPayment.isPending}>{addPayment.isPending ? "Saving…" : actionEnteredPaise === actionDuePaise ? "Confirm full payment" : "Record partial payment"}</Button></div>
          </form>
        </section>
      </div>}
      {screen === "create" && <Panel title="Create invoice" detail="Prescription invoices are split by category. Medicine lines use the selected pharmacy batch MRP, including tax." action={<BackButton fallback="/billing" label="Back to invoices" onClick={() => { setScreen("list"); setError(""); }} />}>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Patient"><Select value={patientId} onChange={(value) => { setPatientId(value); setPrescriptionId(""); }}><option value="">Walk-in / no patient selected</option>{patientRows.map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {text(patient.name)}{demoSuffix(patient.isDemo)}</option>)}</Select></Field>
              {!patientId && <Field label="Walk-in customer name"><input className="input-control" value={walkInName} onChange={(event) => setWalkInName(event.target.value)} /></Field>}
            </div>
            <Field label="Create from saved prescription (optional)"><Select value={prescriptionId} onChange={loadPrescription}><option value="">Choose a prescription</option>{prescriptionRows.map((prescription) => <option key={text(prescription._id)} value={text(prescription._id)}>{text(record(prescription.patientId).name, "Patient")} · {displayDate(prescription.createdLocalDate)} · {text(prescription.diagnosis, "Prescription")}</option>)}</Select></Field>
            {prescriptionId ? <div className="space-y-3">
              <Notice type="info">Saved prescriptions create separate Consultation, Procedure and Medicines invoices where applicable. Record payment on each invoice after creation.</Notice>
              <div className="rounded-xl border border-border bg-[#fbfaf7] p-4">
                <h3 className="text-sm font-semibold">Saved prescription items</h3>
                <div className="mt-2 space-y-2">{lines.map((line, index) => {
                  const medicine = medicineRows.find((entry) => text(entry._id) === line.medicineId);
                  const service = serviceRows.find((entry) => text(entry.id) === line.serviceId);
                  const category = line.type === "medicine" ? "Medicines" : text(service?.category) === "consultation" ? "Consultation" : "Procedure";
                  const name = line.type === "medicine" ? text(medicine?.name, "Medicine") : text(service?.name, "Clinic service");
                  return <div key={index} className="flex justify-between gap-3 border-b py-2 text-sm"><span>{category} · {name} · Qty {line.quantity}</span><span>{line.type === "service" ? money(number(service?.feePaise)) : ""}</span></div>;
                })}</div>
              </div>
            </div> : <div className="space-y-3">
              {lines.map((line, index) => <div key={index} className="rounded-xl border border-border bg-[#fbfaf7] p-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Line type"><Select value={line.type} onChange={(value) => updateLine(index, { type: value as LineDraft["type"], medicineId: "", serviceId: "", batchId: "" })}><option value="medicine">Medicine</option><option value="service">Clinic service</option></Select></Field>
                  {line.type === "medicine" ? <>
                    <Field label="Medicine"><Select value={line.medicineId} onChange={(value) => chooseMedicine(index, value)}><option value="">Choose medicine</option>{medicineRows.map((medicine) => <option key={text(medicine._id)} value={text(medicine._id)}>{text(medicine.name)} · stock {number(medicine.stockQuantity)}{demoSuffix(medicine.isDemo)}</option>)}</Select></Field>
                    <Field label="Batch (optional; FEFO if blank)"><Select value={line.batchId} onChange={(value) => updateLine(index, { batchId: value })}><option value="">Earliest expiry available</option>{flatBatches.filter((batch) => text(batch.medicineId) === line.medicineId).map((batch) => <option key={text(batch._id)} value={text(batch._id)} disabled={number(batch.quantity) <= 0 || text(batch.expiry) < todayString()}>{text(batch.batchNo)} · exp {displayDate(batch.expiry)} · qty {number(batch.quantity)} · MRP {money(number(batch.mrpPaise))}</option>)}</Select></Field>
                  </> : <Field label="Clinic service"><Select value={line.serviceId} onChange={(value) => chooseService(index, value)}><option value="">Choose service</option>{serviceRows.map((service) => <option key={text(service.id)} value={text(service.id)}>{text(service.name)} · {money(number(service.feePaise))}</option>)}</Select></Field>}
                  <Field label="Quantity"><input className="input-control" type="number" min="1" value={line.quantity} onChange={(event) => updateLine(index, { quantity: Math.max(1, Number(event.target.value)) })} /></Field>
                  <Field label="Line discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.discountPaise / 100} onChange={(event) => updateLine(index, { discountPaise: Math.round(Number(event.target.value) * 100) })} /></Field>
                </div>
                {lines.length > 1 && <button className="mt-2 text-[11px] font-semibold text-destructive" type="button" onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>Remove line</button>}
              </div>)}
              <Button type="button" onClick={() => setLines((current) => [...current, emptyLine()])}><Plus size={14} />Add line</Button>
            </div>}
            {!prescriptionId && <Field label="Invoice discount (₹)"><input className="input-control max-w-xs" type="number" min="0" step="0.01" value={billDiscount} onChange={(event) => setBillDiscount(event.target.value)} /></Field>}
            <div className="rounded-lg bg-[#f3f7f4] px-4 py-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Estimated total</p><p className="mt-1 text-xl font-bold text-primary">{money(Math.max(0, calculateEstimate()))}</p><p className="mt-1 text-[10px] text-muted-foreground">Final total, GST and discount allocation are verified by the server.</p></div>
            {!prescriptionId && <div className="space-y-2">
              <div className="flex items-center justify-between"><h3 className="text-xs font-bold">Payments</h3><Button type="button" onClick={() => setPayments((current) => [...current, blankPayment()])}><Plus size={13} />Add split payment</Button></div>
              {payments.map((payment, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Field label={`Mode ${index + 1}`}><Select value={payment.mode} onChange={(value) => updatePayment(index, { mode: value as PaymentDraft["mode"] })}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
                <Field label="Amount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={payment.amount} onChange={(event) => updatePayment(index, { amount: event.target.value })} /></Field>
                {payments.length > 1 && <button type="button" className="self-end pb-3 text-[11px] font-semibold text-destructive" onClick={() => setPayments((current) => current.filter((_, paymentIndex) => paymentIndex !== index))}>Remove</button>}
              </div>)}
            </div>}
            <Button type="submit" variant="primary" disabled={createBill.isPending || createPrescriptionInvoices.isPending}><ReceiptText size={15} />{createPrescriptionInvoices.isPending ? "Creating category invoices…" : prescriptionId ? "Create separate invoices" : "Create invoice"}</Button>
          </form>
        </Panel>}
      {screen === "view" && selectedBill && <div className="billing-preview-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setScreen("list"); }}><section role="dialog" aria-modal="true" aria-labelledby="invoice-preview-title" className="billing-preview-dialog">
        <div className="rx-preview-toolbar"><h2 id="invoice-preview-title">Invoice preview</h2><div className="rx-preview-actions"><Button type="button" onClick={() => window.print()}><Printer size={15} />Print</Button><Button type="button" onClick={() => setScreen("list")}>Close</Button></div></div>
        <div className="billing-preview-canvas"><article className="billing-preview-paper">
        <header className="billing-preview-letterhead"><img src={skinVedaLogo} alt="SkinVeda clinic logo" /><div><strong>{text(printClinic.name, "SkinVeda Skin, Hair and Laser Clinic")}</strong><p>{text(printClinic.address)}</p><p>{text(printClinic.phone)}</p>{text(printClinic.gstin) && <p>GSTIN: {text(printClinic.gstin)}</p>}</div></header>
        <div className="billing-preview-heading"><div><h2>{invoiceCategoryLabel(selectedBill, allServiceRows)} invoice</h2><p>{text(record(selectedBill.patientId).name, text(selectedBill.walkInName, "Walk-in"))}</p></div><div><strong>{text(selectedBill.invoiceNo)}</strong><p>{displayDate(selectedBill.date)}</p></div></div>
        {Array.isArray(selectedBill.replacedByInvoiceNos) && selectedBill.replacedByInvoiceNos.length > 0 && <div className="mb-4"><Notice type="warning">This invoice was replaced by category invoices: {selectedBill.replacedByInvoiceNos.join(", ")}. The replacement invoices are active; this record remains for audit.</Notice></div>}
        {text(selectedBill.splitFromInvoiceNo) && <p className="mb-4 text-sm text-muted-foreground">Created by splitting invoice {text(selectedBill.splitFromInvoiceNo)}.</p>}
        <div className="table-scroll"><table className="data-table"><thead><tr><th>Item</th><th>Quantity</th><th>Rate</th><th>GST</th><th>Amount</th></tr></thead><tbody>{(Array.isArray(selectedBill.lines) ? selectedBill.lines as ApiRow[] : []).map((line, index) => <tr key={index}><td>{text(line.name)}{Boolean(line.priceIncludesGst) && <span className="block text-xs text-muted-foreground">MRP (tax included)</span>}</td><td>{number(line.quantity)}</td><td>{money(number(line.unitPricePaise))}{Boolean(line.priceIncludesGst) && <span className="block text-xs text-muted-foreground">MRP</span>}</td><td>{money(number(line.gstPaise))}{Boolean(line.priceIncludesGst) && <span className="block text-xs text-muted-foreground">included</span>}</td><td>{money(number(line.totalPaise))}</td></tr>)}</tbody></table></div>
        <div className="mt-5 flex flex-wrap gap-x-8 gap-y-2 text-sm"><span>Category: <strong>{invoiceCategoryLabel(selectedBill, allServiceRows)}</strong></span><span>Total: <strong>{money(number(selectedBill.totalPaise))}</strong></span><span>Paid: <strong>{money(number(selectedBill.paidPaise))}</strong></span><span>Due: <strong>{money(number(selectedBill.duePaise))}</strong></span><span>Status: <strong>{text(selectedBill.status)}</strong></span>
          {Array.isArray(selectedBill.lines) && (selectedBill.lines as ApiRow[]).some((line) => line.type === "medicine") && <span data-testid={`status-admin-medicines-provided-${text(selectedBill._id)}`}>Medicine handoff: <strong>{selectedBill.medicinesProvided ? "Provided" : "Pending"}</strong>{Boolean(selectedBill.medicinesProvided) && Boolean(text(selectedBill.medicinesProvidedAt)) && <span className="ml-1 text-muted-foreground">on {displayDate(text(selectedBill.medicinesProvidedAt))}</span>}</span>}
        </div>
         {Array.isArray(selectedBill.payments) && selectedBill.payments.length > 0 && <div className="mt-5 border-t pt-4"><h3 className="mb-2 text-sm font-semibold">Payment history</h3><div className="space-y-2">{(selectedBill.payments as ApiRow[]).map((payment, index) => <div key={index} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm"><span>{displayDate(text(payment.paidAt).slice(0, 10))} · {text(payment.mode)}</span><strong>{money(number(payment.amountPaise))}</strong></div>)}</div></div>}
        </article></div></section></div>}
      {(screen === "list" || screen === "view") && <Panel title={invoiceTab === "register" ? "Invoice register" : invoiceTab === "payments" ? "Payment history" : "Patient invoices"} detail={invoiceTab === "register" ? undefined : invoiceTab === "payments" ? "Payments are grouped by the date they were recorded, not the invoice date." : "Expand a patient to view their invoice history."}>
        <div className="billing-tabs mb-5 flex flex-wrap gap-2 border-b border-border" role="tablist" aria-label="Invoice views">
          <button type="button" role="tab" aria-selected={invoiceTab === "register"} data-testid="tab-all-invoices" onClick={() => selectInvoiceTab("register")} className={`border-b-2 px-3 py-2 text-sm font-semibold ${invoiceTab === "register" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>Invoices</button>
          <button type="button" role="tab" aria-selected={invoiceTab === "patients"} data-testid="tab-patient-invoices" onClick={() => selectInvoiceTab("patients")} className={`border-b-2 px-3 py-2 text-sm font-semibold ${invoiceTab === "patients" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>Patient invoices</button>
          <button type="button" role="tab" aria-selected={invoiceTab === "payments"} data-testid="tab-payment-history" onClick={() => selectInvoiceTab("payments")} className={`border-b-2 px-3 py-2 text-sm font-semibold ${invoiceTab === "payments" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>Payment history</button>
        </div>
        <div className={`mb-4 grid gap-3 ${invoiceTab === "register" ? "md:grid-cols-2 lg:grid-cols-4" : "md:grid-cols-2 lg:grid-cols-3"}`}>
          <Field label={invoiceTab === "patients" ? "Search invoice" : "Search"}><input className="input-control" placeholder={invoiceTab === "patients" ? "Invoice number" : "Invoice, patient or phone"} value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
          {invoiceTab === "patients" && <Field label="Invoice history"><Select value={patientInvoiceScope} onChange={(value) => setPatientInvoiceScope(value as typeof patientInvoiceScope)}><option value="all">All invoices</option><option value="latest">Latest date</option></Select></Field>}
          <Field label={invoiceTab === "payments" ? "Invoice status" : "Status"}><Select value={statusFilter} onChange={setStatusFilter}><option value="all">All statuses</option><option>Paid</option><option>Partial</option><option>Due</option>{invoiceTab !== "payments" && <option>Cancelled</option>}<option>Returned</option></Select></Field>
          {invoiceTab === "register" && <><Field label="From"><input className="input-control" type="date" value={billRange.from} onChange={(event) => setBillRange((current) => ({ ...current, from: event.target.value }))} /></Field><Field label="To"><input className="input-control" type="date" value={billRange.to} onChange={(event) => setBillRange((current) => ({ ...current, to: event.target.value }))} /></Field></>}
          {invoiceTab === "payments" && <Field label="Payment date"><input className="input-control" type="date" value={selectedPaymentDate} onChange={(event) => selectPaymentDate(event.target.value)} /></Field>}
        </div>
        {invoiceTab === "payments" ? renderPaymentHistory() : invoiceTab === "register"
          ? displayedBillsLoading ? <LoadingBlock /> : displayedBillsError ? <ErrorNotice error={billsQuery.error} fallback="Bills could not be loaded." /> : displayedBills.length === 0 ? <EmptyState title="No matching invoices" detail="Change the filters or create an invoice." /> : renderRegister(displayedBills)
          : displayedBillsLoading ? <LoadingBlock /> : displayedBillsError ? <ErrorNotice error={allPatientBillsQuery.error} fallback="Patient invoices could not be loaded." /> : patientInvoiceGroups.length === 0 ? <EmptyState title="No matching patient invoices" detail="Change the invoice history, status, or invoice-number filters." /> : <><div className="space-y-3">{patientGroupPageData.items.map((group) => {
            const expanded = expandedPatientIds.has(group.id);
            return <section key={group.id} className="overflow-hidden rounded-lg border border-border">
              <button type="button" aria-expanded={expanded} data-testid={`toggle-patient-invoices-${group.id}`} onClick={() => { setPatientInvoicePage(1); setExpandedPatientIds((current) => {
                const next = new Set(current);
                if (next.has(group.id)) next.delete(group.id);
                else next.add(group.id);
                return next;
              }); }} className="flex w-full items-center justify-between gap-4 bg-muted/30 px-4 py-3 text-left hover:bg-muted/50">
                <span className="flex items-center gap-3"><ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "" : "-rotate-90"}`} /><span><strong className="block">{group.name} {group.patientId && <span className="font-normal text-muted-foreground">· {group.patientId}</span>} <DemoTag value={group.isDemo} /></strong><span className="text-xs text-muted-foreground">{group.bills.length} invoice{group.bills.length === 1 ? "" : "s"} · {patientInvoiceScope === "all" ? "All history" : "Latest date"}</span></span></span>
                <span className="text-sm font-medium text-primary">{expanded ? "Hide invoices" : "Show invoices"}</span>
              </button>
              {expanded && renderInvoiceTable(group.bills, false, `patient-${group.id}`, patientInvoicePage, setPatientInvoicePage)}
            </section>;
          })}</div><Pagination total={patientInvoiceGroups.length} page={patientGroupPageData.page} onPageChange={setPatientGroupPage} id="billing-patients" label="Patients with invoices" /></>}
      </Panel>}
      {selectedBill && <PrintPortal paperSize={text(record(settings.printPreferences).prescriptionPaper, "A4")}><div className="print-only invoice-paper rx-prescription rx-branded-invoice">
        <header className="rx-letterhead">
          <div className="rx-brand">
            <img src={skinVedaLogo} alt="SkinVeda clinic logo" className="rx-clinic-logo" />
            <div className="rx-clinic-details">
              <h1>{text(printClinic.name, "SkinVeda Skin, Hair and Laser Clinic")}</h1>
              {text(printClinic.address) && <p>{text(printClinic.address)}</p>}
              {text(printClinic.phone) && <p>Phone: {text(printClinic.phone)}</p>}
              {text(printClinic.gstin) && <p>GSTIN: {text(printClinic.gstin)}</p>}
            </div>
          </div>
          <div className="rx-doctor-details invoice-document-type">
            <span className="rx-overline">Billing document</span>
            <strong>Tax Invoice</strong>
            <span>{invoiceCategoryLabel(selectedBill, allServiceRows)}</span>
          </div>
        </header>
        <div className="rx-title-row">
          <div><span className="rx-overline">Invoice summary</span><h2>{invoiceCategoryLabel(selectedBill, allServiceRows)}</h2></div>
          <div className="rx-date-block"><span>Invoice number</span><strong>{text(selectedBill.invoiceNo)}</strong><span className="invoice-date-label">Invoice date</span><strong>{displayDate(selectedBill.date)}</strong></div>
        </div>
        <section className="rx-section">
          <h3>Patient information</h3>
          <div className="rx-patient-grid">
            <div className="rx-patient-name"><span>Patient name</span><strong>{text(record(selectedBill.patientId).name, text(selectedBill.walkInName, "Walk-in"))}</strong></div>
            <div><span>Patient ID</span><strong>{text(record(selectedBill.patientId).patientId) || "—"}</strong></div>
            <div><span>Phone</span><strong>{text(record(selectedBill.patientId).phone) || "—"}</strong></div>
            <div><span>Payment status</span><strong>{text(selectedBill.status)}</strong></div>
          </div>
        </section>
        <section className="rx-section">
          <h3>Invoice items</h3>
           <table className="rx-invoice-table"><thead><tr><th>Description</th><th>Qty</th><th>Rate</th><th>GST</th><th>Amount</th></tr></thead><tbody>{(Array.isArray(selectedBill.lines) ? selectedBill.lines as ApiRow[] : []).map((line, index) => <tr key={index}><td>{text(line.name)}{Boolean(line.priceIncludesGst) && <span className="block text-xs">MRP (tax included)</span>}</td><td>{number(line.quantity)}</td><td>{money(number(line.unitPricePaise))}</td><td>{money(number(line.gstPaise))}</td><td>{money(number(line.totalPaise))}</td></tr>)}</tbody></table>
        </section>
        <section className="invoice-payment-summary">
          <div><span className="rx-overline">Tax and discounts</span><p><span>Discount</span><strong>{money(number(selectedBill.discountPaise))}</strong></p><p><span>GST</span><strong>{money(number(selectedBill.gstPaise))}</strong></p></div>
          <div className="invoice-payment-totals">
            <p className="invoice-grand-total"><span>Total</span><strong>{money(number(selectedBill.totalPaise))}</strong></p>
            <p><span>Paid</span><strong>{money(number(selectedBill.paidPaise))}</strong></p>
            <p><span>Due</span><strong>{money(number(selectedBill.duePaise))}</strong></p>
          </div>
        </section>
        <div className="rx-signature invoice-signature"><div className="rx-signature-line" /><strong>{text(printDoctor.name, "Authorized signatory")}</strong><span>Clinic authorized signature</span></div>
        <footer className="invoice-document-footer">{text(printClinic.name, "SkinVeda Skin, Hair and Laser Clinic")} · Patient copy</footer>
      </div></PrintPortal>}
    </div>,
  );
}

export function ReportsPage() {
  const [type, setType] = useState<GetReportParams["type"]>(() => {
    const value = new URLSearchParams(window.location.search).get("reportType");
    return reportTypes.some(([id]) => id === value) ? value as GetReportParams["type"] : "collections";
  });
  const [from, setFrom] = useState(() => new URLSearchParams(window.location.search).get("dateFrom") || todayString());
  const [to, setTo] = useState(() => new URLSearchParams(window.location.search).get("dateTo") || todayString());
  const [applied, setApplied] = useState<GetReportParams | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const reportType = params.get("appliedType") ?? params.get("reportType");
    const reportFrom = params.get("appliedFrom") ?? params.get("dateFrom") ?? "";
    const reportTo = params.get("appliedTo") ?? params.get("dateTo") ?? "";
    return params.get("ran") === "1" && reportTypes.some(([id]) => id === reportType) && isDateOnly(reportFrom) && isDateOnly(reportTo)
      ? { type: reportType as GetReportParams["type"], from: reportFrom, to: reportTo }
      : null;
  });
  const [filterError, setFilterError] = useState("");
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false);
  const [exportError, setExportError] = useState("");
  useEffect(() => {
    replaceCurrentQueryState({
      reportType: type,
      dateFrom: from,
      dateTo: to,
      ran: applied ? "1" : null,
      appliedType: applied?.type,
      appliedFrom: applied?.from,
      appliedTo: applied?.to,
    });
  }, [applied, from, to, type]);
  const params: GetReportParams = applied ?? { type, from, to };
  const reportQuery = useGetReport(params, { query: { enabled: Boolean(applied) } });
  const exportQuery = useExportClinicData({ query: { enabled: false } });
  const settingsQuery = useGetClinicSettings();
  const settings = record(settingsQuery.data);
  function exportData() {
    setExportError("");
    setExportConfirmOpen(true);
  }
  async function confirmExport() {
    setExportError("");
    const result = await exportQuery.refetch();
    if (result.error) {
      setExportError(errorMessage(result.error, "Data export could not be downloaded."));
      return;
    }
    if (!result.data) {
      setExportError("No export data was returned.");
      return;
    }
    downloadFile(`skinveda-clinic-export-${todayString()}.json`, JSON.stringify(result.data, null, 2), "application/json");
    setExportConfirmOpen(false);
  }
  const reportData = record(reportQuery.data);
  const reportRows = rows(reportQuery.data);
  const label = reportTypes.find(([id]) => id === applied?.type)?.[1] ?? "Report";
  const columns = [...new Set(reportRows.flatMap((row) => Object.keys(row).filter((key) => row[key] == null || typeof row[key] !== "object")))];
  const reportColumnLabel = (key: string) => {
    if (applied?.type === "stock") {
      if (key === "quantity") return "Current quantity";
      if (key === "physicalQuantity") return "Stocked quantity";
    }
    return key.replaceAll(/([A-Z])/g, " $1").replaceAll("_", " ");
  };
  const valueFor = (key: string, value: unknown) => typeof value === "number" && key.toLowerCase().includes("paise") ? money(value) : String(value ?? "—");
  function runReport() {
    if (!from || !to || from > to) return setFilterError("Choose a valid date range.");
    setFilterError("");
    if (applied && applied.type === type && applied.from === from && applied.to === to) void reportQuery.refetch();
    else setApplied({ type, from, to });
  }

  return pageFrame(
    <>
      {hasSafeReturnRoute() && <div className="mb-3 flex justify-end"><BackButton fallback="/reports" /></div>}
      <Panel title="Report filters" detail="Choose a report and India-local date range.">
        <div className="grid gap-3 md:grid-cols-[1.2fr_1fr_1fr_auto] md:items-end">
          <Field label="Report"><Select value={type} onChange={setType}>{reportTypes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select></Field>
          <Field label="From"><input className="input-control" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="To"><input className="input-control" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <Button type="button" variant="primary" onClick={runReport} disabled={reportQuery.isFetching}>Run report</Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2"><Button type="button" onClick={() => { setFrom(todayString()); setTo(todayString()); }}>Today</Button><Button type="button" onClick={() => { setFrom(`${todayString().slice(0, 7)}-01`); setTo(todayString()); }}>This month</Button></div>
        {filterError && <div className="mt-3"><ErrorNotice error={filterError} fallback="Choose a valid date range." /></div>}
        {reportQuery.isError && <div className="mt-4"><ErrorNotice error={reportQuery.error} fallback="Report could not be generated." /></div>}
      </Panel>
      <Panel className="mt-7 border-t pt-5" title={label} detail={applied ? (["stock", "dues"].includes(applied.type) ? "Current snapshot; date filters do not apply." : `${displayDate(applied.from)} – ${displayDate(applied.to)}`) : "Run a report to load results."} action={applied && reportQuery.data ? <div className="flex flex-wrap gap-2"><Button type="button" onClick={() => downloadCsv(reportQuery.data, `skinveda-${applied.type}-${applied.from}-to-${applied.to}.csv`, applied.type === "stock" ? { quantity: "Current quantity", physicalQuantity: "Stocked quantity" } : undefined)}><Download size={14} />CSV</Button><Button type="button" onClick={() => window.print()}><Printer size={14} />Print</Button></div> : undefined}>
        {applied?.type === "collections" && <p className="mb-3 text-sm text-muted-foreground">Payments are grouped by payment date. Cancelled invoices are excluded; refunds are not recorded by this system.</p>}
        {applied?.type === "sales-purchases-gst" && <p className="mb-3 text-sm text-muted-foreground">Returns are shown separately by return date. Return GST is not separated.</p>}
        {applied?.type === "schedule-sales" && <p className="mb-3 text-sm text-muted-foreground">Gross scheduled medicine sales; returns are not deducted from these rows.</p>}
        {!applied ? <EmptyState title="Choose report filters" detail="Reports are generated from saved clinic records." /> : reportQuery.isLoading || reportQuery.isFetching ? <LoadingBlock /> : reportQuery.isError ? <EmptyState title="Report unavailable" detail="Check the error above and try again." /> : reportRows.length === 0 ? <EmptyState title="No rows for this report" detail="Try a wider date range or another report type." /> : <>
          {reportData.collectedPaise !== undefined && <div className="mb-4 grid gap-3 sm:grid-cols-3"><div className="metric-card"><span>Collected</span><strong>{money(number(reportData.collectedPaise))}</strong></div><div className="metric-card"><span>Medicines</span><strong>{money(number(reportData.medicinesPaise))}</strong></div><div className="metric-card"><span>Services</span><strong>{money(number(reportData.servicesPaise))}</strong></div></div>}
          <div className="table-scroll"><table className="data-table"><thead><tr>{columns.map((key) => <th key={key}>{reportColumnLabel(key)}</th>)}</tr></thead><tbody>{reportRows.map((item, index) => <tr key={String(item._id ?? item.invoiceNo ?? index)}>{columns.map((key) => <td key={key}>{valueFor(key, item[key])}</td>)}</tr>)}</tbody></table></div>
        </>}
      </Panel>
      <Panel className="mt-7 border-t pt-5" title="Clinic data export" detail="Download a full copy of the clinic's stored records." action={<Button type="button" onClick={exportData} disabled={exportQuery.isFetching}><Download size={15} />Export clinic data</Button>}>
        <Notice type="warning">The JSON export contains sensitive clinic and patient data. Only download it to an approved, access-controlled device.</Notice>
        {(exportError || exportQuery.isError) && <div className="mt-3"><ErrorNotice error={exportError || exportQuery.error} fallback="Data export could not be downloaded." /></div>}
      </Panel>
      {exportConfirmOpen && <ConfirmationDialog
        title="Export sensitive clinic data?"
        description="This download contains patient, prescription, and billing data. Continue only on an approved, access-controlled device."
        confirmLabel={exportQuery.isFetching ? "Preparing export…" : "Download export"}
        cancelLabel="Cancel"
        onCancel={() => setExportConfirmOpen(false)}
        onConfirm={() => void confirmExport()}
        testId="clinic-data-export"
        confirmDisabled={exportQuery.isFetching}
      >
        {exportError && <ErrorNotice error={exportError} fallback="Data export could not be downloaded." />}
      </ConfirmationDialog>}
      {applied && <PrintPortal paperSize={text(record(settings.printPreferences).prescriptionPaper, "A4")}><div className="print-only report-paper">
        <h1 className="mb-2 text-2xl font-bold">{text(record(settings.clinic).name, "SkinVeda Clinic")}</h1>
        <p className="mb-5">{label} · {["stock", "dues"].includes(applied.type) ? "Current snapshot" : `${displayDate(applied.from)} – ${displayDate(applied.to)}`}</p>
        <table className="w-full border-collapse text-sm"><thead><tr className="border-b text-left">{columns.map((key) => <th key={key} className="py-2">{reportColumnLabel(key)}</th>)}</tr></thead><tbody>{reportRows.map((item, index) => <tr key={String(item._id ?? item.invoiceNo ?? index)} className="border-b">{columns.map((key) => <td key={key} className="py-2">{valueFor(key, item[key])}</td>)}</tr>)}</tbody></table>
      </div></PrintPortal>}
    </>,
  );
}


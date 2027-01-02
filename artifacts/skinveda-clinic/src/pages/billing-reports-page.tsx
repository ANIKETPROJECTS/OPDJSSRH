import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAddBillPayment,
  useAddPharmacyResaleBillPayment,
  useCreateBill,
  useCreatePharmacyResaleBill,
  useEditBill,
  useExportClinicData,
  useGetClinicSettings,
  useGetReport,
  useGetStock,
  useGetPharmacyResaleStock,
  useListBills,
  useListPharmacyResaleBills,
  useListPharmacyResalePatients,
  useListMedicines,
  useListPatients,
  useReturnBill,
  useReturnPharmacyResaleBill,
  type BillInput,
  type BillEditInput,
  type GetReportParams,
} from "@workspace/api-client-react";
import { CreditCard, Download, PackageCheck, Pencil, Plus, Printer, ReceiptText, RotateCcw, Send } from "lucide-react";
import { InvoiceReceipt } from "../components/invoice-receipt";
import { ConfirmationDialog } from "../components/confirmation-dialog";
import { Pagination, paginate } from "../components/pagination";
import { BackButton } from "../components/back-button";
import { ClinicDropdown } from "../components/clinic-dropdown";
import { hasSafeReturnRoute, replaceCurrentQueryState } from "../lib/navigation";
import { PrintPortal } from "../components/print-portal";
import { groupInvoiceVisits } from "../lib/invoice-grouping.mjs";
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
  notifySuccess,
  money,
  number,
  patientDisplayName,
  record,
  rows,
  text,
  todayString,
} from "../components/clinic-ui";

type LineDraft = {
  type: "medicine" | "service";
  medicineId: string;
  medicineName: string;
  serviceId: string;
  batchId: string;
  quantity: number | "";
  unitPricePaise: number | null;
  discountPaise: number;
};
type ResalePrefill = { patientId: string; items: { medicineId: string; medicineName: string }[] };
type PaymentDraft = { mode: "Cash" | "UPI" | "Card"; amount: string };
type EditPaymentDraft = { mode: "Cash" | "UPI" | "Card" | "Credit" | "Debit" | "Bank transfer"; amount: string; paidAt: string };
const RESALE_PREFILL_KEY = "skinveda:resale-prefill:v1";
const emptyLine = (type: LineDraft["type"] = "medicine"): LineDraft => ({ type, medicineId: "", medicineName: "", serviceId: "", batchId: "", quantity: 1, unitPricePaise: null, discountPaise: 0 });
const blankPayment = (): PaymentDraft => ({ mode: "Cash", amount: "" });
const blankEditPayment = (): EditPaymentDraft => ({ mode: "Cash", amount: "", paidAt: todayString() });

function readResalePrefill(): ResalePrefill | null {
  if (typeof window === "undefined" || new URLSearchParams(window.location.search).get("fromPrescription") !== "1") return null;
  try {
    const raw = window.sessionStorage.getItem(RESALE_PREFILL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ResalePrefill>;
    if (typeof parsed.patientId !== "string" || !parsed.patientId || !Array.isArray(parsed.items)) return null;
    const items = parsed.items.filter((item) =>
      item && typeof item.medicineName === "string" && item.medicineName.trim(),
    ).map((item) => ({
      medicineId: typeof item.medicineId === "string" ? item.medicineId : "",
      medicineName: item.medicineName.trim(),
    }));
    return items.length ? { patientId: parsed.patientId, items } : null;
  } catch {
    return null;
  }
}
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

type RegisterCategory = "all" | "consultation" | "procedure" | "pharmacy";

function registerCategoryLabel(bill: ApiRow, services: ApiRow[]): string {
  const label = invoiceCategoryLabel(bill, services);
  if (label === "Medicines") return "Pharmacy";
  if (label === "Mixed") return "Procedure";
  return label;
}

function isRegisterCategory(value: string): value is RegisterCategory {
  return value === "all" || value === "consultation" || value === "procedure" || value === "pharmacy";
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
    const nameOrder = patientDisplayName(record(left.patientId)).localeCompare(patientDisplayName(record(right.patientId)));
    return nameOrder || text(left.invoiceNo).localeCompare(text(right.invoiceNo));
  });
}

type ReturnTableLine = {
  batchId: string;
  medicineId: string;
  name: string;
  batchNo: string;
  expiry: string;
  soldQuantity: number;
  previouslyReturned: number;
  previousAmountPaise: number;
  totalPaise: number;
  remainingQuantity: number;
};

function billReturnLines(bill: ApiRow): ReturnTableLine[] {
  const groups = new Map<string, ReturnTableLine>();
  const returnedRows = Array.isArray(bill.returnedItemsByBatch) ? bill.returnedItemsByBatch.map(record) : [];
  const returnedByBatch = new Map(returnedRows.map((item) => [
    text(item.batchId),
    { quantity: number(item.quantity), amountPaise: number(item.amountPaise) },
  ]));
  const lines = Array.isArray(bill.lines) ? bill.lines.map(record) : [];
  for (const line of lines) {
    const batchId = text(line.batchId);
    if (line.type !== "medicine" || !batchId) continue;
    const batch = record(line.batchDetails);
    const current = groups.get(batchId);
    if (current) {
      current.soldQuantity += number(line.quantity);
      current.totalPaise += number(line.totalPaise);
    } else {
      const previously = returnedByBatch.get(batchId);
      groups.set(batchId, {
        batchId,
        medicineId: text(line.medicineId),
        name: text(line.name, "Medicine"),
        batchNo: text(batch.batchNo, "—"),
        expiry: text(batch.expiry),
        soldQuantity: number(line.quantity),
        previouslyReturned: previously?.quantity ?? 0,
        previousAmountPaise: previously?.amountPaise ?? 0,
        totalPaise: number(line.totalPaise),
        remainingQuantity: 0,
      });
    }
  }
  return [...groups.values()].map((line) => ({
    ...line,
    remainingQuantity: Math.max(0, line.soldQuantity - line.previouslyReturned),
  }));
}

function estimateReturnCredit(line: ReturnTableLine, quantity: number): number {
  if (quantity <= 0 || line.soldQuantity <= 0) return 0;
  const cumulativeCredit = Math.round(line.totalPaise * (line.previouslyReturned + quantity) / line.soldQuantity);
  return Math.max(0, Math.min(line.totalPaise - line.previousAmountPaise, cumulativeCredit - line.previousAmountPaise));
}

function patientIdForBill(bill: ApiRow): string {
  const patient = record(bill.patientId);
  return text(patient._id) || text(bill.patientId);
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

export function BillingPage({ pharmacyResaleMode = false }: { pharmacyResaleMode?: boolean }) {
  const queryClient = useQueryClient();
  const [initialPrefill] = useState(() => pharmacyResaleMode ? readResalePrefill() : null);
  const [patientId, setPatientId] = useState(() => initialPrefill?.patientId ?? "");
  const [walkInName, setWalkInName] = useState("");
  const [lines, setLines] = useState<LineDraft[]>(() => initialPrefill
    ? initialPrefill.items.map((item) => ({
      ...emptyLine("medicine"),
      medicineId: item.medicineId,
      medicineName: item.medicineName,
      quantity: "",
    }))
    : [emptyLine(pharmacyResaleMode ? "medicine" : "service")]);
  const [payments, setPayments] = useState<PaymentDraft[]>([blankPayment()]);
  const [billDiscount, setBillDiscount] = useState("");
  const [selectedBill, setSelectedBill] = useState<ApiRow | null>(null);
  const [screen, setScreen] = useState<"list" | "create" | "view" | "action" | "edit">(() => initialPrefill ? "create" : "list");
  const [action, setAction] = useState<{ type: "payment"; bill: ApiRow } | { type: "return"; bill: ApiRow } | null>(null);
  const [actionAmount, setActionAmount] = useState("");
  const [actionReason, setActionReason] = useState("");
  const [returnPatientId, setReturnPatientId] = useState("");
  const [returnSelections, setReturnSelections] = useState<Record<string, boolean>>({});
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [editLines, setEditLines] = useState<LineDraft[]>([]);
  const [editPayments, setEditPayments] = useState<EditPaymentDraft[]>([]);
  const [editDiscount, setEditDiscount] = useState("");
  const [editReason, setEditReason] = useState("");
  const [actionMode, setActionMode] = useState<"Cash" | "UPI" | "Card">("Cash");
  const [actionPaymentDate, setActionPaymentDate] = useState(todayString());
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get("search") ?? "");
  const [statusFilter, setStatusFilter] = useState(() => new URLSearchParams(window.location.search).get("status") ?? "all");
  const [paymentDate, setPaymentDate] = useState(paymentDateFromUrl);
  const [invoiceTab, setInvoiceTab] = useState<"register" | "payments">(() => {
    const value = new URLSearchParams(window.location.search).get("tab");
    if (value === "payments") return "payments";
    if (value === "patients") return "register";
    return paymentDateFromUrl() ? "payments" : "register";
  });
  const [registerCategory, setRegisterCategory] = useState<RegisterCategory>(() => {
    const value = new URLSearchParams(window.location.search).get("category") ?? "all";
    return isRegisterCategory(value) ? value : "all";
  });
  const [invoicePage, setInvoicePage] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("page")) || 1));
  const [error, setError] = useState(() => pharmacyResaleMode && new URLSearchParams(window.location.search).get("fromPrescription") === "1" && !initialPrefill
    ? "The prescription prefill expired or could not be read. Return to Prescription Review and open Resale Bills again."
    : "");
  const [billRange, setBillRange] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const fallback = { from: `${todayString().slice(0, 7)}-01`, to: todayString() };
    const from = params.get("dateFrom") ?? "";
    const to = params.get("dateTo") ?? "";
    return { from: isDateOnly(from) ? from : fallback.from, to: isDateOnly(to) ? to : fallback.to };
  });
  const invoiceFilterKey = useRef(`${billRange.from}|${billRange.to}|${invoiceTab}|${paymentDate}|${search}|${statusFilter}`);
  const patientsQuery = useListPatients({}, { query: { enabled: !pharmacyResaleMode } });
  const resalePatientsQuery = useListPharmacyResalePatients({ query: { enabled: pharmacyResaleMode } });
  const medicinesQuery = useListMedicines({});
  const stockQuery = useGetStock({ query: { enabled: !pharmacyResaleMode } });
  const resaleStockQuery = useGetPharmacyResaleStock({ query: { enabled: pharmacyResaleMode } });
  const settingsQuery = useGetClinicSettings();
  const billsQuery = useListBills(invoiceTab === "payments" ? { paymentDate: paymentDate || todayString() } : billRange, {
    query: { enabled: !pharmacyResaleMode, refetchInterval: 30_000, refetchOnWindowFocus: true },
  });
  const resaleBillsQuery = useListPharmacyResaleBills({
    query: { enabled: pharmacyResaleMode, refetchInterval: 30_000, refetchOnWindowFocus: true },
  });
  const createBill = useCreateBill();
  const createResaleBill = useCreatePharmacyResaleBill();
  const editBillMutation = useEditBill();
  const addPayment = useAddBillPayment();
  const addResaleBillPayment = useAddPharmacyResaleBillPayment();
  const returnBill = useReturnBill();
  const returnResaleBill = useReturnPharmacyResaleBill();
  const patientRows = pharmacyResaleMode
    ? rows(resalePatientsQuery.data)
    : rows(patientsQuery.data).filter((patient) => patient.archived !== true);
  const medicineRows = rows(medicinesQuery.data).filter((medicine) => medicine.active !== false);
  const rawStockRows = pharmacyResaleMode ? rows(resaleStockQuery.data) : rows(stockQuery.data);
  const stockRows = pharmacyResaleMode
    ? rawStockRows.map((entry) => ({ ...record(entry.medicine), stockQuantity: entry.quantity, batches: entry.batches }))
    : rawStockRows;
  const settings = record(settingsQuery.data);
  const allServiceRows = Array.isArray(settings.services) ? settings.services.map((value) => record(value)) : [];
  const serviceRows = allServiceRows.filter((service) => service.active !== false);
  const flatBatches = useMemo(() => stockRows.flatMap((entry) => Array.isArray(entry.batches) ? entry.batches as ApiRow[] : []), [stockRows]);
  const filterBills = (source: ApiRow[]) => source.filter((bill) => {
    if (pharmacyResaleMode && invoiceTab === "register" && (text(bill.date) < billRange.from || text(bill.date) > billRange.to)) return false;
    if (invoiceTab !== "payments" && statusFilter === "all" && Array.isArray(bill.replacedByInvoiceNos) && bill.replacedByInvoiceNos.length > 0) return false;
    const patient = record(bill.patientId);
    const query = search.trim().toLowerCase();
    const searchable = [bill.invoiceNo, bill.previousInvoiceNo, patientDisplayName(patient), patient.patientId, patient.phone, bill.walkInName];
    return (!query || searchable.some((value) => text(value).toLowerCase().includes(query))) && (statusFilter === "all" || text(bill.status) === statusFilter);
  });
  const activeBillRows = pharmacyResaleMode ? rows(resaleBillsQuery.data) : rows(billsQuery.data);
  const returnableBillRows = activeBillRows.filter((bill) =>
    !["Cancelled", "Returned", "Adjusted"].includes(text(bill.status))
    && billReturnLines(bill).some((line) => line.remainingQuantity > 0),
  );
  const returnablePatientOptions = [...new Map(returnableBillRows
    .filter((bill) => patientIdForBill(bill))
    .map((bill) => {
      const patient = record(bill.patientId);
      const value = patientIdForBill(bill);
      return [value, {
        value,
        label: `${text(patient.patientId)} · ${patientDisplayName(patient)}${text(patient.phone) ? ` · ${text(patient.phone)}` : ""}`,
        searchText: `${text(patient.patientId)} ${patientDisplayName(patient)} ${text(patient.phone)}`,
      }] as const;
    }))].map(([, option]) => option);
  const filteredBills = sortInvoiceRows(filterBills(activeBillRows).filter((bill) =>
    pharmacyResaleMode || registerCategory === "all" || registerCategoryLabel(bill, allServiceRows) === ({
      consultation: "Consultation",
      procedure: "Procedure",
      pharmacy: "Pharmacy",
      all: "",
    }[registerCategory]),
  ));
  const displayedBills = filteredBills;
  const displayedBillsLoading = pharmacyResaleMode ? resaleBillsQuery.isLoading : billsQuery.isLoading;
  const displayedBillsError = pharmacyResaleMode ? resaleBillsQuery.isError : billsQuery.isError;
  const selectedPaymentDate = paymentDate || todayString();
  const paymentTransactions = filteredBills.flatMap((bill) => {
    const billPayments = Array.isArray(bill.payments) ? bill.payments as ApiRow[] : [];
    return billPayments
      .map((payment, index) => ({ bill, payment, index }))
      .filter(({ payment }) => paymentDateKey(payment.paidAt) === selectedPaymentDate);
  }).sort((left, right) => new Date(text(right.payment.paidAt)).getTime() - new Date(text(left.payment.paidAt)).getTime());
  const paymentPageData = paginate(paymentTransactions, invoicePage);
  const displayedPaymentTotal = paymentTransactions.reduce((sum, entry) => sum + number(entry.payment.amountPaise), 0);
  const invoiceListPath = pharmacyResaleMode ? "/pharmacy/resale-bills" : "/billing";
  const createPending = pharmacyResaleMode ? createResaleBill.isPending : createBill.isPending;
  const paymentPending = pharmacyResaleMode ? addResaleBillPayment.isPending : addPayment.isPending;
  const returnPending = pharmacyResaleMode ? returnResaleBill.isPending : returnBill.isPending;
  useEffect(() => {
    const key = `${billRange.from}|${billRange.to}|${invoiceTab}|${paymentDate}|${search}|${statusFilter}|${registerCategory}`;
    if (invoiceFilterKey.current === key) return;
    invoiceFilterKey.current = key;
    setInvoicePage(1);
  }, [billRange.from, billRange.to, invoiceTab, paymentDate, registerCategory, search, statusFilter]);
  useEffect(() => {
    replaceCurrentQueryState({
      tab: invoiceTab,
      category: registerCategory === "all" ? null : registerCategory,
      search,
      status: statusFilter,
      paymentDate: invoiceTab === "payments" ? paymentDate : null,
      dateFrom: billRange.from,
      dateTo: billRange.to,
      page: invoicePage,
      patientPage: null,
      patientInvoicePage: null,
      scope: null,
    });
  }, [billRange.from, billRange.to, invoicePage, invoiceTab, paymentDate, registerCategory, search, statusFilter]);
  useEffect(() => {
    if (!initialPrefill) return;
    try {
      window.sessionStorage.removeItem(RESALE_PREFILL_KEY);
    } catch {
      // The prefill is already in component state; storage is only a one-time handoff.
    }
  }, [initialPrefill]);
  useEffect(() => {
    const open = () => openCreateScreen();
    window.addEventListener("skinveda:new-invoice", open);
    return () => window.removeEventListener("skinveda:new-invoice", open);
  }, []);
  function openCreateScreen() {
    clearResalePrefill();
    setScreen("create");
    setPatientId("");
    setWalkInName("");
    setLines([emptyLine(pharmacyResaleMode ? "medicine" : "service")]);
    setPayments([blankPayment()]);
    setBillDiscount("");
    setError("");
  }
  function clearResalePrefill() {
    try {
      window.sessionStorage.removeItem(RESALE_PREFILL_KEY);
    } catch {
      // The query marker is still removed when session storage is unavailable.
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("fromPrescription");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }
  function selectInvoiceTab(tab: "register" | "payments") {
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

  function selectRegisterCategory(category: RegisterCategory) {
    setRegisterCategory(category);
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
    const medicine = medicineRows.find((entry) => text(entry._id) === medicineId);
    updateLine(index, { medicineId, medicineName: text(medicine?.name), batchId: "", unitPricePaise: null });
  }
  function chooseBatch(index: number, batchId: string) {
    const batch = flatBatches.find((entry) => text(entry._id) === batchId);
    updateLine(index, { batchId, unitPricePaise: batchId && batch ? number(batch.mrpPaise) : null });
  }
  function chooseService(index: number, serviceId: string) {
    updateLine(index, { serviceId, medicineId: "", medicineName: "", batchId: "" });
  }
  function updatePayment(index: number, patch: Partial<PaymentDraft>) {
    setPayments((current) => current.map((payment, paymentIndex) => paymentIndex === index ? { ...payment, ...patch } : payment));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (pharmacyResaleMode && !patientId) return setError("Choose a patient for this pharmacy resale bill.");
    if (!pharmacyResaleMode && !patientId && !walkInName.trim()) return setError("Choose a patient or enter a walk-in customer name.");
    if (lines.length === 0) return setError("Add at least one item, or return to Prescription Review if the patient is not buying medicine.");
    if (pharmacyResaleMode && lines.some((line) => line.type !== "medicine")) return setError("Pharmacy resale bills can include medicine items only.");
    if (!pharmacyResaleMode && lines.some((line) => line.type !== "service")) return setError("Medicine sales must be created in Pharmacy → Resale Bills.");
    if (pharmacyResaleMode && lines.some((line) => !line.medicineId || !line.batchId)) return setError("Choose a medicine and batch for each resale bill item.");
    if (pharmacyResaleMode && lines.some((line) => {
      const batch = flatBatches.find((entry) => text(entry._id) === line.batchId);
      return line.unitPricePaise === null || line.unitPricePaise < 0 || !batch || line.unitPricePaise > number(batch.mrpPaise);
    })) return setError("Enter a unit price at or below the selected batch MRP.");
    if (!pharmacyResaleMode && lines.some((line) => !line.serviceId)) return setError("Choose a clinic service for each invoice line.");
    if (lines.some((line) => !Number.isInteger(Number(line.quantity)) || Number(line.quantity) < 1)) return setError("Enter a whole quantity of at least 1 for each line.");
    if (pharmacyResaleMode && lines.some((line) => {
      const batch = flatBatches.find((entry) => text(entry._id) === line.batchId);
      return !batch || Number(line.quantity) > number(batch.quantity);
    })) return setError("Quantity exceeds the selected batch's available stock.");
    const billPayments = payments.filter((payment) => Number(payment.amount) > 0).map((payment) => ({
      mode: payment.mode,
      amountPaise: Math.round(Number(payment.amount) * 100),
    }));
    const data: BillInput = {
      patientId: patientId || null,
      walkInName: patientId ? "" : walkInName.trim(),
      discountPaise: Math.round(Number(billDiscount || 0) * 100),
      lines: lines.map((line) => ({
        type: line.type,
        medicineId: line.type === "medicine" ? line.medicineId : null,
        serviceId: line.type === "service" ? line.serviceId : null,
        batchId: line.batchId || null,
        quantity: Number(line.quantity),
        discountPaise: pharmacyResaleMode ? line.discountPaise : line.discountPaise,
        ...(pharmacyResaleMode ? { unitPricePaise: line.unitPricePaise ?? 0 } : {}),
      })),
      payments: billPayments,
    };
    const createMutation = pharmacyResaleMode ? createResaleBill : createBill;
    createMutation.mutate({ data }, {
      onSuccess: (result) => {
        const saved = record(result);
        const patient = patientRows.find((entry) => text(entry._id) === patientId);
        const receiptLines = Array.isArray(saved.lines) ? saved.lines.map((entry) => {
          const line = record(entry);
          const batch = flatBatches.find((candidate) => text(candidate._id) === text(line.batchId));
          return { ...line, batchDetails: batch ? { batchNo: batch.batchNo, expiry: batch.expiry } : null };
        }) : [];
        setSelectedBill({ ...saved, patientId: patient ?? saved.patientId, lines: receiptLines });
        notifySuccess(pharmacyResaleMode
          ? `Pharmacy resale bill ${text(record(result).invoiceNo)} created. The server calculated GST and updated stock.`
          : `Invoice ${text(record(result).invoiceNo)} created. The server calculated GST and updated stock.`);
        clearResalePrefill();
        setLines([emptyLine(pharmacyResaleMode ? "medicine" : "service")]);
        setPayments([blankPayment()]);
        setBillDiscount("");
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
  function startEditingBill(bill: ApiRow) {
    const billLines = Array.isArray(bill.lines) ? bill.lines.map(record) : [];
    const billPayments = Array.isArray(bill.payments) ? bill.payments.map(record) : [];
    setSelectedBill(bill);
    setEditLines(billLines.map((line) => ({
      type: line.type === "medicine" ? "medicine" : "service",
      medicineId: text(line.medicineId),
      medicineName: text(line.name),
      serviceId: text(line.serviceId),
      batchId: text(line.batchId),
      quantity: number(line.quantity),
      unitPricePaise: number(line.unitPricePaise),
      discountPaise: 0,
    })));
    setEditPayments(billPayments.map((payment) => ({
      mode: text(payment.mode, "Cash") as EditPaymentDraft["mode"],
      amount: (number(payment.amountPaise) / 100).toFixed(2),
      paidAt: paymentDateKey(payment.paidAt) || todayString(),
    })));
    setEditDiscount((number(bill.discountPaise) / 100).toFixed(2));
    setEditReason("");
    setError("");
    setScreen("edit");
  }
  function updateEditLine(index: number, patch: Partial<LineDraft>) {
    setEditLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  }
  function chooseEditMedicine(index: number, medicineId: string) {
    const batch = flatBatches.find((entry) => text(entry.medicineId) === medicineId);
    updateEditLine(index, {
      medicineId,
      medicineName: text(medicineRows.find((entry) => text(entry._id) === medicineId)?.name),
      serviceId: "",
      batchId: text(batch?._id),
      unitPricePaise: batch ? number(batch.mrpPaise) : null,
    });
  }
  function chooseEditBatch(index: number, batchId: string) {
    const batch = flatBatches.find((entry) => text(entry._id) === batchId);
    updateEditLine(index, { batchId, unitPricePaise: batch ? number(batch.mrpPaise) : null });
  }
  function chooseEditService(index: number, serviceId: string) {
    const service = serviceRows.find((entry) => text(entry.id) === serviceId);
    updateEditLine(index, {
      serviceId,
      medicineId: "",
      medicineName: "",
      batchId: "",
      unitPricePaise: service ? number(service.feePaise) : null,
    });
  }
  function addEditLine() {
    const category = selectedBill ? invoiceCategoryLabel(selectedBill, allServiceRows) : "";
    setEditLines((current) => [...current, { ...emptyLine(), type: category === "Medicines" ? "medicine" : "service" }]);
  }
  function saveBillEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedBill) return;
    if (!editReason.trim()) return setError("Enter an edit reason before saving.");
    if (editLines.some((line) => !line.quantity || !Number.isInteger(Number(line.quantity)) || line.unitPricePaise === null || line.unitPricePaise < 0)) {
      return setError("Enter valid quantities and prices for every bill line.");
    }
    if (editLines.some((line) => line.type === "medicine" ? !line.medicineId || !line.batchId : !line.serviceId)) {
      return setError("Choose the medicine and batch or clinic service for every bill line.");
    }
    const paymentRows = editPayments.filter((payment) => payment.amount.trim() !== "");
    if (paymentRows.some((payment) => {
      const amount = Number(payment.amount);
      return !Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.0001 || !/^\d{4}-\d{2}-\d{2}$/.test(payment.paidAt);
    })) {
      return setError("Enter a valid payment amount and date for every payment.");
    }
    const payments = paymentRows.map((payment) => ({
      mode: payment.mode,
      amountPaise: Math.round(Number(payment.amount) * 100),
      paidAt: payment.paidAt,
    }));
    const data: BillEditInput = {
      reason: editReason.trim(),
      discountPaise: Math.round(Number(editDiscount || 0) * 100),
      lines: editLines.map((line) => ({
        type: line.type,
        medicineId: line.type === "medicine" ? line.medicineId : null,
        serviceId: line.type === "service" ? line.serviceId : null,
        batchId: line.type === "medicine" ? line.batchId : null,
        quantity: Number(line.quantity),
        unitPricePaise: line.unitPricePaise ?? 0,
        discountPaise: line.discountPaise,
      })),
      payments,
    };
    editBillMutation.mutate({ id: text(selectedBill._id), data }, {
      onSuccess: (result) => {
        notifySuccess(`Invoice ${text(record(result).invoiceNo)} updated. The prior values and edit reason were retained.`);
        setSelectedBill(null);
        setScreen("list");
        setError("");
        void queryClient.invalidateQueries();
      },
      onError: (failure) => setError(errorMessage(failure, "Bill changes could not be saved.")),
    });
  }
  function sendBill(bill: ApiRow) {
    const patient = record(bill.patientId);
    const phoneDigits = text(patient.phone).replace(/\D/g, "");
    if (!phoneDigits) {
      setError("Add a patient phone number before sending this bill.");
      return;
    }
    const localPhone = phoneDigits.replace(/^0+/, "");
    const whatsappNumber = localPhone.length === 10 ? `91${localPhone}` : localPhone;
    const message = [
      `SkinVeda invoice ${text(bill.invoiceNo)}`,
      `Date: ${displayDate(bill.date)}`,
      `Category: ${pharmacyResaleMode ? "Medicines" : invoiceCategoryLabel(bill, allServiceRows)}`,
      `Total: ${money(number(bill.totalPaise))}`,
      `Paid: ${money(number(bill.paidPaise))}`,
      `Due: ${money(number(bill.duePaise))}`,
    ].join("\n");
    const link = document.createElement("a");
    link.href = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.click();
    notifySuccess("WhatsApp opened with the invoice summary. Review it before sending.");
  }
  function recordReturn(bill: ApiRow) {
    if (!billReturnLines(bill).some((line) => line.remainingQuantity > 0)) {
      setError("This bill has no medicine quantity available to return.");
      return;
    }
    setAction({ type: "return", bill });
    setReturnPatientId(patientIdForBill(bill));
    setReturnSelections({});
    setReturnQuantities({});
    setActionAmount("");
    setActionReason("");
    setError("");
    setScreen("action");
  }
  function chooseReturnPatient(patientId: string) {
    const bill = returnableBillRows.find((entry) => patientIdForBill(entry) === patientId);
    if (!bill) {
      setError("This patient has no medicine bill with a remaining return quantity in the current invoice list.");
      return;
    }
    setReturnPatientId(patientId);
    setAction({ type: "return", bill });
    setReturnSelections({});
    setReturnQuantities({});
    setError("");
  }
  function chooseReturnBill(billId: string) {
    const bill = returnableBillRows.find((entry) => text(entry._id) === billId);
    if (!bill) return;
    setAction({ type: "return", bill });
    setReturnSelections({});
    setReturnQuantities({});
    setError("");
  }
  function submitAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    setError("");
    const done = (message: string) => { notifySuccess(message); setScreen("list"); setAction(null); setSelectedBill(null); void queryClient.invalidateQueries(); };
    const fail = (failure: unknown) => setError(errorMessage(failure, "Billing action could not be completed."));
    if (action.type === "payment") {
      const amount = Number(actionAmount);
      if (!Number.isFinite(amount) || amount <= 0) return setError("Enter a valid positive amount.");
      if (Math.abs(amount * 100 - Math.round(amount * 100)) > 0.0001) return setError("Enter a payment amount with up to two decimal places.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(actionPaymentDate)) return setError("Choose a valid payment date.");
      const amountPaise = Math.round(amount * 100);
      if (amountPaise > number(action.bill.duePaise)) return setError("Payment exceeds the outstanding balance.");
      const payload = { id: text(action.bill._id), data: { payments: [{ mode: actionMode, amountPaise, paidAt: actionPaymentDate }] } };
      const options = { onSuccess: () => done(amountPaise === number(action.bill.duePaise) ? "Invoice fully paid and payment recorded." : "Partial payment recorded for this invoice."), onError: fail };
      if (pharmacyResaleMode) addResaleBillPayment.mutate(payload, options);
      else addPayment.mutate(payload, options);
      return;
    }
    if (!actionReason.trim()) return setError("Enter a reason.");
    const items = billReturnLines(action.bill)
      .filter((line) => returnSelections[line.batchId])
      .map((line) => ({ batchId: line.batchId, quantity: Number(returnQuantities[line.batchId]) }));
    if (items.length === 0) return setError("Select at least one medicine and enter a return quantity.");
    if (items.some((item) => !Number.isInteger(item.quantity) || item.quantity < 1)) return setError("Enter a whole return quantity for every selected medicine.");
    const overLimit = items.some((item) => {
      const line = billReturnLines(action.bill).find((candidate) => candidate.batchId === item.batchId);
      return !line || item.quantity > line.remainingQuantity;
    });
    if (overLimit) return setError("A return quantity exceeds the remaining billed quantity.");
    const payload = { id: text(action.bill._id), data: { items, reason: actionReason.trim() } };
    const options = { onSuccess: () => done("Return recorded and stock restored. Any refund due is shown in the register."), onError: fail };
    if (pharmacyResaleMode) returnResaleBill.mutate(payload, options);
    else returnBill.mutate(payload, options);
  }

  const calculateEstimate = () => {
    const bases = lines.map((line) => {
      const medicine = medicineRows.find((item) => text(item._id) === line.medicineId);
      const service = serviceRows.find((item) => text(item.id) === line.serviceId);
      const quantity = Number(line.quantity) || 0;
      const batch = line.batchId ? flatBatches.find((item) => text(item._id) === line.batchId) : flatBatches.filter((item) => text(item.medicineId) === line.medicineId && text(item.expiry) >= todayString() && number(item.quantity) >= quantity).sort((a, b) => text(a.expiry).localeCompare(text(b.expiry)) || text(a.createdAt).localeCompare(text(b.createdAt)))[0];
      const priceIncludesGst = line.type === "medicine";
      const unitPricePaise = priceIncludesGst
        ? pharmacyResaleMode ? line.unitPricePaise ?? number(batch?.mrpPaise) : number(batch?.mrpPaise)
        : number(service?.feePaise);
      const gross = unitPricePaise * quantity;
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
  const actionReturnLines = action?.type === "return" ? billReturnLines(action.bill) : [];
  const actionReturnBills = action?.type === "return"
    ? [action.bill, ...returnableBillRows.filter((bill) => text(bill._id) !== text(action.bill._id))]
      .filter((bill) => returnPatientId
        ? patientIdForBill(bill) === returnPatientId
        : text(bill._id) === text(action.bill._id))
    : [];
  const actionReturnTotalPaise = actionReturnLines.reduce((sum, line) => {
    const quantity = returnSelections[line.batchId] ? Number(returnQuantities[line.batchId]) || 0 : 0;
    return sum + estimateReturnCredit(line, quantity);
  }, 0);

  function registerPaymentStatus(bills: ApiRow[]): string {
    const activeBills = bills.filter((bill) => bill.status !== "Cancelled" && bill.status !== "Returned");
    if (activeBills.length === 0) {
      return bills.some((bill) => bill.status === "Returned") ? "Returned" : "Cancelled";
    }
    const duePaise = activeBills.reduce((sum, bill) => sum + Math.max(0, number(bill.duePaise)), 0);
    if (duePaise === 0) return "Paid";
    const paidPaise = activeBills.reduce((sum, bill) => sum + Math.max(0, number(bill.paidPaise)), 0);
    return paidPaise > 0 ? "Partial" : "Unpaid";
  }

  function renderRegister(invoiceRows: ApiRow[]) {
    const grouped = groupInvoiceVisits(invoiceRows);
    const page = paginate(grouped, invoicePage);
    const singleCategoryView = pharmacyResaleMode || registerCategory !== "all";
    const categories = pharmacyResaleMode
      ? ["Pharmacy"]
      : registerCategory === "all"
        ? ["Consultation", "Procedure", "Pharmacy"]
        : [{
          consultation: "Consultation",
          procedure: "Procedure",
          pharmacy: "Pharmacy",
          all: "",
        }[registerCategory]];
    return <><div className="table-scroll billing-register-scroll"><table className={`data-table billing-register-table${singleCategoryView ? " is-category-view" : ""}`}><thead><tr><th>Date</th><th>Patient ID</th><th>Patient</th>{categories.map((category) => <th key={category}>{category}</th>)}<th>Total</th><th>Payment status</th></tr></thead><tbody>
      {page.items.map(([key, bills]) => {
        const first = bills[0]!;
        const patient = record(first.patientId);
        return <tr key={key}>
          <td>{displayDate(first.date)}</td>
          <td>{text(patient.patientId, "—")}</td>
          <td>{patientDisplayName(patient, text(first.walkInName, "Walk-in"))} <DemoTag value={first.isDemo || patient.isDemo} /></td>
          {categories.map((category) => {
            const categoryBills = bills.filter((bill) => {
              return registerCategoryLabel(bill, allServiceRows) === category;
            });
            return <td key={category} className="billing-category-cell">{categoryBills.length === 0 ? <span className="text-muted-foreground">—</span> : categoryBills.map((bill) => {
              const label = invoiceCategoryLabel(bill, allServiceRows);
              return <div key={text(bill._id)} className="billing-category-entry">
              <div>{label === "Mixed" && <span className="billing-category-status">Mixed invoice</span>}<button type="button" className="billing-invoice-link" aria-label={`Open invoice ${text(bill.invoiceNo)}`} title="Open invoice" data-testid={`open-invoice-${text(bill._id)}`} onClick={() => { setSelectedBill(bill); setScreen("view"); }}>{text(bill.invoiceNo)}</button></div>
            </div>;
            })}</td>;
          })}
          <td>{money(bills.reduce((sum, bill) => sum + number(bill.totalPaise), 0))}</td>
          <td><StatusPill value={registerPaymentStatus(bills)} /></td>
        </tr>;
      })}
    </tbody></table></div><Pagination total={grouped.length} page={page.page} onPageChange={setInvoicePage} id="billing-register" label="Visits" alwaysShow /></>;
  }

  function renderPaymentHistory() {
    if (displayedBillsLoading) return <LoadingBlock />;
    if (displayedBillsError) return <ErrorNotice error={pharmacyResaleMode ? resaleBillsQuery.error : billsQuery.error} fallback="Payment history could not be loaded." />;
    if (paymentTransactions.length === 0) {
      return <EmptyState title="No payments on this date" detail="Choose another payment date or change the search and invoice status filters." />;
    }
    return <>
      <div className="billing-summary-strip mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Collected on {displayDate(selectedPaymentDate)}</p><p className="mt-1 text-xs text-muted-foreground">{paymentTransactions.length} payment {paymentTransactions.length === 1 ? "entry" : "entries"}</p></div>
        <strong className="text-xl text-primary">{money(displayedPaymentTotal)}</strong>
      </div>
      <div className="table-scroll billing-flat-scroll"><table className="data-table billing-payment-table">
        <thead><tr><th>Payment date / time</th><th>Invoice</th><th>Patient</th><th>Category</th><th>Amount paid</th><th>Method</th></tr></thead>
        <tbody>{paymentPageData.items.map(({ bill, payment, index }) => {
          const patient = record(bill.patientId);
          return <tr key={`${text(bill._id)}-${index}`}>
            <td>{paymentDateTimeLabel(payment.paidAt)}</td>
            <td><button type="button" className="billing-invoice-link" aria-label={`Open invoice ${text(bill.invoiceNo)}`} title="Open invoice" data-testid={`view-payment-invoice-${text(bill._id)}`} onClick={() => { setSelectedBill(bill); setScreen("view"); }}>{text(bill.invoiceNo)}</button></td>
            <td>{patientDisplayName(patient, text(bill.walkInName, "Walk-in"))}</td>
            <td>{registerCategoryLabel(bill, allServiceRows)}</td>
            <td><strong>{money(number(payment.amountPaise))}</strong></td>
            <td>{text(payment.mode, "—")}</td>
          </tr>;
        })}</tbody>
      </table></div>
      <Pagination total={paymentTransactions.length} page={paymentPageData.page} onPageChange={setInvoicePage} id="billing-payments" label="Payments" alwaysShow />
    </>;
  }

  const canRecordPreviewPayment = Boolean(selectedBill && number(selectedBill.duePaise) > 0 && selectedBill.status !== "Cancelled");
  const returnableMedicineLines = selectedBill && Array.isArray(selectedBill.lines)
    ? (selectedBill.lines as ApiRow[]).filter((line) => line.type === "medicine" && Boolean(text(line.batchId)))
    : [];

  return pageFrame(
    <div className="billing-page">
      {error && <div className="mb-4"><ErrorNotice error={error} fallback="Billing action could not be completed." /></div>}
      {screen === "action" && action?.type === "return" && <Panel className="billing-return-panel" title="Sales return" detail="Select the returned medicines and enter the units to restore to stock." action={<BackButton fallback={invoiceListPath} label="Back to invoices" onClick={() => { setScreen("view"); setAction(null); setError(""); }} />}>
        <div className="billing-return-selectors">
          <Field label="Search patient">
            {returnPatientId ? <ClinicDropdown
              options={returnablePatientOptions}
              value={returnPatientId}
              onChange={chooseReturnPatient}
              placeholder="Select patient"
              searchable
              searchPlaceholder="Search by patient, ID or phone"
              emptyMessage="No medicine bills can be returned for this patient."
              ariaLabel="Search patient for sales return"
              testId="sales-return-patient"
            /> : <input className="input-control" value={patientDisplayName(record(action.bill.patientId), text(action.bill.walkInName, "Walk-in"))} disabled aria-label="Walk-in patient" />}
          </Field>
          <Field label="Bill / invoice">
            <Select value={text(action.bill._id)} data-testid="sales-return-invoice" onChange={chooseReturnBill}>
              {actionReturnBills.map((bill) => <option key={text(bill._id)} value={text(bill._id)}>{text(bill.invoiceNo)} · {displayDate(bill.date)}</option>)}
            </Select>
          </Field>
        </div>
        <Notice type="warning">Returned quantities are added back in single units. Any refund is calculated separately and remains visible in the invoice register.</Notice>
        <form onSubmit={submitAction} className="mt-5 space-y-4">
          <div className="table-scroll billing-return-scroll">
            <table className="data-table billing-return-table">
              <thead><tr><th>Select</th><th>Product</th><th>Batch / expiry</th><th>Billed qty</th><th>Previously returned</th><th>Qty to return</th><th>Credit estimate</th></tr></thead>
              <tbody>{actionReturnLines.map((line) => {
                const selected = returnSelections[line.batchId] === true;
                const quantity = selected ? Number(returnQuantities[line.batchId]) || 0 : 0;
                return <tr key={line.batchId}>
                  <td><input aria-label={`Select ${line.name} for return`} data-testid={`select-return-${line.batchId}`} type="checkbox" disabled={line.remainingQuantity <= 0} checked={selected} onChange={(event) => {
                    const checked = event.target.checked;
                    setReturnSelections((current) => ({ ...current, [line.batchId]: checked }));
                    setReturnQuantities((current) => ({ ...current, [line.batchId]: checked ? String(Math.min(1, line.remainingQuantity)) : "" }));
                  }} /></td>
                  <td><strong>{line.name}</strong></td>
                  <td>{line.batchNo}{line.expiry ? <small className="block text-muted-foreground">Exp {displayDate(line.expiry)}</small> : null}</td>
                  <td>{line.soldQuantity}</td>
                  <td>{line.previouslyReturned}</td>
                  <td><input aria-label={`Return quantity for ${line.name}`} data-testid={`return-quantity-${line.batchId}`} className="input-control billing-return-quantity" type="number" min="1" max={line.remainingQuantity} step="1" value={returnQuantities[line.batchId] ?? ""} disabled={!selected || line.remainingQuantity <= 0} onChange={(event) => setReturnQuantities((current) => ({ ...current, [line.batchId]: event.target.value }))} /></td>
                  <td>{money(estimateReturnCredit(line, quantity))}</td>
                </tr>;
              })}</tbody>
            </table>
            {actionReturnLines.length === 0 && <EmptyState title="No medicine lines to return" detail="This invoice does not contain batch-tracked medicines." />}
          </div>
          <div className="billing-return-footer">
            <Field label="Return reason"><textarea className="input-control min-h-[82px] py-3" required maxLength={500} value={actionReason} onChange={(event) => setActionReason(event.target.value)} /></Field>
            <div className="billing-return-total"><span>Estimated return value</span><strong>{money(actionReturnTotalPaise)}</strong></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => { setScreen("view"); setAction(null); setError(""); }}>Keep bill</Button>
            <Button type="submit" variant="primary" disabled={returnPending}><PackageCheck size={15} />{returnPending ? "Saving return…" : "Submit sales return"}</Button>
          </div>
        </form>
      </Panel>}
      {action?.type === "payment" && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !paymentPending) { setAction(null); setError(""); } }}>
        <section role="dialog" aria-modal="true" aria-labelledby="payment-dialog-title" className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
          <div className="mb-5"><h2 id="payment-dialog-title" className="text-xl font-semibold">Record invoice payment</h2><p className="mt-1 text-sm text-muted-foreground">Invoice {text(action.bill.invoiceNo)} · Outstanding {money(number(action.bill.duePaise))}</p></div>
          <form onSubmit={submitAction} className="space-y-4">
            <Field label="Payment amount (₹)"><input className="input-control" type="number" required min="0.01" step="0.01" max={(number(action.bill.duePaise) / 100).toFixed(2)} value={actionAmount} onChange={(event) => setActionAmount(event.target.value)} /></Field>
            <p className="text-xs text-muted-foreground">You can record a partial payment. Remaining after this payment: {money(actionRemainingPaise)}.</p>
            <Field label="Payment date"><input className="input-control" type="date" required value={actionPaymentDate} onChange={(event) => setActionPaymentDate(event.target.value)} /></Field>
            <Field label="Payment method"><Select value={actionMode} onChange={(value) => setActionMode(value as typeof actionMode)}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
            <p className="rounded-lg bg-[#f3f7f4] px-4 py-3 text-sm">This payment applies only to this {invoiceCategoryLabel(action.bill, allServiceRows).toLowerCase()} invoice.</p>
            {error && <ErrorNotice error={error} fallback="Payment could not be recorded." />}
            <div className="flex justify-end gap-2"><Button type="button" onClick={() => { setAction(null); setError(""); }} disabled={paymentPending}>Cancel</Button><Button type="submit" variant="primary" disabled={paymentPending}>{paymentPending ? "Saving…" : actionEnteredPaise === actionDuePaise ? "Confirm full payment" : "Record partial payment"}</Button></div>
          </form>
        </section>
      </div>}
      {screen === "edit" && selectedBill && <Panel
        className="billing-edit-panel"
        title="Edit bill"
        detail={`Invoice ${text(selectedBill.invoiceNo)} · ${displayDate(selectedBill.date)}`}
        action={<div className="billing-edit-top-actions">
          <Button type="submit" form="edit-bill-form" variant="primary" disabled={editBillMutation.isPending}><ReceiptText size={14} />{editBillMutation.isPending ? "Saving…" : "Save bill"}</Button>
          <Button type="button" onClick={() => { setScreen("view"); setError(""); }} disabled={editBillMutation.isPending}>Discard changes</Button>
        </div>}
      >
        <div className="billing-edit-meta">
          <div><span>Patient</span><strong>{patientDisplayName(record(selectedBill.patientId), text(selectedBill.walkInName, "Walk-in"))}</strong><small>{text(record(selectedBill.patientId).phone, "No phone on file")}</small></div>
          <div><span>Patient ID</span><strong>{text(record(selectedBill.patientId).patientId, "—")}</strong></div>
          <div><span>Bill category</span><strong>{pharmacyResaleMode ? "Medicines" : invoiceCategoryLabel(selectedBill, allServiceRows)}</strong></div>
          <div><span>Bill date</span><strong>{displayDate(selectedBill.date)}</strong></div>
        </div>
        <form id="edit-bill-form" onSubmit={saveBillEdit} className="billing-edit-form">
          <div className="billing-edit-section-heading"><h3>Bill items</h3><Button type="button" data-testid="add-edit-bill-line" onClick={addEditLine}><Plus size={14} />Add item</Button></div>
          <div className="table-scroll billing-edit-table-scroll">
            <table className="data-table billing-edit-table">
              <thead><tr><th>Type / service or medicine</th><th>Batch</th><th>Qty</th><th>Unit price (₹)</th><th>Line discount (₹)</th><th>Action</th></tr></thead>
              <tbody>{editLines.map((line, index) => {
                const originals = Array.isArray(selectedBill.lines) ? selectedBill.lines.map(record) : [];
                const original = originals.find((entry) => line.type === "medicine"
                  ? text(entry.batchId) === line.batchId && text(entry.medicineId) === line.medicineId
                  : text(entry.serviceId) === line.serviceId);
                const category = invoiceCategoryLabel(selectedBill, allServiceRows);
                const allowedServices = serviceRows.filter((service) => category === "Mixed"
                  || category === "Consultation" && text(service.category) === "consultation"
                  || category === "Procedure" && text(service.category) !== "consultation");
                const medicine = medicineRows.find((entry) => text(entry._id) === line.medicineId);
                const batchOptions = flatBatches.filter((entry) => text(entry.medicineId) === line.medicineId);
                const currentBatchIsListed = batchOptions.some((entry) => text(entry._id) === line.batchId);
                return <tr key={`${line.type}-${index}`}>
                  <td>
                    {category === "Mixed" && <Select aria-label={`Line ${index + 1} type`} data-testid={`edit-line-type-${index}`} value={line.type} onChange={(value) => updateEditLine(index, { type: value as LineDraft["type"], medicineId: "", serviceId: "", batchId: "", unitPricePaise: null })}><option value="service">Clinic service</option><option value="medicine">Medicine</option></Select>}
                    {line.type === "medicine" ? <Select aria-label={`Medicine line ${index + 1}`} data-testid={`edit-medicine-${index}`} value={line.medicineId} onChange={(value) => chooseEditMedicine(index, value)}><option value="">Choose medicine</option>{!medicine && line.medicineId && <option value={line.medicineId}>{text(original?.name, "Current medicine")}</option>}{medicineRows.map((entry) => <option key={text(entry._id)} value={text(entry._id)}>{text(entry.name)}</option>)}</Select>
                      : <Select aria-label={`Service line ${index + 1}`} data-testid={`edit-service-${index}`} value={line.serviceId} onChange={(value) => chooseEditService(index, value)}><option value="">Choose service</option>{!allowedServices.some((entry) => text(entry.id) === line.serviceId) && line.serviceId && <option value={line.serviceId}>{text(original?.name, "Current service")}</option>}{allowedServices.map((entry) => <option key={text(entry.id)} value={text(entry.id)}>{text(entry.name)} · {money(number(entry.feePaise))}</option>)}</Select>}
                  </td>
                  <td>{line.type === "medicine" ? <Select aria-label={`Batch for line ${index + 1}`} data-testid={`edit-batch-${index}`} value={line.batchId} onChange={(value) => chooseEditBatch(index, value)}><option value="">Choose batch</option>{line.batchId && !currentBatchIsListed && <option value={line.batchId}>{text(record(original?.batchDetails).batchNo, "Current batch")}</option>}{batchOptions.map((entry) => <option key={text(entry._id)} value={text(entry._id)}>{text(entry.batchNo)} · exp {displayDate(entry.expiry)} · {number(entry.quantity)} units</option>)}</Select> : <span className="text-muted-foreground">—</span>}</td>
                  <td><input aria-label={`Quantity for line ${index + 1}`} data-testid={`edit-line-quantity-${index}`} className="input-control billing-edit-number" type="number" min="1" step="1" value={line.quantity} onChange={(event) => updateEditLine(index, { quantity: event.target.value === "" ? "" : Number(event.target.value) })} /></td>
                  <td><input aria-label={`Unit price for line ${index + 1}`} data-testid={`edit-line-price-${index}`} className="input-control billing-edit-number" type="number" min="0" step="0.01" value={line.unitPricePaise === null ? "" : (line.unitPricePaise / 100).toFixed(2)} onChange={(event) => updateEditLine(index, { unitPricePaise: event.target.value === "" ? null : Math.round(Number(event.target.value) * 100) })} /></td>
                  <td><input aria-label={`Line discount for line ${index + 1}`} data-testid={`edit-line-discount-${index}`} className="input-control billing-edit-number" type="number" min="0" step="0.01" value={(line.discountPaise / 100).toFixed(2)} onChange={(event) => updateEditLine(index, { discountPaise: Math.max(0, Math.round(Number(event.target.value || 0) * 100)) })} /></td>
                  <td><button type="button" className="billing-edit-remove" data-testid={`remove-edit-line-${index}`} aria-label={`Remove line ${index + 1}`} disabled={editLines.length <= 1} onClick={() => setEditLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>Remove</button></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <div className="billing-edit-financials">
            <Field label="Invoice discount (₹)"><input aria-label="Invoice discount" data-testid="edit-invoice-discount" className="input-control" type="number" min="0" step="0.01" value={editDiscount} onChange={(event) => setEditDiscount(event.target.value)} /></Field>
            <div className="billing-edit-total"><span>Current total</span><strong>{money(number(selectedBill.totalPaise))}</strong></div>
          </div>
          <div className="billing-edit-section-heading"><h3>Payment details</h3><Button type="button" data-testid="add-edit-payment" onClick={() => setEditPayments((current) => [...current, blankEditPayment()])}><Plus size={14} />Add payment</Button></div>
          <div className="billing-edit-payments">
            {editPayments.map((payment, index) => <div key={index} className="billing-edit-payment-row">
              <Field label={`Payment method ${index + 1}`}><Select data-testid={`edit-payment-mode-${index}`} value={payment.mode} onChange={(value) => setEditPayments((current) => current.map((entry, rowIndex) => rowIndex === index ? { ...entry, mode: value as EditPaymentDraft["mode"] } : entry))}><option>Cash</option><option>UPI</option><option>Card</option><option>Credit</option><option>Debit</option><option>Bank transfer</option></Select></Field>
              <Field label="Amount (₹)"><input aria-label={`Payment amount ${index + 1}`} data-testid={`edit-payment-amount-${index}`} className="input-control" type="number" min="0.01" step="0.01" value={payment.amount} onChange={(event) => setEditPayments((current) => current.map((entry, rowIndex) => rowIndex === index ? { ...entry, amount: event.target.value } : entry))} /></Field>
              <Field label="Payment date"><input aria-label={`Payment date ${index + 1}`} data-testid={`edit-payment-date-${index}`} className="input-control" type="date" value={payment.paidAt} onChange={(event) => setEditPayments((current) => current.map((entry, rowIndex) => rowIndex === index ? { ...entry, paidAt: event.target.value } : entry))} /></Field>
              <button type="button" className="billing-edit-remove" aria-label={`Remove payment ${index + 1}`} data-testid={`remove-edit-payment-${index}`} disabled={editPayments.length <= 1} onClick={() => setEditPayments((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove</button>
            </div>)}
            {editPayments.length === 0 && <p className="text-sm text-muted-foreground">No payments recorded. Add a payment if needed.</p>}
          </div>
          <Field label="Edit reason"><textarea aria-label="Edit reason" data-testid="edit-bill-reason" className="input-control min-h-[82px] py-3" required maxLength={500} value={editReason} onChange={(event) => setEditReason(event.target.value)} /></Field>
          <Notice type="info">Saving records the reason and previous invoice values in the audit history. Invoice number and patient record stay unchanged.</Notice>
        </form>
      </Panel>}
      {screen === "create" && <Panel title={pharmacyResaleMode ? "Create pharmacy resale bill" : "Create clinic service invoice"} detail={pharmacyResaleMode ? "Enter the quantity, batch, and price for medicines chosen by the patient." : "Consultation and procedure payments are collected at appointment booking. Medicine sales are handled in Pharmacy → Resale Bills."} action={<BackButton fallback={invoiceListPath} label="Back to invoices" onClick={() => { clearResalePrefill(); setScreen("list"); setError(""); }} />}>
          <form onSubmit={submit} className="space-y-4">
             <div className={pharmacyResaleMode ? "resale-patient-grid" : "grid gap-3 sm:grid-cols-2"}>
                <Field className={pharmacyResaleMode ? "resale-patient-field" : ""} label="Patient">
                  {pharmacyResaleMode ? <ClinicDropdown
                    options={patientRows.map((patient) => ({
                      value: text(patient._id),
                      label: `${text(patient.patientId)} · ${patientDisplayName(patient)}${demoSuffix(patient.isDemo)}`,
                      searchText: `${text(patient.patientId)} ${patientDisplayName(patient)} ${text(patient.phone)}`,
                    }))}
                    value={patientId}
                    onChange={setPatientId}
                    placeholder={resalePatientsQuery.isLoading ? "Loading patients…" : "Select patient"}
                    searchable
                    searchPlaceholder="Search by patient name, ID or phone"
                    emptyMessage={resalePatientsQuery.isError ? "Patients could not be loaded." : "No patients match your search."}
                    ariaLabel="Select patient"
                    testId="select-resale-patient"
                    disabled={resalePatientsQuery.isLoading}
                  /> : <Select value={patientId} onChange={setPatientId}>
                    <option value="">Walk-in / no patient selected</option>
                    {patientRows.map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {patientDisplayName(patient)}{demoSuffix(patient.isDemo)}</option>)}
                  </Select>}
                </Field>
               {!pharmacyResaleMode && !patientId && <Field label="Walk-in customer name"><input className="input-control" value={walkInName} onChange={(event) => setWalkInName(event.target.value)} /></Field>}
            </div>
            {!pharmacyResaleMode && <Notice type="info">This form is for clinic services only. Appointment service payments are taken at booking; use Resale Bills for medicine purchases.</Notice>}
            <div className={pharmacyResaleMode ? "resale-lines" : "space-y-3"}>
              {lines.map((line, index) => {
                const selectedMedicine = medicineRows.find((medicine) => text(medicine._id) === line.medicineId);
                const selectedBatch = flatBatches.find((batch) => text(batch._id) === line.batchId);
                const unitPricePaise = line.unitPricePaise ?? number(selectedBatch?.mrpPaise);
                return <div key={index} className={pharmacyResaleMode ? "resale-bill-line" : "rounded-xl border border-border bg-[#fbfaf7] p-3"}>
                <div className={pharmacyResaleMode ? "resale-bill-line-grid" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
                   {pharmacyResaleMode ? <>
                      <Field label="Medicine"><Select value={line.medicineId} onChange={(value) => chooseMedicine(index, value)}><option value="">Choose medicine</option>{line.medicineId && !selectedMedicine && <option value={line.medicineId}>{line.medicineName || "Prescription medicine"}</option>}{medicineRows.map((medicine) => <option key={text(medicine._id)} value={text(medicine._id)}>{text(medicine.name)}{demoSuffix(medicine.isDemo)}</option>)}</Select>{line.medicineName && !line.medicineId && <small className="block pt-1 text-xs text-muted-foreground">From prescription: {line.medicineName}. Choose its pharmacy catalog item.</small>}</Field>
                      <div className="resale-stock-summary" aria-live="polite"><span>Available</span><strong>{line.medicineId ? `${number(selectedBatch?.quantity, number(stockRows.find((medicine) => text(medicine._id) === line.medicineId)?.stockQuantity))} units` : "—"}</strong></div>
                      <Field label="Batch"><Select value={line.batchId} onChange={(value) => chooseBatch(index, value)}><option value="">Select batch</option>{flatBatches.filter((batch) => text(batch.medicineId) === line.medicineId).map((batch) => <option key={text(batch._id)} value={text(batch._id)} disabled={number(batch.quantity) <= 0 || text(batch.expiry) < todayString()}>{text(batch.batchNo)} · exp {displayDate(batch.expiry)} · {number(batch.quantity)} units · MRP {money(number(batch.mrpPaise))}</option>)}</Select></Field>
                   </> : <Field label="Clinic service"><Select value={line.serviceId} onChange={(value) => chooseService(index, value)}><option value="">Choose service</option>{serviceRows.map((service) => <option key={text(service.id)} value={text(service.id)}>{text(service.name)} · {money(number(service.feePaise))}</option>)}</Select></Field>}
                    <Field label={pharmacyResaleMode ? "Quantity (units)" : "Quantity"}><input className="input-control" type="number" min="1" max={pharmacyResaleMode && selectedBatch ? number(selectedBatch.quantity) : undefined} step="1" value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value === "" ? "" : Number(event.target.value) })} /></Field>
                   {pharmacyResaleMode ? <>
                     <Field label="Unit price (₹)"><input className="input-control" type="number" min="0" max={selectedBatch ? number(selectedBatch.mrpPaise) / 100 : undefined} step="0.01" value={line.unitPricePaise === null ? "" : (line.unitPricePaise / 100).toFixed(2)} onChange={(event) => updateLine(index, { unitPricePaise: event.target.value === "" ? null : Math.round(Number(event.target.value) * 100) })} /></Field>
                      <div className="resale-line-amount" aria-live="polite"><span>Amount</span><strong>{money(unitPricePaise * (Number(line.quantity) || 0))}</strong></div>
                   </> : <Field label="Line discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.discountPaise / 100} onChange={(event) => updateLine(index, { discountPaise: Math.round(Number(event.target.value) * 100) })} /></Field>}
                </div>
                {(lines.length > 1 || pharmacyResaleMode) && <button className="mt-2 text-[11px] font-semibold text-destructive" type="button" onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>Remove line</button>}
              </div>;
              })}
              <Button type="button" onClick={() => setLines((current) => [...current, emptyLine(pharmacyResaleMode ? "medicine" : "service")])}><Plus size={14} />Add line</Button>
            </div>
            {pharmacyResaleMode ? <div className="resale-bill-summary">
              <Field label="Invoice discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={billDiscount} onChange={(event) => setBillDiscount(event.target.value)} /></Field>
              <div className="resale-total-card"><span>Final total</span><strong>{money(Math.max(0, calculateEstimate()))}</strong></div>
            </div> : <>
              <Field label="Invoice discount (₹)"><input className="input-control max-w-xs" type="number" min="0" step="0.01" value={billDiscount} onChange={(event) => setBillDiscount(event.target.value)} /></Field>
              <div className="rounded-lg bg-[#f3f7f4] px-4 py-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Estimated total</p><p className="mt-1 text-xl font-bold text-primary">{money(Math.max(0, calculateEstimate()))}</p><p className="mt-1 text-[10px] text-muted-foreground">Final total, GST and discount allocation are verified by the server.</p></div>
            </>}
            <div className="space-y-2">
              <div className="flex items-center justify-between"><h3 className="text-xs font-bold">Payments</h3><Button type="button" onClick={() => setPayments((current) => [...current, blankPayment()])}><Plus size={13} />Add split payment</Button></div>
              {payments.map((payment, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Field label={`Mode ${index + 1}`}><Select value={payment.mode} onChange={(value) => updatePayment(index, { mode: value as PaymentDraft["mode"] })}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
                <Field label="Amount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={payment.amount} onChange={(event) => updatePayment(index, { amount: event.target.value })} /></Field>
                {payments.length > 1 && <button type="button" className="self-end pb-3 text-[11px] font-semibold text-destructive" onClick={() => setPayments((current) => current.filter((_, paymentIndex) => paymentIndex !== index))}>Remove</button>}
              </div>)}
            </div>
             <Button type="submit" variant="primary" disabled={createPending}><ReceiptText size={15} />{pharmacyResaleMode ? "Create resale bill" : "Create service invoice"}</Button>
          </form>
        </Panel>}
      {screen === "view" && selectedBill && createPortal(
        <div className="billing-preview-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setScreen("list"); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="invoice-preview-title" className="billing-preview-dialog">
            <div className="rx-preview-toolbar">
              <div><h2 id="invoice-preview-title">Invoice preview</h2><p>{text(selectedBill.invoiceNo)} · {displayDate(selectedBill.date)}</p></div>
              <div className="rx-preview-actions">
                <Button type="button" variant="primary" data-testid={`send-bill-${text(selectedBill._id)}`} disabled={!text(record(selectedBill.patientId).phone)} title={!text(record(selectedBill.patientId).phone) ? "Add a patient phone number before sending." : "Open a WhatsApp draft with the invoice summary."} onClick={() => sendBill(selectedBill)}><Send size={15} />Send bill</Button>
                <Button type="button" onClick={() => window.print()}><Printer size={15} />Print bill</Button>
                <Button type="button" onClick={() => { setScreen("list"); setSelectedBill(null); }}>Close</Button>
              </div>
            </div>
            <div className="billing-preview-main">
              <div className="billing-preview-canvas">
                <div className="billing-preview-paper"><InvoiceReceipt bill={selectedBill} clinic={printClinic} category={pharmacyResaleMode ? "Medicines" : invoiceCategoryLabel(selectedBill, allServiceRows)} /></div>
              </div>
              <aside className="billing-preview-side-actions" aria-label="Invoice actions">
                <p>More actions</p>
                <button className="billing-preview-side-button is-edit" type="button" data-testid={`edit-bill-${text(selectedBill._id)}`} disabled={["Cancelled", "Returned", "Adjusted"].includes(text(selectedBill.status)) || number(selectedBill.returnCount) > 0} title={number(selectedBill.returnCount) > 0 ? "A bill with sales returns cannot be edited." : undefined} onClick={() => startEditingBill(selectedBill)}><Pencil size={15} />Edit bill</button>
                {canRecordPreviewPayment && <button className="billing-preview-side-button is-neutral" type="button" data-testid={`pay-invoice-${text(selectedBill._id)}`} onClick={() => addBillPayment(selectedBill)}><CreditCard size={15} />Record payment</button>}
                {selectedBill.status !== "Cancelled" && selectedBill.status !== "Returned" && returnableMedicineLines.length > 0 && <button className="billing-preview-side-button is-neutral" type="button" data-testid={`sales-return-${text(selectedBill._id)}`} onClick={() => recordReturn(selectedBill)}><RotateCcw size={15} />Sales return</button>}
              </aside>
            </div>
          </section>
        </div>,
        document.body,
      )}
      {(screen === "list" || screen === "view") && <Panel
        title={pharmacyResaleMode ? (invoiceTab === "register" ? "Pharmacy resale bills" : "Resale bill payments") : (invoiceTab === "register" ? "Invoice register" : "Payment history")}
        detail={invoiceTab === "payments" ? "Payments are grouped by the date they were recorded, not the invoice date." : pharmacyResaleMode ? "Standalone patient-linked medicine bills, separate from prescription invoices." : undefined}
        action={pharmacyResaleMode ? <Button type="button" variant="primary" data-testid="create-pharmacy-resale-bill" onClick={openCreateScreen}><Plus size={14} />New resale bill</Button> : undefined}
      >
        <div className="billing-tabs mb-5 flex flex-wrap gap-2 border-b border-border" role="tablist" aria-label="Invoice views">
          <button type="button" role="tab" aria-selected={invoiceTab === "register"} data-testid="tab-all-invoices" onClick={() => selectInvoiceTab("register")} className={`border-b-2 px-3 py-2 text-sm font-semibold ${invoiceTab === "register" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>Invoices</button>
          <button type="button" role="tab" aria-selected={invoiceTab === "payments"} data-testid="tab-payment-history" onClick={() => selectInvoiceTab("payments")} className={`border-b-2 px-3 py-2 text-sm font-semibold ${invoiceTab === "payments" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>Payment history</button>
        </div>
        {!pharmacyResaleMode && <div className="billing-category-tabs mb-4" role="tablist" aria-label="Invoice categories">
          {([
            ["all", "All"],
            ["consultation", "Consultation"],
            ["procedure", "Procedure"],
            ["pharmacy", "Pharmacy"],
          ] as const).map(([category, label]) => <button
            key={category}
            type="button"
            role="tab"
            aria-selected={registerCategory === category}
            data-testid={`invoice-category-${category}`}
            onClick={() => selectRegisterCategory(category)}
            className={`billing-category-tab${registerCategory === category ? " is-active" : ""}`}
          >{label}</button>)}
        </div>}
        <div className={`mb-4 grid gap-3 ${invoiceTab === "register" ? "md:grid-cols-2 lg:grid-cols-4" : "md:grid-cols-2 lg:grid-cols-3"}`}>
          <Field label="Search"><input className="input-control" placeholder="Invoice, patient or phone" value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
          <Field label="Status"><Select value={statusFilter} onChange={setStatusFilter}><option value="all">All statuses</option><option>Paid</option><option>Partial</option><option>Due</option>{invoiceTab === "register" && <option>Cancelled</option>}<option>Returned</option></Select></Field>
          {invoiceTab === "register" && <><Field label="From"><input className="input-control" type="date" value={billRange.from} onChange={(event) => setBillRange((current) => ({ ...current, from: event.target.value }))} /></Field><Field label="To"><input className="input-control" type="date" value={billRange.to} onChange={(event) => setBillRange((current) => ({ ...current, to: event.target.value }))} /></Field></>}
          {invoiceTab === "payments" && <Field label="Payment date"><input className="input-control" type="date" value={selectedPaymentDate} onChange={(event) => selectPaymentDate(event.target.value)} /></Field>}
        </div>
        {invoiceTab === "payments" ? renderPaymentHistory()
          : displayedBillsLoading ? <LoadingBlock />
            : displayedBillsError ? <ErrorNotice error={pharmacyResaleMode ? resaleBillsQuery.error : billsQuery.error} fallback={pharmacyResaleMode ? "Pharmacy resale bills could not be loaded." : "Bills could not be loaded."} />
              : displayedBills.length === 0 ? <EmptyState title={pharmacyResaleMode ? "No matching resale bills" : "No matching invoices"} detail={pharmacyResaleMode ? "Change the filters or create a pharmacy resale bill." : "Change the filters or create an invoice."} />
                : renderRegister(displayedBills)}
      </Panel>}
      {selectedBill && screen === "view" && <PrintPortal paperSize={text(record(settings.printPreferences).prescriptionPaper, "A4")}><InvoiceReceipt bill={selectedBill} clinic={printClinic} category={pharmacyResaleMode ? "Medicines" : invoiceCategoryLabel(selectedBill, allServiceRows)} print /></PrintPortal>}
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


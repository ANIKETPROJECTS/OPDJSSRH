import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAdjustStock,
  useAddPurchasePayment,
  useCreateMedicine,
  useCreatePurchase,
  useCreateSupplier,
  useGetStock,
  useGetStockAlerts,
  useGetStockLedger,
  getPurchaseInvoiceFile,
  useImportMedicines,
  useListMedicines,
  useListPurchases,
  useListSuppliers,
  useReturnPurchase,
  useUpdateMedicine,
  useUpdateSupplier,
  type MedicineInput,
  type PurchaseInput,
  type SupplierInput,
} from "@workspace/api-client-react";
import {
  CreditCard, Eye, FileText, FileUp, History, Minus, PackagePlus, Pencil,
  Plus, RotateCcw, Truck,
} from "lucide-react";
import { ConfirmationDialog } from "../components/confirmation-dialog";
import { Pagination, paginate } from "../components/pagination";
import { InvoiceImport, type InvoiceData } from "../components/invoice-import";
import { BackButton } from "../components/back-button";
import { replaceCurrentQueryState } from "../lib/navigation";
import {
  type ApiRow,
  Button,
  DemoTag,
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

type Tab = "inventory" | "medicines" | "suppliers" | "purchases" | "alerts" | "expired";
type PharmacyScreen = "list" | "medicine" | "supplier" | "supplier-detail" | "purchase" | "action" | "invoice-import" | "invoice-detail" | "inventory-detail" | "inventory-ledger";
type MedicineReturnTarget = { tab: Tab; screen: PharmacyScreen };
type PurchaseLineDraft = {
  medicineId: string;
  medicineName: string;
  category: string;
  hsn: string;
  packSize: string;
  batchNo: string;
  expiry: string;
  quantity: number;
  freeQuantity: number;
  purchaseRatePaise: number;
  mrpPaise: number;
  ptrPaise: number;
  ptsPaise: number;
  sellingPricePaise: number;
  discountPercent: number;
  discountPaise: number;
  discountMode: "percent" | "amount";
  gstPercent: number;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
  cgstPaise: number;
  sgstPaise: number;
};
const medicineCategories = ["tablet", "capsule", "cream", "lotion", "serum", "shampoo", "injection"];
const emptyMedicine = (): MedicineInput => ({
  name: "", genericName: "", manufacturer: "", category: "cream", unit: "tube", packSize: 1,
  hsn: "", gstPercent: 0, schedule: "none", rack: "", reorderLevel: 0, active: true,
});
const emptySupplier = (): SupplierInput => ({ name: "", contactPerson: "", phone: "", contactPersons: [""], phoneNumbers: [""], gstin: "", drugLicence: "", fssaiLicence: "", email: "", address: "" });
const emptyLine = (): PurchaseLineDraft => ({
  medicineId: "", medicineName: "", category: "", hsn: "", packSize: "", batchNo: "", expiry: "", quantity: 1, freeQuantity: 0,
  purchaseRatePaise: 0, mrpPaise: 0, ptrPaise: 0, ptsPaise: 0, sellingPricePaise: 0, discountPercent: 0, discountPaise: 0, discountMode: "amount", gstPercent: 0,
  cgstPercent: 0, sgstPercent: 0, igstPercent: 0, cgstPaise: 0, sgstPaise: 0,
});

function pageFrame(children: ReactNode) {
  return <div className="pharmacy-page-frame w-full px-6 pb-12 pt-6 md:px-10">{children}</div>;
}

function compactMedicineBatchPrefix(name: string): string {
  return name.toUpperCase().match(/[A-Z0-9]+/g)?.map((word) => word.slice(0, 2)).filter(Boolean).join("-") || "MD";
}

function displayInventoryBatchNumber(batch: ApiRow, medicine: ApiRow, batches: ApiRow[]): string {
  const batchNo = text(batch.batchNo);
  const oldPrefix = text(medicine.name).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "MED";
  if (!new RegExp(`^${oldPrefix}-[A-F0-9]{24}$`, "i").test(batchNo)) return batchNo;
  const legacyBatches = batches
    .filter((candidate) => new RegExp(`^${oldPrefix}-[A-F0-9]{24}$`, "i").test(text(candidate.batchNo)))
    .sort((a, b) => text(a.createdAt).localeCompare(text(b.createdAt)));
  const sequence = legacyBatches.findIndex((candidate) => text(candidate._id) === text(batch._id)) + 1;
  return sequence > 0 ? `${compactMedicineBatchPrefix(text(medicine.name))}-${String(sequence).padStart(2, "0")}` : batchNo;
}

function isExpiredBatch(batch: ApiRow): boolean {
  const expiry = text(batch.expiry).slice(0, 10);
  return Boolean(expiry) && expiry < todayString();
}

export function PharmacyPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>(() => {
    const value = new URLSearchParams(window.location.search).get("tab");
    return ["inventory", "medicines", "suppliers", "purchases", "alerts", "expired"].includes(value ?? "") ? value as Tab : "inventory";
  });
  const [screen, setScreen] = useState<PharmacyScreen>("list");
  const [viewPurchase, setViewPurchase] = useState<ApiRow | null>(null);
  const [action, setAction] = useState<{
    type: "add" | "remove" | "payment" | "return";
    id: string;
    purchaseId?: string;
    label: string;
    limit?: number;
    returnDetails?: { medicineName: string; batchNo: string; invoiceNo: string };
  } | null>(null);
  const [actionAmount, setActionAmount] = useState("");
  const [actionReason, setActionReason] = useState("");
  const [actionMode, setActionMode] = useState<"Cash" | "UPI" | "Card" | "Credit" | "Debit" | "Bank transfer">("UPI");
  const [actionPaymentDate, setActionPaymentDate] = useState(todayString());
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get("search") ?? "");
  const [inventoryFilter, setInventoryFilter] = useState(() => new URLSearchParams(window.location.search).get("filter") ?? "all");
  const [categoryFilter, setCategoryFilter] = useState(() => new URLSearchParams(window.location.search).get("category") ?? "");
  const [medicineStatusFilter, setMedicineStatusFilter] = useState(() => new URLSearchParams(window.location.search).get("medicineStatus") ?? "all");
  const [supplierLicenceFilter, setSupplierLicenceFilter] = useState(() => new URLSearchParams(window.location.search).get("supplierLicence") ?? "all");
  const [purchaseStatusFilter, setPurchaseStatusFilter] = useState(() => new URLSearchParams(window.location.search).get("purchaseStatus") ?? "all");
  const [alertTypeFilter, setAlertTypeFilter] = useState(() => new URLSearchParams(window.location.search).get("alertType") ?? "all");
  const [medicineDraft, setMedicineDraft] = useState<MedicineInput>(emptyMedicine());
  const [editingMedicineId, setEditingMedicineId] = useState("");
  const [medicineReturnTarget, setMedicineReturnTarget] = useState<MedicineReturnTarget | null>(null);
  const [supplierDraft, setSupplierDraft] = useState<SupplierInput>(emptySupplier());
  const [editingSupplierId, setEditingSupplierId] = useState("");
  const [selectedSupplierId, setSelectedSupplierId] = useState(() => new URLSearchParams(window.location.search).get("supplierId") ?? "");
  const [supplierReturnId, setSupplierReturnId] = useState("");
  const [returnToPurchaseLine, setReturnToPurchaseLine] = useState<number | null>(null);
  const [returnToPurchaseSupplier, setReturnToPurchaseSupplier] = useState(false);
  const [purchaseSupplierId, setPurchaseSupplierId] = useState("");
  const [extractedSupplier, setExtractedSupplier] = useState<SupplierInput | null>(null);
  const [extractionId, setExtractionId] = useState("");
  const [extractionWarnings, setExtractionWarnings] = useState<string[]>([]);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayString());
  const [purchaseDueDate, setPurchaseDueDate] = useState("");
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLineDraft[]>([emptyLine()]);
  const [purchasePaymentStatus, setPurchasePaymentStatus] = useState<"Paid" | "Unpaid">("Unpaid");
  const [purchasePaymentDate, setPurchasePaymentDate] = useState(todayString());
  const [purchaseBillDiscountPaise, setPurchaseBillDiscountPaise] = useState(0);
  const [purchaseOtherTaxPaise, setPurchaseOtherTaxPaise] = useState(0);
  const [purchaseRoundOffPaise, setPurchaseRoundOffPaise] = useState(0);
  const [purchasePaymentMode, setPurchasePaymentMode] = useState<"Cash" | "UPI" | "Card" | "Credit" | "Debit" | "Bank transfer">("UPI");
  const [selectedLedgerId, setSelectedLedgerId] = useState("");
  const [selectedInventoryMedicineId, setSelectedInventoryMedicineId] = useState(() => new URLSearchParams(window.location.search).get("medicineId") ?? "");
  const [inventoryDetailView, setInventoryDetailView] = useState<"current" | "expired">(() => new URLSearchParams(window.location.search).get("inventoryView") === "expired" ? "expired" : "current");
  const [listPage, setListPage] = useState(() => Math.max(1, Number(new URLSearchParams(window.location.search).get("page")) || 1));
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const listFilterKey = useRef(`${inventoryDetailView}|${inventoryFilter}|${categoryFilter}|${medicineStatusFilter}|${supplierLicenceFilter}|${purchaseStatusFilter}|${alertTypeFilter}|${screen}|${search}|${selectedInventoryMedicineId}|${selectedSupplierId}|${tab}`);
  const medicinesQuery = useListMedicines({ includeInactive: true });
  const stockQuery = useGetStock();
  const alertsQuery = useGetStockAlerts();
  const suppliersQuery = useListSuppliers();
  const purchasesQuery = useListPurchases();
  const ledgerQuery = useGetStockLedger(selectedLedgerId, { query: { enabled: Boolean(selectedLedgerId) } });
  const createMedicine = useCreateMedicine();
  const updateMedicine = useUpdateMedicine();
  const importMedicines = useImportMedicines();
  const createSupplier = useCreateSupplier();
  const updateSupplier = useUpdateSupplier();
  const createPurchase = useCreatePurchase();
  const addPurchasePayment = useAddPurchasePayment();
  const returnPurchase = useReturnPurchase();
  const adjustStock = useAdjustStock();
  const medicineRows = rows(medicinesQuery.data);
  const knownMedicineCategories = [...new Set([...medicineCategories, ...medicineRows.map((medicine) => text(medicine.category)).filter(Boolean)])];
  const supplierRows = rows(suppliersQuery.data);
  const stockRows = rows(stockQuery.data);
  const purchaseRows = rows(purchasesQuery.data);
  const selectedSupplier = supplierRows.find((supplier) => text(supplier._id) === selectedSupplierId) ?? {};
  const selectedSupplierPurchases = purchaseRows
    .filter((purchase) => text(record(purchase.supplierId)._id) === selectedSupplierId)
    .sort((a, b) => text(b.date).localeCompare(text(a.date)));
  const alertRows = rows(alertsQuery.data);
  const selectedInventoryEntry = stockRows.find((entry) => text(record(entry.medicine)._id) === selectedInventoryMedicineId);
  const selectedInventoryMedicine = record(selectedInventoryEntry?.medicine);
  const selectedInventoryBatches = Array.isArray(selectedInventoryEntry?.batches) ? selectedInventoryEntry.batches as ApiRow[] : [];
  const query = search.trim().toLowerCase();
  const currentInventoryBatches = selectedInventoryBatches.filter((batch) => !isExpiredBatch(batch));
  const expiredInventoryBatches = selectedInventoryBatches.filter(isExpiredBatch);
  const visibleInventoryBatches = inventoryDetailView === "expired" ? expiredInventoryBatches : currentInventoryBatches;
  const expiredBatchRows = stockRows.flatMap((entry) => {
    const medicine = record(entry.medicine);
    const batches = Array.isArray(entry.batches) ? entry.batches as ApiRow[] : [];
    return batches.filter(isExpiredBatch).map((batch) => ({ medicine, batch, batches, medicineId: text(medicine._id) }));
  }).filter(({ medicine, batch }) =>
    (!query || [medicine.name, medicine.genericName, batch.batchNo, batch.expiry].some((value) => text(value).toLowerCase().includes(query)))
    && (!categoryFilter || text(medicine.category) === categoryFilter),
  );
  const filteredStock = stockRows.filter((entry) => {
    const medicine = record(entry.medicine);
    const match = !query || [medicine.name, medicine.genericName, medicine.manufacturer, medicine.rack, ...(Array.isArray(entry.batches) ? entry.batches.map((batch) => record(batch).batchNo) : [])].some((value) => text(value).toLowerCase().includes(query));
    const categoryMatch = !categoryFilter || text(medicine.category) === categoryFilter;
    const quantity = number(entry.quantity);
    const status = inventoryFilter === "all" || (inventoryFilter === "low" && quantity > 0 && quantity <= number(medicine.reorderLevel)) || (inventoryFilter === "out" && quantity <= 0) || (inventoryFilter === "expired" && Array.isArray(entry.batches) && entry.batches.some((batch) => isExpiredBatch(record(batch)) && number(record(batch).quantity) > 0));
    return match && categoryMatch && status;
  });
  const filteredMedicines = medicineRows.filter((medicine) =>
    (!query || [medicine.name, medicine.genericName, medicine.manufacturer].some((value) => text(value).toLowerCase().includes(query)))
    && (!categoryFilter || text(medicine.category) === categoryFilter)
    && (medicineStatusFilter === "all" || (medicineStatusFilter === "active" ? medicine.active !== false : medicine.active === false)),
  );
  const filteredSuppliers = supplierRows.filter((supplier) => {
    const matchesSearch = !query || [supplier.name, supplier.contactPerson, supplier.phone, supplier.gstin, supplier.drugLicence, supplier.fssaiLicence, supplier.email, ...(Array.isArray(supplier.contactPersons) ? supplier.contactPersons : []), ...(Array.isArray(supplier.phoneNumbers) ? supplier.phoneNumbers : [])].some((value) => text(value).toLowerCase().includes(query));
    const hasLicence = Boolean(text(supplier.drugLicence) || text(supplier.fssaiLicence));
    return matchesSearch && (supplierLicenceFilter === "all" || (supplierLicenceFilter === "licensed" ? hasLicence : !hasLicence));
  });
  const filteredPurchases = purchaseRows.filter((purchase) =>
    (!query || [purchase.invoiceNo, record(purchase.supplierId).name].some((value) => text(value).toLowerCase().includes(query)))
    && (purchaseStatusFilter === "all" || text(purchase.status).toLowerCase() === purchaseStatusFilter),
  );
  const filteredAlerts = alertRows.filter((alert) => {
    const batch = record(alert.batch);
    const medicine = record(alert.medicine);
    const matchesSearch = !query || [alert.medicineName, medicine.name, batch.batchNo, alert.type].some((value) => text(value).toLowerCase().includes(query));
    const type = text(alert.type);
    const matchesType = alertTypeFilter === "all"
      || (alertTypeFilter === "stock" && ["low_stock", "out_of_stock"].includes(type))
      || (alertTypeFilter === "expiry" && (type === "expired" || type.startsWith("expiring_")));
    return matchesSearch && matchesType;
  });
  const stockPageData = paginate(filteredStock, listPage);
  const medicinePageData = paginate(filteredMedicines, listPage);
  const supplierPageData = paginate(filteredSuppliers, listPage);
  const supplierPurchasePageData = paginate(selectedSupplierPurchases, listPage);
  const purchasePageData = paginate(filteredPurchases, listPage);
  const alertPageData = paginate(filteredAlerts, listPage);
  const expiredBatchPageData = paginate(expiredBatchRows, listPage);
  const inventoryBatchPageData = paginate(visibleInventoryBatches, listPage);
  const ledgerRows = rows(ledgerQuery.data);
  const ledgerPageData = paginate(ledgerRows, listPage);
  useEffect(() => {
    const key = `${inventoryDetailView}|${inventoryFilter}|${categoryFilter}|${medicineStatusFilter}|${supplierLicenceFilter}|${purchaseStatusFilter}|${alertTypeFilter}|${screen}|${search}|${selectedInventoryMedicineId}|${selectedSupplierId}|${tab}`;
    if (listFilterKey.current === key) return;
    listFilterKey.current = key;
    setListPage(1);
  }, [alertTypeFilter, categoryFilter, inventoryDetailView, inventoryFilter, medicineStatusFilter, purchaseStatusFilter, screen, search, selectedInventoryMedicineId, selectedSupplierId, supplierLicenceFilter, tab]);
  useEffect(() => {
    replaceCurrentQueryState({
      tab,
      search,
      filter: inventoryFilter,
      category: categoryFilter,
      medicineStatus: medicineStatusFilter,
      supplierLicence: supplierLicenceFilter,
      purchaseStatus: purchaseStatusFilter,
      alertType: alertTypeFilter,
      supplierId: selectedSupplierId,
      medicineId: selectedInventoryMedicineId,
      inventoryView: inventoryDetailView,
      page: listPage,
    });
  }, [alertTypeFilter, categoryFilter, inventoryDetailView, inventoryFilter, listPage, medicineStatusFilter, purchaseStatusFilter, search, selectedInventoryMedicineId, selectedSupplierId, supplierLicenceFilter, tab]);
  const purchaseEstimate = (() => {
    const bases = purchaseLines.map((line) => {
      const gross = line.purchaseRatePaise * line.quantity;
      return Math.max(0, gross - Math.min(line.discountPaise, gross));
    });
    const baseTotal = bases.reduce((sum, value) => sum + value, 0);
    let discountLeft = Math.min(purchaseBillDiscountPaise, baseTotal);
    const allocations = bases.map((base) => baseTotal ? Math.floor(Math.min(purchaseBillDiscountPaise, baseTotal) * base / baseTotal) : 0);
    discountLeft -= allocations.reduce((sum, value) => sum + value, 0);
    for (let index = 0; index < allocations.length && discountLeft > 0; index += 1) {
      const extra = Math.min(discountLeft, (bases[index] ?? 0) - (allocations[index] ?? 0));
      allocations[index] = (allocations[index] ?? 0) + extra;
      discountLeft -= extra;
    }
    return purchaseLines.reduce((total, line, index) => {
      const taxable = Math.max(0, (bases[index] ?? 0) - (allocations[index] ?? 0));
      const gst = line.cgstPaise + line.sgstPaise;
      return total + taxable + gst;
    }, 0);
  })();
  const purchaseGrandEstimate = purchaseEstimate + purchaseOtherTaxPaise + purchaseRoundOffPaise;
  const purchaseCgstTotal = purchaseLines.reduce((sum, line) => sum + line.cgstPaise, 0);
  const purchaseSgstTotal = purchaseLines.reduce((sum, line) => sum + line.sgstPaise, 0);

  function refresh() {
    void queryClient.invalidateQueries();
  }
  function newManualPurchase() {
    setExtractionId(""); setExtractedSupplier(null); setExtractionWarnings([]);
    setPurchaseSupplierId(""); setInvoiceNo(""); setPurchaseDate(todayString()); setPurchaseDueDate("");
    setPurchaseLines([emptyLine()]); setPurchasePaymentStatus("Unpaid"); setPurchasePaymentDate(todayString()); setPurchaseBillDiscountPaise(0);
    setPurchaseOtherTaxPaise(0); setPurchaseRoundOffPaise(0); setFormError("");
    setScreen("purchase");
  }
  function addBatch(medicineId: string) {
    const medicine = medicineRows.find((item) => text(item._id) === medicineId);
    newManualPurchase();
    setPurchaseLines([{...emptyLine(), medicineId, category:text(medicine?.category), hsn:text(medicine?.hsn)}]);
    setTab("purchases");
    setScreen("purchase");
    setFormError("");
    setSuccess("");
  }
  function saveMedicine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setSuccess("");
    const mutation = editingMedicineId ? updateMedicine : createMedicine;
    mutation.mutate((editingMedicineId ? { id: editingMedicineId, data: medicineDraft } : { data: medicineDraft }) as never, {
      onSuccess: (result) => {
        setSuccess(editingMedicineId ? "Medicine details saved." : "Medicine added.");
        if (returnToPurchaseLine !== null) {
          const id = text(record(result)._id);
          updatePurchaseLine(returnToPurchaseLine, { medicineId: id, category: medicineDraft.category, hsn: medicineDraft.hsn ?? "" });
          setReturnToPurchaseLine(null);
          setTab("purchases");
          setScreen("purchase");
          setMedicineDraft(emptyMedicine());
          refresh();
          return;
        }
        setMedicineDraft(emptyMedicine());
        setEditingMedicineId("");
        const returnTarget = medicineReturnTarget;
        setMedicineReturnTarget(null);
        setTab(returnTarget?.tab ?? "medicines");
        setScreen(returnTarget?.screen ?? "list");
        refresh();
      },
      onError: (error) => setFormError(errorMessage(error, "Medicine could not be saved.")),
    });
  }
  function editMedicine(medicine: ApiRow) {
    setMedicineReturnTarget({ tab, screen });
    setEditingMedicineId(text(medicine._id));
    setMedicineDraft({
      name: text(medicine.name),
      genericName: text(medicine.genericName),
      manufacturer: text(medicine.manufacturer),
      category: text(medicine.category, "other") as MedicineInput["category"],
      unit: text(medicine.unit, "unit"),
      packSize: number(medicine.packSize, 1),
      hsn: text(medicine.hsn),
      gstPercent: number(medicine.gstPercent),
      schedule: text(medicine.schedule, "none") as MedicineInput["schedule"],
      rack: text(medicine.rack),
      reorderLevel: number(medicine.reorderLevel),
      active: medicine.active !== false,
    });
    setTab("medicines");
    setScreen("medicine");
    setFormError("");
  }
  function returnFromMedicineEditor() {
    setEditingMedicineId("");
    setMedicineDraft(emptyMedicine());
    setFormError("");
    if (returnToPurchaseLine !== null) {
      setReturnToPurchaseLine(null);
      setTab("purchases");
      setScreen("purchase");
    } else if (medicineReturnTarget) {
      setTab(medicineReturnTarget.tab);
      setScreen(medicineReturnTarget.screen);
      setMedicineReturnTarget(null);
    } else {
      setTab("medicines");
      setScreen("list");
    }
  }
  const medicineBackLabel = returnToPurchaseLine !== null
    ? "Back to purchase"
    : medicineReturnTarget?.tab === "inventory" ? "Back to inventory" : "Back to medicines";
  function importCsv(file?: File) {
    if (!file) return;
    setPendingImportFile(file);
  }

  async function confirmImportCsv() {
    const file = pendingImportFile;
    if (!file) return;
    setPendingImportFile(null);
    setFormError("");
    setSuccess("");
    try {
      const csv = await file.text();
      importMedicines.mutate({ data: { csv } }, {
        onSuccess: (result) => {
          const response = record(result);
          const count = number(response.imported);
          const errors = Array.isArray(response.errors) ? response.errors.map(record) : [];
          setSuccess(`${count} medicine rows imported${errors.length ? `; ${errors.length} row${errors.length === 1 ? "" : "s"} need review` : ""}.`);
          if (errors.length) setFormError(errors.map((entry) => `Row ${number(entry.row)}: ${text(entry.message)}`).join(" · "));
          refresh();
        },
        onError: (error) => setFormError(errorMessage(error, "CSV could not be imported.")),
      });
    } catch {
      setFormError("The selected CSV file could not be read.");
    }
  }
  function saveSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const mutation = editingSupplierId ? updateSupplier : createSupplier;
    const contactPersons = (supplierDraft.contactPersons ?? []).map((value) => value.trim()).filter(Boolean);
    const phoneNumbers = (supplierDraft.phoneNumbers ?? []).map((value) => value.trim()).filter(Boolean);
    const data = { ...supplierDraft, drugLicence: "", contactPersons, phoneNumbers, contactPerson: contactPersons[0] ?? "", phone: phoneNumbers[0] ?? "" };
    mutation.mutate((editingSupplierId ? { id: editingSupplierId, data } : { data }) as never, {
      onSuccess: (result) => {
        setSupplierDraft(emptySupplier()); setEditingSupplierId(""); setSuccess("Supplier saved.");
        if (returnToPurchaseSupplier) {
          setPurchaseSupplierId(text(record(result)._id));
          setReturnToPurchaseSupplier(false); setTab("purchases"); setScreen("purchase");
        } else if (supplierReturnId) {
          setSelectedSupplierId(supplierReturnId);
          setSupplierReturnId("");
          setScreen("supplier-detail");
        } else setScreen("list");
        refresh();
      },
      onError: (error) => setFormError(errorMessage(error, "Supplier could not be saved.")),
    });
  }
  function updateSupplierContact(field: "contactPersons" | "phoneNumbers", index: number, value: string) {
    setSupplierDraft((current) => ({
      ...current,
      [field]: (current[field] ?? []).map((entry, row) => row === index ? value : entry),
    }));
  }
  function editSupplier(supplier: ApiRow) {
    setSupplierReturnId(screen === "supplier-detail" ? text(supplier._id) : "");
    setEditingSupplierId(text(supplier._id));
    setSupplierDraft({
      name: text(supplier.name),
      contactPerson: text(supplier.contactPerson),
      phone: text(supplier.phone),
      contactPersons: Array.isArray(supplier.contactPersons) && supplier.contactPersons.length ? supplier.contactPersons.map((value) => text(value)) : [text(supplier.contactPerson)].filter(Boolean),
      phoneNumbers: Array.isArray(supplier.phoneNumbers) && supplier.phoneNumbers.length ? supplier.phoneNumbers.map((value) => text(value)) : [text(supplier.phone)].filter(Boolean),
      gstin: text(supplier.gstin),
      drugLicence: text(supplier.drugLicence),
      fssaiLicence: text(supplier.fssaiLicence),
      email: text(supplier.email),
      address: text(supplier.address),
    });
    setTab("suppliers");
    setScreen("supplier");
    setFormError("");
  }
  function updatePurchaseLine(index: number, patch: Partial<PurchaseLineDraft>) {
    setFormError("");
    setPurchaseLines((current) => current.map((line, lineIndex) => {
      if (lineIndex !== index) return line;
      const next = { ...line, ...patch };
      const gross = next.purchaseRatePaise * next.quantity;
      if (patch.discountPercent !== undefined && patch.discountPaise === undefined) next.discountPaise = Math.round(gross * next.discountPercent / 100);
      else if (patch.discountPaise !== undefined && patch.discountPercent === undefined) next.discountPercent = gross ? next.discountPaise / gross * 100 : 0;
      else if (patch.purchaseRatePaise !== undefined || patch.quantity !== undefined) {
        if (next.discountMode === "percent") next.discountPaise = Math.round(gross * next.discountPercent / 100);
        else next.discountPercent = gross ? next.discountPaise / gross * 100 : 0;
      }
      const taxable = Math.max(0, next.purchaseRatePaise * next.quantity - next.discountPaise);
      const baseChanged = patch.purchaseRatePaise !== undefined || patch.quantity !== undefined || patch.discountPaise !== undefined || patch.discountPercent !== undefined;
      if (patch.cgstPercent !== undefined) next.cgstPaise = Math.round(taxable * next.cgstPercent / 100);
      else if (patch.cgstPaise !== undefined) next.cgstPercent = taxable ? next.cgstPaise / taxable * 100 : 0;
      else if (baseChanged && line.cgstPercent > 0) next.cgstPaise = Math.round(taxable * next.cgstPercent / 100);
      if (patch.sgstPercent !== undefined) next.sgstPaise = Math.round(taxable * next.sgstPercent / 100);
      else if (patch.sgstPaise !== undefined) next.sgstPercent = taxable ? next.sgstPaise / taxable * 100 : 0;
      else if (baseChanged && line.sgstPercent > 0) next.sgstPaise = Math.round(taxable * next.sgstPercent / 100);
      return next;
    }));
  }
  function selectPurchaseMedicine(index: number, medicineId: string) {
    setFormError("");
    const medicine = medicineRows.find((item) => text(item._id) === medicineId);
    const gst = number(medicine?.gstPercent);
    const category = text(medicine?.category);
    updatePurchaseLine(index, {
      medicineId, category, hsn: text(medicine?.hsn), packSize: medicine?.packSize == null ? "" : String(medicine.packSize),
      gstPercent: gst, cgstPercent: gst / 2, sgstPercent: gst / 2, igstPercent: 0,
    });
  }
  function loadExtractedInvoice(id: string, data: InvoiceData) {
    const normalize = (value: unknown) => text(value).trim().replace(/\s+/g, " ").toLocaleLowerCase();
    const toPaise = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) : 0;
    const expiry = (value: string | null) => {
      if (!value) return "";
      if (/^\d{4}-\d{2}$/.test(value)) {
        const [year, month] = value.split("-").map(Number);
        return month && month <= 12 ? new Date(Date.UTC(year!, month, 0)).toISOString().slice(0, 10) : "";
      }
      return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
    };
    const warnings: string[] = [];
    const supplierData = data.supplier_details;
    const gst = normalize(supplierData.gstin);
    const gstMatches = gst ? supplierRows.filter((supplier) => normalize(supplier.gstin) === gst) : [];
    const supplierMatches = gstMatches.length ? gstMatches : supplierRows.filter((supplier) => normalize(supplier.name) && normalize(supplier.name) === normalize(supplierData.supplier_name));
    const supplierConflict = !gstMatches.length && gst && supplierMatches.some((supplier) => normalize(supplier.gstin) && normalize(supplier.gstin) !== gst);
    if (supplierConflict) warnings.push("The supplier name matches, but its GSTIN differs. Select the correct supplier.");
    if (supplierMatches.length > 1) warnings.push("More than one supplier matches. Select the correct supplier.");
    const supplierInput: SupplierInput = {
      ...emptySupplier(), name:supplierData.supplier_name ?? "", address:supplierData.supplier_address ?? "",
      gstin:supplierData.gstin ?? "", phone:supplierData.phone ?? "", phoneNumbers:supplierData.phone ? [supplierData.phone] : [],
      email:supplierData.email ?? "", drugLicence:"", fssaiLicence:supplierData.fssai_license_number ?? "",
    };
    setExtractedSupplier(supplierInput);
    setPurchaseSupplierId(supplierConflict ? "" : supplierMatches.length === 1 ? text(supplierMatches[0]?._id) : supplierMatches.length > 1 ? "" : "__new__");
    const lines = data.items.map((item, index) => {
      const name = item.product_name?.trim() ?? "";
      const matches = medicineRows.filter((medicine) => normalize(medicine.name) && normalize(medicine.name) === normalize(name));
      if (matches.length > 1) warnings.push(`More than one medicine matches item ${index + 1}. Select the correct medicine.`);
      const match = matches.length === 1 ? matches[0] : null;
      const gross = toPaise(item.rate) * (item.quantity ?? 0);
      const discount = item.discount_amount != null ? toPaise(item.discount_amount) : Math.round(gross * (item.discount_percentage ?? 0) / 100);
      const taxable = Math.max(0, gross - discount);
      const cgst = data.items.length === 1 && data.tax_summary.cgst_amount != null ? toPaise(data.tax_summary.cgst_amount) : Math.round(taxable * (item.cgst_percentage ?? 0) / 100);
      const sgst = data.items.length === 1 && data.tax_summary.sgst_amount != null ? toPaise(data.tax_summary.sgst_amount) : Math.round(taxable * (item.sgst_percentage ?? 0) / 100);
      if (!name || item.rate == null || item.quantity == null || !expiry(item.expiry_date)) warnings.push(`Check the medicine name, quantity, rate and expiry on item ${index + 1}.`);
      if (item.cgst_percentage == null || item.sgst_percentage == null) warnings.push(`Check the CGST and SGST amounts on item ${index + 1}.`);
      return {...emptyLine(), medicineId:match ? text(match._id) : matches.length > 1 ? "" : "__new__", medicineName:name,
        category:match ? text(match.category) : "", hsn:item.hsn_code ?? "", packSize:item.pack_size ?? "", expiry:expiry(item.expiry_date),
        quantity:item.quantity ?? 1, freeQuantity:item.free_quantity ?? 0, purchaseRatePaise:toPaise(item.rate), mrpPaise:toPaise(item.mrp),
        ptrPaise:toPaise(item.ptr), discountPaise:discount, discountPercent:item.discount_percentage ?? (gross ? discount / gross * 100 : 0),
        discountMode:item.discount_percentage != null ? "percent" as const : "amount" as const,
        cgstPercent:item.cgst_percentage ?? (taxable ? cgst / taxable * 100 : 0), sgstPercent:item.sgst_percentage ?? (taxable ? sgst / taxable * 100 : 0),
        cgstPaise:cgst, sgstPaise:sgst};
    });
    if (!lines.length) warnings.push("No medicines were detected. Add a purchase row.");
    if ((data.tax_summary.igst_amount ?? 0) !== 0) warnings.push("This invoice contains IGST, which is not included in this purchase form. Check its tax and total before saving.");
    const extractedDiscount = Math.max(0, toPaise(data.invoice_totals.discount ?? data.tax_summary.total_discount) - lines.reduce((sum, line) => sum + line.discountPaise, 0));
    const calculated = lines.reduce((sum, line) => sum + line.quantity * line.purchaseRatePaise - line.discountPaise + line.cgstPaise + line.sgstPaise, 0) - extractedDiscount + toPaise(data.tax_summary.other_tax) + toPaise(data.invoice_totals.round_off);
    if (data.invoice_totals.grand_total != null && Math.abs(calculated - toPaise(data.invoice_totals.grand_total)) > 1) warnings.push("The calculated total differs from the invoice total. Check the line items, tax, discounts and round off.");
    setExtractionId(id); setInvoiceNo(data.invoice_details.invoice_number ?? "");
    setPurchaseDate(data.invoice_details.invoice_date ?? ""); setPurchaseDueDate(data.invoice_details.due_date ?? "");
    setPurchasePaymentStatus("Unpaid"); setPurchasePaymentDate(todayString());
    setPurchaseLines(lines.length ? lines : [emptyLine()]);
    setPurchaseBillDiscountPaise(extractedDiscount);
    setPurchaseOtherTaxPaise(toPaise(data.tax_summary.other_tax)); setPurchaseRoundOffPaise(toPaise(data.invoice_totals.round_off));
    setExtractionWarnings(warnings); setFormError(""); setScreen("purchase");
  }
  function savePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setSuccess("");
    if (!purchaseSupplierId || (purchaseSupplierId === "__new__" && !extractedSupplier?.name.trim())) return setFormError("Choose a supplier or enter the supplier name.");
    if (!invoiceNo.trim()) return setFormError("Enter the supplier invoice number.");
    const missingMedicine = purchaseLines.findIndex((item) => !item.medicineId || (item.medicineId === "__new__" && !item.medicineName.trim()));
    if (missingMedicine >= 0) return setFormError(`Choose or enter a medicine name on invoice line ${missingMedicine + 1}.`);
    const missingCategory = purchaseLines.findIndex((item) => !item.category || item.category === "__custom__");
    if (missingCategory >= 0) return setFormError(`Choose a category for invoice line ${missingCategory + 1}.`);
    const missingExpiry = purchaseLines.findIndex((item) => !item.expiry);
    if (missingExpiry >= 0) return setFormError(`Enter the expiry date for invoice line ${missingExpiry + 1}.`);
    if (purchasePaymentStatus === "Paid" && !purchasePaymentDate) return setFormError("Enter the payment date.");
    if (purchaseLines.some((item) => item.discountPaise > item.purchaseRatePaise * item.quantity)) return setFormError("Discount cannot exceed the medicine amount.");
    const payments = purchasePaymentStatus === "Paid" && purchaseGrandEstimate > 0
      ? [{mode:purchasePaymentMode, amountPaise:purchaseGrandEstimate, paidAt:purchasePaymentDate}]
      : [];
    const data: PurchaseInput = {
      supplierId: purchaseSupplierId === "__new__" ? "" : purchaseSupplierId,
      newSupplier: purchaseSupplierId === "__new__" ? extractedSupplier ?? undefined : undefined,
      invoiceExtractionId: extractionId || undefined,
      invoiceNo: invoiceNo.trim(),
      date: purchaseDate,
      dueDate: purchaseDueDate || null,
      items: purchaseLines.map((item) => ({
        ...item,
        medicineId: item.medicineId === "__new__" ? "" : item.medicineId,
        purchaseRatePaise: Math.round(item.purchaseRatePaise),
        mrpPaise: Math.round(item.mrpPaise),
        ptrPaise: Math.round(item.ptrPaise),
        ptsPaise: Math.round(item.ptsPaise),
        sellingPricePaise: Math.round(item.ptrPaise || item.sellingPricePaise),
        discountPaise: Math.round(item.discountPaise),
        discountPercent: item.discountPercent,
        gstPercent: item.cgstPercent + item.sgstPercent, cgstPercent: item.cgstPercent, sgstPercent: item.sgstPercent, igstPercent: 0,
      })),
      discountPaise: purchaseBillDiscountPaise,
      otherTaxPaise: purchaseOtherTaxPaise,
      roundOffPaise: purchaseRoundOffPaise,
      payments,
    };
    createPurchase.mutate({ data }, {
      onSuccess: () => {
        setSuccess("Purchase recorded and stock updated.");
        setInvoiceNo("");
        setExtractionId(""); setExtractedSupplier(null); setExtractionWarnings([]);
        setPurchaseDueDate("");
        setPurchaseLines([emptyLine()]);
        setPurchasePaymentStatus("Unpaid"); setPurchasePaymentDate(todayString());
        setPurchaseBillDiscountPaise(0);
        setPurchaseOtherTaxPaise(0);
        setPurchaseRoundOffPaise(0);
        setScreen("list");
        refresh();
      },
      onError: (error) => setFormError(errorMessage(error, "Purchase could not be saved.")),
    });
  }
  function openInventoryMedicine(medicineId: string, view: "current" | "expired" = "current") {
    setSelectedInventoryMedicineId(medicineId);
    setInventoryDetailView(view);
    setTab("inventory");
    setSelectedLedgerId("");
    setAction(null);
    setActionAmount("");
    setActionReason("");
    setFormError("");
    setSuccess("");
    setScreen("inventory-detail");
  }
  function openInventoryLedger() {
    setSelectedLedgerId(selectedInventoryMedicineId);
    setFormError("");
    setSuccess("");
    setScreen("inventory-ledger");
  }
  function openSupplierDetails(supplier: ApiRow) {
    setSelectedSupplierId(text(supplier._id));
    setSupplierReturnId("");
    setTab("suppliers");
    setScreen("supplier-detail");
  }
  function returnToSupplierOrList() {
    if (supplierReturnId) {
      setSelectedSupplierId(supplierReturnId);
      setTab("suppliers");
      setScreen("supplier-detail");
      setSupplierReturnId("");
    } else {
      setScreen("list");
    }
  }
  function openPurchaseDetails(purchase: ApiRow) {
    setViewPurchase(purchase);
    setSupplierReturnId(tab === "suppliers" && screen === "supplier-detail" ? selectedSupplierId : "");
    setTab("purchases");
    setScreen("invoice-detail");
  }
  async function openInvoiceFile(extractionId: string) {
    const previewWindow = window.open("about:blank", "_blank");
    if (previewWindow) previewWindow.opener = null;
    try {
      const file = await getPurchaseInvoiceFile(extractionId);
      const fileUrl = URL.createObjectURL(file);
      if (previewWindow) {
        previewWindow.location.replace(fileUrl);
      } else {
        const downloadLink = document.createElement("a");
        downloadLink.href = fileUrl;
        downloadLink.download = "supplier-invoice";
        downloadLink.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 60_000);
    } catch (error) {
      previewWindow?.close();
      setFormError(errorMessage(error, "The invoice file could not be opened."));
    }
  }
  function openInventoryAdjustment(batch: ApiRow, type: "add" | "remove") {
    setAction({ type, id: text(batch._id), label: `${type === "add" ? "Add stock to" : "Remove stock from"} batch ${text(batch.batchNo)}` });
    setActionAmount("");
    setActionReason("");
    setFormError("");
    setSuccess("");
  }
  function submitInventoryAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || (action.type !== "add" && action.type !== "remove")) return;
    const quantity = Number(actionAmount);
    if (!Number.isInteger(quantity) || quantity <= 0) return setFormError("Enter a whole-number quantity greater than zero.");
    if (!actionReason.trim()) return setFormError("Enter a reason for this stock change.");
    adjustStock.mutate({
      data: { batchId: action.id, quantityChange: action.type === "add" ? quantity : -quantity, reason: actionReason.trim() },
    }, {
      onSuccess: () => {
        setAction(null);
        setActionAmount("");
        setActionReason("");
        setFormError("");
        setSuccess(`${action.type === "add" ? "Stock added to" : "Stock removed from"} the batch.`);
        refresh();
      },
      onError: (error) => setFormError(errorMessage(error, "Stock could not be updated.")),
    });
  }
  function payPurchase(purchase: ApiRow) {
    const due = number(purchase.duePaise);
    if (due <= 0) return setFormError("There is no outstanding balance on this purchase.");
    setSupplierReturnId(tab === "suppliers" && screen === "supplier-detail" ? selectedSupplierId : "");
    setAction({ type: "payment", id: text(purchase._id), label: `Payment for ${text(purchase.invoiceNo)}`, limit: due });
    setActionAmount(""); setActionReason(""); setActionMode("UPI"); setActionPaymentDate(todayString()); setFormError("");
  }
  function returnPurchaseLine(purchase: ApiRow, targetLine?: ApiRow) {
    const line = targetLine ?? (Array.isArray(purchase.items) ? record(purchase.items[0]) : {});
    const medicineId = text(line.medicineId);
    const medicineName = text(line.medicineName, text(medicineRows.find((medicine) => text(medicine._id) === medicineId)?.name, "Medicine"));
    const batchNo = text(line.batchNo);
    const invoiceNo = text(purchase.invoiceNo, "—");
    const batch = rows({ items: stockRows.flatMap((entry) => Array.isArray(entry.batches) ? entry.batches as ApiRow[] : []) })
      .find((entry) => text(entry.medicineId) === medicineId && text(entry.batchNo) === batchNo);
    if (!batch) return setFormError("The purchase batch was not found in current stock.");
    if (number(batch.quantity) <= 0) return setFormError("There is no remaining stock in this batch to return.");
    setSupplierReturnId(tab === "suppliers" && screen === "supplier-detail" ? selectedSupplierId : "");
    setAction({
      type: "return",
      id: text(batch._id),
      purchaseId: text(purchase._id),
      label: "Supplier return",
      limit: number(batch.quantity),
      returnDetails: { medicineName, batchNo, invoiceNo },
    });
    setActionAmount(""); setActionReason(""); setFormError(""); setScreen("action");
  }
  function submitAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    const amount = action.type === "payment" ? (action.limit ?? 0) / 100 : Number(actionAmount);
    setFormError("");
    if (!Number.isFinite(amount) || amount <= 0 || (action.type !== "payment" && !Number.isInteger(amount))) return setFormError("Enter a valid positive amount.");
    if (action.type !== "payment" && !actionReason.trim()) return setFormError("Enter a reason.");
    if (action.type === "payment" && !/^\d{4}-\d{2}-\d{2}$/.test(actionPaymentDate)) return setFormError("Choose a valid payment date.");
    const done = (message: string) => { setSuccess(message); returnToSupplierOrList(); setAction(null); refresh(); };
    const failed = (error: unknown) => setFormError(errorMessage(error, "The action could not be completed."));
    if (action.type === "payment") {
      addPurchasePayment.mutate({ id: action.id, data: { payments: [{ mode: actionMode, amountPaise: action.limit ?? 0, paidAt: actionPaymentDate }] } }, { onSuccess: () => done("Purchase marked paid and payment recorded."), onError: failed });
    } else if (action.type === "return") {
      returnPurchase.mutate({ id: action.purchaseId ?? "", data: { items: [{ batchId: action.id, quantity: amount }], reason: actionReason.trim() } }, { onSuccess: () => done("Purchase return recorded and stock reduced."), onError: failed });
    } else {
      adjustStock.mutate({ data: { batchId: action.id, quantityChange: action.type === "add" ? amount : -amount, reason: actionReason.trim() } }, { onSuccess: () => done("Stock adjustment saved to the movement ledger."), onError: failed });
    }
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "inventory", label: "Inventory" }, { id: "medicines", label: "Medicine master" },
    { id: "suppliers", label: "Suppliers" }, { id: "purchases", label: "Purchases" }, { id: "alerts", label: "Alerts" }, { id: "expired", label: "Expired" },
  ];

  return pageFrame(
    <div className="pharmacy-module">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3"><nav aria-label="Pharmacy sections" className="flex flex-wrap gap-2">{tabs.map((item) => <button type="button" key={item.id} data-testid={`tab-pharmacy-${item.id}`} onClick={() => { setTab(item.id); setScreen("list"); setSearch(""); setSupplierReturnId(""); setFormError(""); setSuccess(""); }} className={`tab-button ${(tab === item.id && screen === "list") || (item.id === "inventory" && (screen === "inventory-detail" || screen === "inventory-ledger")) || (item.id === "suppliers" && (screen === "supplier" || screen === "supplier-detail")) ? "tab-button-active" : ""}`}>{item.label}{item.id === "alerts" && alertRows.length > 0 ? ` (${alertRows.length})` : item.id === "expired" && expiredBatchRows.length > 0 ? ` (${expiredBatchRows.length})` : ""}</button>)}</nav></div>
      {formError && <div className="mb-4"><ErrorNotice error={formError} fallback="The request could not be completed." /></div>}
      {success && <div className="mb-4"><Notice type="success">{success}</Notice></div>}
      {tab === "purchases" && screen === "invoice-import" && <InvoiceImport onClose={() => setScreen("list")} onExtracted={loadExtractedInvoice} />}
      {tab === "purchases" && screen === "invoice-detail" && viewPurchase && <Panel className="pharmacy-detail-panel">
        <div className="space-y-5">
          <header className="pharmacy-detail-header">
            <div className="min-w-0">
              <p className="pharmacy-detail-eyebrow">PURCHASE INVOICE</p>
              <h1 data-testid="text-purchase-invoice-number">Invoice {text(viewPurchase.invoiceNo, "Details")}</h1>
              <p className="pharmacy-detail-subtitle">{text(record(viewPurchase.supplierId).name, "Supplier")} · {displayDate(viewPurchase.date)}</p>
            </div>
            <div className="pharmacy-detail-actions">
              <BackButton fallback="/pharmacy" label={supplierReturnId ? "Back to supplier" : "Back to purchases"} onClick={returnToSupplierOrList} />
            </div>
          </header>
          <section className="rounded-lg border border-border p-4">
            <h3 className="mb-3 font-semibold">Invoice dates and totals</h3>
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div><dt className="text-xs text-muted-foreground">Purchase date</dt><dd className="text-sm">{displayDate(viewPurchase.date)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Due date</dt><dd className="text-sm">{viewPurchase.dueDate ? displayDate(viewPurchase.dueDate) : "—"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Subtotal</dt><dd className="text-sm">{money(number(viewPurchase.subtotalPaise))}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Discount</dt><dd className="text-sm">{money(number(viewPurchase.discountPaise))}</dd></div>
              <div><dt className="text-xs text-muted-foreground">GST</dt><dd className="text-sm">{money(number(viewPurchase.gstPaise))}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Other tax / charges</dt><dd className="text-sm">{money(number(viewPurchase.otherTaxPaise))}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Round off</dt><dd className="text-sm">{money(number(viewPurchase.roundOffPaise))}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Grand total</dt><dd className="text-sm font-semibold">{money(number(viewPurchase.totalPaise))}</dd></div>
            </dl>
            {rows({items:viewPurchase.payments}).length > 0 && <div className="mt-4 border-t border-border pt-3"><h4 className="mb-2 text-sm font-semibold">Payments</h4><div className="grid gap-2 sm:grid-cols-3">{rows({items:viewPurchase.payments}).map((payment,index) => <div key={index} className="rounded-md bg-muted/40 p-2 text-sm">{displayDate(text(payment.paidAt).slice(0,10))} · {text(payment.mode)} · {money(number(payment.amountPaise))}</div>)}</div></div>}
          </section>
          {(() => {
            const supplier = record(viewPurchase.supplierId);
            const supplierDetails = [
              ["Supplier", text(supplier.name)],
              ["Contact person", text(supplier.contactPerson)],
              ["Phone", text(supplier.phone) || (Array.isArray(supplier.phoneNumbers) ? supplier.phoneNumbers.map((value) => text(value)).filter(Boolean).join(", ") : "")],
              ["GSTIN", text(supplier.gstin)],
              ["Email", text(supplier.email)],
              ["Address", text(supplier.address)],
            ].filter(([, value]) => Boolean(value));
            return supplierDetails.length ? <section className="rounded-lg border border-border p-4"><h3 className="mb-3 font-semibold">Supplier details</h3><dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{supplierDetails.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm">{value}</dd></div>)}</dl></section> : null;
          })()}
          <section className="rounded-lg border border-border p-4">
            <h3 className="mb-3 font-semibold">Invoice line items</h3>
            <div className="space-y-4">{rows({items:viewPurchase.items}).map((line,index) => {
              const details = [
                ["Category", text(line.category)], ["HSN", text(line.hsn)], ["Batch", text(line.batchNo)], ["Expiry", displayDate(line.expiry)],
                ["Quantity", text(line.quantity)], ["Free quantity", number(line.freeQuantity) > 0 ? text(line.freeQuantity) : ""], ["Pack", text(line.packSize)],
                ["Rate", money(number(line.purchaseRatePaise))], ["MRP", money(number(line.mrpPaise))],
                ["Price to retailer (PTR)", line.ptrPaise == null ? "" : money(number(line.ptrPaise))],
                ["Discount", number(line.discountPaise) > 0 || number(line.discountPercent) > 0 ? `${text(line.discountPercent)}% · ${money(number(line.discountPaise))}` : ""],
                ["CGST", number(line.cgstPaise) > 0 ? money(number(line.cgstPaise)) : ""],
                ["SGST", number(line.sgstPaise) > 0 ? money(number(line.sgstPaise)) : ""],
                ["Amount", money(number(line.totalPaise))],
              ].filter(([, value]) => Boolean(value));
              return <div key={index} className="border-b border-border pb-3 last:border-0">
              <h4 className="mb-2 font-semibold">{text(line.medicineName, `Line ${index+1}`)}</h4>
              <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
                {details.map(([label,value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm">{value}</dd></div>)}
              </dl>
              </div>;
            })}</div>
          </section>
        </div>
      </Panel>}
      {screen === "action" && action && action.type !== "payment" && <Panel className="pharmacy-detail-panel">
        <header className="pharmacy-detail-header">
          <div className="min-w-0">
            <p className="pharmacy-detail-eyebrow">{action.type === "return" ? "PURCHASE RETURN" : "INVENTORY ADJUSTMENT"}</p>
            <h1>{action.type === "return" ? "Return to supplier" : "Adjust stock"}</h1>
            <p className="pharmacy-detail-subtitle">
              {action.type === "return" && action.returnDetails
                ? `${action.returnDetails.medicineName} · Batch ${action.returnDetails.batchNo} · Invoice ${action.returnDetails.invoiceNo}`
                : action.label}
            </p>
          </div>
          <div className="pharmacy-detail-actions">
            <BackButton fallback="/pharmacy" label={supplierReturnId ? "Back to supplier" : "Back"} onClick={() => { returnToSupplierOrList(); setAction(null); setFormError(""); }} />
          </div>
        </header>
        <form onSubmit={submitAction} className="max-w-2xl space-y-4">
          {action.type === "return" && <p className="pharmacy-return-guidance">
            This return is linked to the purchase invoice and will reduce the batch stock. Return value is calculated proportionally from the discounted invoice total, including free units. Any supplier credit stays on the original purchase and is not automatically applied to another invoice.
          </p>}
          <Field label={action.type === "return" ? "Return quantity" : "Quantity"}>
            <input className="input-control" type="number" min="1" max={action.limit} step="1" required value={actionAmount} onChange={(event) => setActionAmount(event.target.value)} />
          </Field>
          <Field label={action.type === "return" ? "Reason for return" : "Reason"}>
            <textarea className="input-control min-h-[80px] py-3" required value={actionReason} onChange={(event) => setActionReason(event.target.value)} />
          </Field>
          <Button type="submit" variant="primary" disabled={adjustStock.isPending || returnPurchase.isPending}>
            {action.type === "return" ? "Record supplier return" : "Save stock adjustment"}
          </Button>
        </form>
      </Panel>}
      {action?.type === "payment" && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !addPurchasePayment.isPending) { setAction(null); setFormError(""); } }}>
        <section role="dialog" aria-modal="true" aria-labelledby="purchase-payment-title" className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
          <div className="mb-5"><h2 id="purchase-payment-title" className="text-xl font-semibold">Mark purchase as paid</h2><p className="mt-1 text-sm text-muted-foreground">Invoice {action.label.replace(/^Payment for /, "")} · Outstanding {money(action.limit ?? 0)}</p></div>
          <form onSubmit={submitAction} className="space-y-4">
            <Field label="Payment status"><div className="flex h-11 items-center rounded-md border border-border bg-muted/30 px-3 text-sm font-semibold text-primary">Paid</div></Field>
            <Field label="Payment date"><input className="input-control" type="date" required value={actionPaymentDate} onChange={(event) => setActionPaymentDate(event.target.value)} /></Field>
            <Field label="Payment mode"><Select value={actionMode} onChange={(value) => setActionMode(value as typeof actionMode)}><option>Cash</option><option>UPI</option><option>Credit</option><option>Debit</option><option>Bank transfer</option></Select></Field>
            <p className="rounded-lg bg-[#f3f7f4] px-4 py-3 text-sm">This records the full outstanding balance of {money(action.limit ?? 0)} as paid.</p>
            {formError && <ErrorNotice error={formError} fallback="Supplier payment could not be recorded." />}
            <div className="flex justify-end gap-2"><Button type="button" onClick={() => { setAction(null); setFormError(""); }} disabled={addPurchasePayment.isPending}>Cancel</Button><Button type="submit" variant="primary" disabled={addPurchasePayment.isPending}>{addPurchasePayment.isPending ? "Saving…" : "Confirm paid"}</Button></div>
          </form>
        </section>
      </div>}
      {screen === "list" && <div className="pharmacy-list-toolbar mb-6">
        <div className="pharmacy-list-search">
          <Field label={`Search ${tab}`}>
            <input
              aria-label={`Search ${tab}`}
              data-testid={`input-pharmacy-search-${tab}`}
              className="input-control"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={tab === "inventory" ? "Medicine, batch or rack" : tab === "purchases" ? "Invoice or supplier" : tab === "alerts" ? "Medicine, batch or alert" : `Search ${tab}`}
            />
          </Field>
        </div>
        {(tab === "inventory" || tab === "medicines" || tab === "expired") && <Field label="Category" className="pharmacy-filter-control">
          <Select aria-label="Filter by category" data-testid="filter-pharmacy-category" value={categoryFilter} onChange={setCategoryFilter}>
            <option value="">All categories</option>
            {knownMedicineCategories.map((category) => <option key={category} value={category}>{category}</option>)}
          </Select>
        </Field>}
        {tab === "inventory" && <Field label="Stock status" className="pharmacy-filter-control">
          <Select aria-label="Filter by stock status" data-testid="filter-pharmacy-stock-status" value={inventoryFilter} onChange={setInventoryFilter}>
            <option value="all">All stock</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="expired">Has expired stock</option>
          </Select>
        </Field>}
        {tab === "medicines" && <Field label="Medicine status" className="pharmacy-filter-control">
          <Select aria-label="Filter by medicine status" data-testid="filter-pharmacy-medicine-status" value={medicineStatusFilter} onChange={setMedicineStatusFilter}>
            <option value="all">All medicines</option><option value="active">Active</option><option value="inactive">Inactive</option>
          </Select>
        </Field>}
        {tab === "suppliers" && <Field label="Licence status" className="pharmacy-filter-control">
          <Select aria-label="Filter suppliers by licence" data-testid="filter-pharmacy-supplier-licence" value={supplierLicenceFilter} onChange={setSupplierLicenceFilter}>
            <option value="all">All suppliers</option><option value="licensed">Has licence</option><option value="unlicensed">No licence</option>
          </Select>
        </Field>}
        {tab === "purchases" && <>
          <Field label="Payment status" className="pharmacy-filter-control">
            <Select aria-label="Filter purchases by payment status" data-testid="filter-pharmacy-purchase-status" value={purchaseStatusFilter} onChange={setPurchaseStatusFilter}>
              <option value="all">All statuses</option><option value="paid">Paid</option><option value="partial">Partial</option><option value="unpaid">Unpaid</option>
            </Select>
          </Field>
          <div className="pharmacy-list-actions"><Button type="button" variant="primary" onClick={() => setScreen("invoice-import")}><FileUp size={15} />Upload invoice</Button><Button type="button" onClick={newManualPurchase}>Record purchase</Button></div>
        </>}
        {tab === "suppliers" && <Button type="button" variant="primary" onClick={() => { setEditingSupplierId(""); setSupplierDraft(emptySupplier()); setScreen("supplier"); }}>Add supplier</Button>}
        {tab === "alerts" && <Field label="Alert type" className="pharmacy-filter-control">
          <Select aria-label="Filter alerts by type" data-testid="filter-pharmacy-alert-type" value={alertTypeFilter} onChange={setAlertTypeFilter}>
            <option value="all">All alerts</option><option value="stock">Stock alerts</option><option value="expiry">Expiry alerts</option>
          </Select>
        </Field>}
      </div>}
      {tab === "inventory" && screen === "list" && (
        <Panel className="pharmacy-list-panel">
          {stockQuery.isLoading ? <LoadingBlock /> : stockQuery.isError ? <ErrorNotice error={stockQuery.error} fallback="Inventory could not be loaded." /> : filteredStock.length === 0 ? <EmptyState title="No matching inventory" detail="Change the filters or record a supplier purchase." /> : <>
            <div className="table-scroll"><table className="data-table"><thead><tr><th>Medicine</th><th>Category</th><th>Available</th><th>MRP</th><th>Actions</th></tr></thead><tbody>
            {stockPageData.items.map((entry) => {
              const medicine = record(entry.medicine);
              const medicineId = text(medicine._id);
              const batches = Array.isArray(entry.batches) ? entry.batches as ApiRow[] : [];
              const currentBatch = batches.find((batch) => !isExpiredBatch(record(batch)) && number(batch.quantity) > 0) ?? batches.find((batch) => !isExpiredBatch(record(batch)));
              return <tr key={medicineId}>
                <td><button type="button" data-testid={`button-open-medicine-${medicineId}`} className="text-left font-semibold underline-offset-2 hover:text-primary hover:underline" aria-label={`Open medicine details for ${text(medicine.name)}`} onClick={() => openInventoryMedicine(medicineId, inventoryFilter === "expired" ? "expired" : "current")}>{text(medicine.name)}</button>{medicine.active === false && <span className="ml-2 text-xs text-muted-foreground">Inactive</span>}</td>
                <td>{text(medicine.category) || "—"}</td>
                <td className={number(entry.quantity) <= number(medicine.reorderLevel) ? "font-semibold text-destructive" : "font-medium"}>{number(entry.quantity)} {text(medicine.unit)}</td>
                <td className="whitespace-nowrap">{currentBatch ? money(number(currentBatch.mrpPaise)) : "—"}</td>
                <td><Button type="button" className="pharmacy-icon-action" data-testid={`button-edit-inventory-medicine-${medicineId}`} aria-label={`Edit stock for ${text(medicine.name)}`} title={`Edit stock for ${text(medicine.name)}`} onClick={() => openInventoryMedicine(medicineId, inventoryFilter === "expired" ? "expired" : "current")}><Pencil size={18} aria-hidden="true" /></Button></td>
              </tr>;
            })}
          </tbody></table></div>
            <Pagination total={filteredStock.length} page={stockPageData.page} onPageChange={setListPage} id="pharmacy-inventory" label="Inventory medicines" />
          </>}
        </Panel>
      )}
      {tab === "inventory" && screen === "inventory-detail" && (
        <Panel className="pharmacy-detail-panel">
          {!selectedInventoryEntry ? <EmptyState title="Medicine not found" detail="Return to inventory and select a medicine again." /> : <>
            <header className="pharmacy-detail-header">
              <div className="min-w-0">
                <p className="pharmacy-detail-eyebrow">INVENTORY ITEM</p>
                <h1 data-testid="text-inventory-medicine-name">{text(selectedInventoryMedicine.name, "Medicine")}</h1>
                <p className="pharmacy-detail-subtitle">
                  {[text(selectedInventoryMedicine.category), text(selectedInventoryMedicine.manufacturer)].filter(Boolean).join(" · ") || "Medicine inventory"}
                  {selectedInventoryMedicine.active === false && <span className="pharmacy-detail-status">Inactive</span>}
                </p>
              </div>
              <div className="pharmacy-detail-actions">
                <Button type="button" className="pharmacy-icon-action" aria-label="Stock ledger" title="Stock ledger" onClick={openInventoryLedger}><History size={18} aria-hidden="true" /></Button>
                <Button type="button" className="pharmacy-icon-action" aria-label="Edit medicine" title="Edit medicine" onClick={() => editMedicine(selectedInventoryMedicine)}><Pencil size={18} aria-hidden="true" /></Button>
                <Button type="button" className="pharmacy-icon-action" variant="primary" aria-label="New batch" title="New batch" onClick={() => addBatch(selectedInventoryMedicineId)}><PackagePlus size={18} aria-hidden="true" /></Button>
                <BackButton fallback="/pharmacy" label="Back to inventory" onClick={() => { setScreen("list"); setAction(null); setSelectedLedgerId(""); setFormError(""); }} />
              </div>
            </header>
            <dl className="pharmacy-detail-summary">
              <div><dt>Available stock</dt><dd>{number(selectedInventoryEntry.quantity)} {text(selectedInventoryMedicine.unit)}</dd></div>
              <div><dt>Reorder level</dt><dd>{number(selectedInventoryMedicine.reorderLevel)} {text(selectedInventoryMedicine.unit)}</dd></div>
              <div><dt>Current MRP</dt><dd>{selectedInventoryBatches.some((batch) => !isExpiredBatch(batch)) ? money(number(selectedInventoryBatches.find((batch) => !isExpiredBatch(batch))?.mrpPaise)) : "—"}</dd></div>
            </dl>
            <section className="pharmacy-detail-section">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2>{inventoryDetailView === "current" ? "Batches" : "Expired batches"}</h2>
                <div className="flex gap-2" role="group" aria-label="Medicine batch view">
                  <button type="button" data-testid="button-view-current-batches" aria-pressed={inventoryDetailView === "current"} onClick={() => setInventoryDetailView("current")} className={`tab-button ${inventoryDetailView === "current" ? "tab-button-active" : ""}`}>Batches ({currentInventoryBatches.length})</button>
                  <button type="button" data-testid="button-view-expired-batches" aria-pressed={inventoryDetailView === "expired"} onClick={() => setInventoryDetailView("expired")} className={`tab-button ${inventoryDetailView === "expired" ? "tab-button-active" : ""}`}>Expired ({expiredInventoryBatches.length})</button>
                </div>
              </div>
              {visibleInventoryBatches.length === 0
                ? <p className="py-4 text-sm text-muted-foreground">{inventoryDetailView === "expired" ? "No expired batches for this medicine." : selectedInventoryBatches.length === 0 ? "No batches recorded. Use New batch to receive stock." : "No current batches. Check the Expired view."}</p>
                 : <>
                  <div className="table-scroll"><table className="data-table"><thead><tr><th>Batch</th><th>Expiry</th><th>Available</th><th>MRP</th><th>Actions</th></tr></thead><tbody>
                {inventoryBatchPageData.items.map((batch) => {
                  const expired = isExpiredBatch(batch);
                  return <tr key={text(batch._id)} data-testid={`row-inventory-batch-${text(batch._id)}`}>
                    <td className="font-medium">{displayInventoryBatchNumber(batch, selectedInventoryMedicine, selectedInventoryBatches)}</td>
                    <td className="whitespace-nowrap">{displayDate(batch.expiry)}{expired && <span className="ml-2 text-xs font-medium text-destructive">Expired</span>}</td>
                    <td className={number(batch.quantity) <= number(selectedInventoryMedicine.reorderLevel) ? "font-semibold text-destructive" : "font-medium"}>{number(batch.quantity)} {text(selectedInventoryMedicine.unit)}</td>
                    <td className="whitespace-nowrap">{money(number(batch.mrpPaise))}</td>
                    <td><div className="flex flex-wrap gap-1.5">
                      <Button type="button" className="pharmacy-icon-action" aria-label={`Add stock to batch ${text(batch.batchNo)}`} title="Add stock" onClick={() => openInventoryAdjustment(batch, "add")}><Plus size={18} aria-hidden="true" /></Button>
                      <Button type="button" className="pharmacy-icon-action" aria-label={`Remove stock from batch ${text(batch.batchNo)}`} title="Remove stock" onClick={() => openInventoryAdjustment(batch, "remove")}><Minus size={18} aria-hidden="true" /></Button>
                    </div></td>
                  </tr>;
                })}
              </tbody></table></div>
                  <Pagination total={visibleInventoryBatches.length} page={inventoryBatchPageData.page} onPageChange={setListPage} id="pharmacy-batches" label="Medicine batches" />
                </>}
            </section>
            {action && (action.type === "add" || action.type === "remove") && selectedInventoryBatches.some((batch) => text(batch._id) === action.id) && <form onSubmit={submitInventoryAdjustment} className="mt-5 max-w-2xl space-y-4 border-t border-border pt-5">
              <h3 className="font-semibold">{action.type === "add" ? "Add stock" : "Remove stock"} · {displayInventoryBatchNumber(selectedInventoryBatches.find((batch) => text(batch._id) === action.id) ?? {}, selectedInventoryMedicine, selectedInventoryBatches)}</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Quantity"><input className="input-control" type="number" min="1" step="1" required value={actionAmount} onChange={(event) => setActionAmount(event.target.value)} /></Field>
                <Field label="Reason"><input className="input-control" required maxLength={500} value={actionReason} onChange={(event) => setActionReason(event.target.value)} placeholder={action.type === "add" ? "Why is stock being added?" : "Why is stock being removed?"} /></Field>
              </div>
              <div className="flex gap-2">
                <Button type="submit" variant="primary" disabled={adjustStock.isPending}>{adjustStock.isPending ? "Saving…" : `Confirm ${action.type === "add" ? "add" : "remove"}`}</Button>
                <Button type="button" onClick={() => {setAction(null); setActionAmount(""); setActionReason(""); setFormError("");}}>Cancel</Button>
              </div>
            </form>}
          </>}
        </Panel>
      )}
      {tab === "inventory" && screen === "inventory-ledger" && (
        <Panel className="pharmacy-detail-panel">
          <header className="pharmacy-detail-header">
            <div className="min-w-0">
              <p className="pharmacy-detail-eyebrow">STOCK HISTORY</p>
              <h1>{text(selectedInventoryMedicine.name, "Medicine")}</h1>
              <p className="pharmacy-detail-subtitle">All stock movements</p>
            </div>
            <div className="pharmacy-detail-actions">
              <BackButton fallback="/pharmacy" label="Back to batches" onClick={() => setScreen("inventory-detail")} />
            </div>
          </header>
          {ledgerQuery.isLoading ? <LoadingBlock /> : ledgerQuery.isError ? <ErrorNotice error={ledgerQuery.error} fallback="Stock history could not be loaded." /> : ledgerRows.length === 0 ? <EmptyState title="No stock movements" detail="Purchases and stock changes will appear here." /> : <>
            <div className="table-scroll pharmacy-detail-table"><table className="data-table"><thead><tr><th>Date</th><th>Batch</th><th>Movement</th><th>Quantity</th><th>Invoice / bill</th><th>Supplier / patient</th><th>Reason / details</th></tr></thead><tbody>{ledgerPageData.items.map((movement) => {
            const batch = record(movement.batchId);
            const reference = record(movement.reference);
            const type = text(movement.type);
            const quantityChange = number(movement.quantityChange);
            const movementLabel = type === "purchase" ? "Purchase received"
              : type === "purchase_return" ? "Supplier return"
                : type === "sale" ? "Patient billing"
                  : type === "sale_return" ? "Billing return / cancellation"
                    : type === "expiry" ? "Batch expired"
                      : quantityChange > 0 ? "Stock added" : "Stock removed";
            const quantityText = type === "expiry"
              ? `${number(movement.expiredQuantityAtExpiry)} ${text(selectedInventoryMedicine.unit)} at expiry`
              : `${quantityChange > 0 ? "+" : ""}${quantityChange} ${text(selectedInventoryMedicine.unit)}`;
            return <tr key={text(movement._id)} data-testid={`row-stock-movement-${text(movement._id)}`}>
              <td className="whitespace-nowrap">{displayDate(text(movement.createdAt).slice(0, 10))}</td>
              <td>{displayInventoryBatchNumber(batch, selectedInventoryMedicine, selectedInventoryBatches)}</td>
              <td className="font-medium">{movementLabel}</td>
              <td className={type === "expiry" || quantityChange < 0 ? "text-destructive" : "text-primary"}>{quantityText}</td>
              <td>{text(reference.invoiceNo) || (type === "expiry" ? "Expiry event" : "—")}</td>
              <td>{text(reference.partyName) || "—"}</td>
              <td>{text(movement.reason) || (type === "expiry" ? "Expired status; stock remains until removed." : "—")}</td>
            </tr>;
          })}</tbody></table></div>
            <Pagination total={ledgerRows.length} page={ledgerPageData.page} onPageChange={setListPage} id="pharmacy-ledger" label="Stock movements" />
          </>}
        </Panel>
      )}
      {tab === "medicines" && (
        <div>
          {screen === "medicine" && <Panel action={<BackButton fallback="/pharmacy" label={medicineBackLabel} onClick={returnFromMedicineEditor} />}>
            <form onSubmit={saveMedicine} className="space-y-3">
              <Field label="Medicine name"><input className="input-control" required value={medicineDraft.name} onChange={(event) => setMedicineDraft((current) => ({ ...current, name: event.target.value }))} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Category"><Select value={knownMedicineCategories.includes(medicineDraft.category) ? medicineDraft.category : "__custom__"} onChange={(value) => setMedicineDraft((current) => ({ ...current, category: value === "__custom__" ? "" : value }))}>{knownMedicineCategories.map((value) => <option key={value}>{value}</option>)}<option value="__custom__">Add new type…</option></Select></Field>
                {!knownMedicineCategories.includes(medicineDraft.category) && <Field label="New medicine type"><input className="input-control" required maxLength={80} placeholder="Enter category" value={medicineDraft.category} onChange={(event) => setMedicineDraft((current) => ({ ...current, category: event.target.value }))} /></Field>}
              </div>
              <div className="flex gap-2"><Button type="submit" variant="primary" disabled={createMedicine.isPending || updateMedicine.isPending}><PackagePlus size={15} />{editingMedicineId ? "Save medicine" : "Add medicine"}</Button>{editingMedicineId && <Button type="button" onClick={returnFromMedicineEditor}>Cancel</Button>}</div>
            </form>
            <div className="mt-5 border-t border-border pt-4"><label className="button-secondary cursor-pointer"><FileUp size={15} />Import medicine CSV<input className="sr-only" type="file" accept=".csv,text/csv" onChange={(event) => { void importCsv(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label><p className="mt-2 text-[10px] leading-4 text-muted-foreground">Required headers: name, category, unit, pack size. Optional columns: generic name, manufacturer, GST, HSN, schedule, rack, reorder level.</p></div>
          </Panel>}
          {screen === "list" && <Panel className="pharmacy-list-panel">
            {medicinesQuery.isLoading ? <LoadingBlock /> : medicinesQuery.isError ? <ErrorNotice error={medicinesQuery.error} fallback="Medicines could not be loaded." /> : filteredMedicines.length === 0 ? <EmptyState title="No matching medicines" detail="New medicines are added when recording a purchase." /> : <>
              <div className="table-scroll"><table className="data-table"><thead><tr><th>Medicine name</th><th>Category</th><th>Actions</th></tr></thead><tbody>{medicinePageData.items.map((medicine) => <tr key={text(medicine._id)}><td><strong>{text(medicine.name)}</strong> <DemoTag value={medicine.isDemo} /></td><td>{text(medicine.category)}</td><td><Button type="button" className="pharmacy-icon-action" aria-label={`Edit ${text(medicine.name)}`} title="Edit medicine" onClick={() => editMedicine(medicine)}><Pencil size={18} aria-hidden="true" /></Button></td></tr>)}</tbody></table></div>
              <Pagination total={filteredMedicines.length} page={medicinePageData.page} onPageChange={setListPage} id="pharmacy-medicines" label="Medicine catalog" />
            </>}
          </Panel>}
        </div>
      )}
      {tab === "suppliers" && (
        <div>
          {screen === "supplier" && <Panel action={<BackButton fallback="/pharmacy" label={returnToPurchaseSupplier ? "Back to purchase" : supplierReturnId ? "Back to supplier details" : "Back to suppliers"} onClick={() => { if (returnToPurchaseSupplier) { setReturnToPurchaseSupplier(false); setTab("purchases"); setScreen("purchase"); } else returnToSupplierOrList(); }} />}>
            <form onSubmit={saveSupplier} className="space-y-3">
              <Field label="Supplier name"><input className="input-control" required value={supplierDraft.name} onChange={(event) => setSupplierDraft((current) => ({ ...current, name: event.target.value }))} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Contact persons</label>
                  {(supplierDraft.contactPersons ?? [""]).map((person, index) => <div className="flex gap-2" key={`contact-${index}`}>
                    <input className="input-control" aria-label={`Contact person ${index + 1}`} value={person} onChange={(event) => updateSupplierContact("contactPersons", index, event.target.value)} />
                    {(supplierDraft.contactPersons?.length ?? 0) > 1 && <Button type="button" aria-label={`Remove contact person ${index + 1}`} onClick={() => setSupplierDraft((current) => ({ ...current, contactPersons: current.contactPersons?.filter((_, row) => row !== index) ?? [] }))}>Remove</Button>}
                  </div>)}
                  <Button type="button" onClick={() => setSupplierDraft((current) => ({ ...current, contactPersons: [...(current.contactPersons ?? []), ""] }))}><Plus size={14} />Add contact person</Button>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Contact numbers</label>
                  {(supplierDraft.phoneNumbers ?? [""]).map((phone, index) => <div className="flex gap-2" key={`phone-${index}`}>
                    <input className="input-control" type="tel" aria-label={`Contact number ${index + 1}`} value={phone} onChange={(event) => updateSupplierContact("phoneNumbers", index, event.target.value)} />
                    {(supplierDraft.phoneNumbers?.length ?? 0) > 1 && <Button type="button" aria-label={`Remove contact number ${index + 1}`} onClick={() => setSupplierDraft((current) => ({ ...current, phoneNumbers: current.phoneNumbers?.filter((_, row) => row !== index) ?? [] }))}>Remove</Button>}
                  </div>)}
                  <Button type="button" onClick={() => setSupplierDraft((current) => ({ ...current, phoneNumbers: [...(current.phoneNumbers ?? []), ""] }))}><Plus size={14} />Add contact number</Button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="GSTIN"><input className="input-control" value={supplierDraft.gstin} onChange={(event) => setSupplierDraft((current) => ({ ...current, gstin: event.target.value.toUpperCase() }))} /></Field>
                <Field label="FSSAI licence"><input className="input-control" value={supplierDraft.fssaiLicence ?? ""} onChange={(event) => setSupplierDraft((current) => ({ ...current, fssaiLicence: event.target.value }))} /></Field>
                <Field label="Email"><input className="input-control" type="email" value={supplierDraft.email ?? ""} onChange={(event) => setSupplierDraft((current) => ({ ...current, email: event.target.value }))} /></Field>
              </div>
              <Field label="Address"><textarea className="input-control min-h-[72px] resize-y py-3" value={supplierDraft.address} onChange={(event) => setSupplierDraft((current) => ({ ...current, address: event.target.value }))} /></Field>
              <div className="flex gap-2"><Button type="submit" variant="primary" disabled={createSupplier.isPending || updateSupplier.isPending}><Truck size={15} />{editingSupplierId ? "Save supplier" : "Add supplier"}</Button>{editingSupplierId && <Button type="button" onClick={() => { setEditingSupplierId(""); setSupplierDraft(emptySupplier()); returnToSupplierOrList(); }}>Cancel</Button>}</div>
            </form>
          </Panel>}
          {screen === "list" && <Panel className="pharmacy-list-panel">
            {suppliersQuery.isLoading ? <LoadingBlock /> : suppliersQuery.isError ? <ErrorNotice error={suppliersQuery.error} fallback="Suppliers could not be loaded." /> : filteredSuppliers.length === 0 ? <EmptyState title="No matching suppliers" detail="Change the search or add a supplier." /> : <>
              <div className="table-scroll"><table className="data-table"><thead><tr><th>Supplier</th><th>Contact</th><th>Phone</th><th>Actions</th></tr></thead><tbody>{supplierPageData.items.map((supplier) => {
              const contacts = Array.isArray(supplier.contactPersons) && supplier.contactPersons.length ? supplier.contactPersons.map((value) => text(value)).filter(Boolean) : [text(supplier.contactPerson)].filter(Boolean);
              const phones = Array.isArray(supplier.phoneNumbers) && supplier.phoneNumbers.length ? supplier.phoneNumbers.map((value) => text(value)).filter(Boolean) : [text(supplier.phone)].filter(Boolean);
              return <tr key={text(supplier._id)} data-testid={`row-supplier-${text(supplier._id)}`}><td><button type="button" data-testid={`button-open-supplier-${text(supplier._id)}`} aria-label={`Open details for ${text(supplier.name)}`} className="font-semibold underline-offset-2 hover:text-primary hover:underline" onClick={() => openSupplierDetails(supplier)}>{text(supplier.name)}</button> <DemoTag value={supplier.isDemo} /></td><td>{contacts[0] || "—"}</td><td>{phones[0] || "—"}</td><td><Button type="button" className="pharmacy-icon-action" aria-label={`Edit ${text(supplier.name)}`} title="Edit supplier" onClick={() => editSupplier(supplier)}><Pencil size={18} aria-hidden="true" /></Button></td></tr>;
            })}</tbody></table></div>
              <Pagination total={filteredSuppliers.length} page={supplierPageData.page} onPageChange={setListPage} id="pharmacy-suppliers" label="Suppliers" />
            </>}
          </Panel>}
          {screen === "supplier-detail" && <Panel className="pharmacy-detail-panel">
            {suppliersQuery.isLoading ? <LoadingBlock /> : !selectedSupplier._id ? <EmptyState title="Supplier not found" detail="Return to the supplier directory and select a supplier again." /> : <>
              <header className="pharmacy-detail-header">
                <div className="min-w-0">
                  <p className="pharmacy-detail-eyebrow">SUPPLIER</p>
                  <h1 data-testid={`text-supplier-name-${text(selectedSupplier._id)}`}>{text(selectedSupplier.name, "Supplier")}</h1>
                  {Boolean(selectedSupplier.isDemo) && <div className="mt-2"><DemoTag value={selectedSupplier.isDemo} /></div>}
                </div>
                <div className="pharmacy-detail-actions">
                  <Button type="button" className="pharmacy-icon-action" aria-label="Edit supplier" title="Edit supplier" onClick={() => editSupplier(selectedSupplier)}><Pencil size={18} aria-hidden="true" /></Button>
                  <BackButton fallback="/pharmacy" label="Back to suppliers" onClick={() => { setScreen("list"); setSupplierReturnId(""); }} />
                </div>
              </header>
              <dl className="pharmacy-detail-fields">
                <div><dt>Contact persons</dt><dd>{(Array.isArray(selectedSupplier.contactPersons) ? selectedSupplier.contactPersons : [selectedSupplier.contactPerson]).map((value) => text(value)).filter(Boolean).join(", ") || "—"}</dd></div>
                <div><dt>Phone numbers</dt><dd>{(Array.isArray(selectedSupplier.phoneNumbers) ? selectedSupplier.phoneNumbers : [selectedSupplier.phone]).map((value) => text(value)).filter(Boolean).join(", ") || "—"}</dd></div>
                <div><dt>Email</dt><dd>{text(selectedSupplier.email) || "—"}</dd></div>
                <div><dt>GSTIN</dt><dd>{text(selectedSupplier.gstin) || "—"}</dd></div>
                <div><dt>FSSAI licence</dt><dd>{text(selectedSupplier.fssaiLicence) || "—"}</dd></div>
                <div><dt>Address</dt><dd>{text(selectedSupplier.address) || "—"}</dd></div>
              </dl>
              <section className="mt-5">
                <div className="pharmacy-detail-section-heading">
                  <h2>Purchases</h2>
                  <span>{selectedSupplierPurchases.length}</span>
                </div>
                {purchasesQuery.isLoading ? <LoadingBlock /> : purchasesQuery.isError ? <ErrorNotice error={purchasesQuery.error} fallback="Supplier purchases could not be loaded." /> : selectedSupplierPurchases.length === 0 ? <EmptyState title="No purchases for this supplier" detail="Supplier invoices will appear here when recorded." /> : <>
                  <div className="table-scroll"><table className="data-table min-w-[760px]"><thead><tr><th>Invoice date</th><th>Invoice number</th><th>Items</th><th>Status</th><th>Total</th><th>Actions</th></tr></thead><tbody>{supplierPurchasePageData.items.map((purchase) => {
                  const lines = Array.isArray(purchase.items) ? purchase.items as ApiRow[] : [];
                  const due = number(purchase.duePaise);
                  return <tr key={text(purchase._id)} data-testid={`row-supplier-purchase-${text(purchase._id)}`}>
                    <td className="whitespace-nowrap">{displayDate(purchase.date)}</td>
                    <td className="font-medium">{text(purchase.invoiceNo)}</td>
                    <td>{lines.length}</td>
                    <td><StatusPill value={text(purchase.status)} /></td>
                    <td className="whitespace-nowrap">{money(number(purchase.totalPaise))}</td>
                    <td><div className="flex flex-wrap gap-1.5">
                      <Button type="button" className="pharmacy-icon-action" aria-label={`View invoice ${text(purchase.invoiceNo)}`} title="View invoice" onClick={() => openPurchaseDetails(purchase)}><Eye size={18} aria-hidden="true" /></Button>
                      {Boolean(purchase.invoiceExtractionId) && <Button type="button" className="pharmacy-icon-action" aria-label={`Open uploaded invoice ${text(purchase.invoiceNo)}`} title="Open uploaded invoice" onClick={() => void openInvoiceFile(text(purchase.invoiceExtractionId))}><FileText size={18} aria-hidden="true" /></Button>}
                      {due > 0 && <Button type="button" className="pharmacy-icon-action" aria-label={`Record payment for ${text(purchase.invoiceNo)}`} title="Record payment" onClick={() => payPurchase(purchase)}><CreditCard size={18} aria-hidden="true" /></Button>}
                      {lines.filter((line) => Boolean(line.batchNo)).map((line, index) => <Button key={`${text(line.batchNo)}-${index}`} type="button" className="pharmacy-icon-action" aria-label={`Return ${text(line.medicineName, `item ${index + 1}`)} to supplier`} title="Return to supplier" onClick={() => returnPurchaseLine(purchase, line)}><RotateCcw size={18} aria-hidden="true" /></Button>)}
                    </div></td>
                  </tr>;
                })}</tbody></table></div>
                  <Pagination total={selectedSupplierPurchases.length} page={supplierPurchasePageData.page} onPageChange={setListPage} id="pharmacy-supplier-purchases" label="Supplier purchases" />
                </>}
              </section>
            </>}
          </Panel>}
        </div>
      )}
      {tab === "purchases" && (
        <div className="space-y-5">
          {screen === "purchase" && <Panel action={<BackButton fallback="/pharmacy" label="Back to purchases" onClick={() => setScreen("list")} />}>
            <form onSubmit={savePurchase} className="space-y-4">
              {extractionId && <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm"><strong>Invoice details are ready to review.</strong> Matching suppliers and medicines were selected automatically. New entries are created when you save the purchase. Check all amounts against the invoice. <button type="button" className="font-semibold text-primary underline" onClick={() => void openInvoiceFile(extractionId)}>View uploaded invoice</button>{extractionWarnings.length > 0 && <ul className="mt-2 list-disc pl-5">{extractionWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}</div>}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Supplier"><Select value={purchaseSupplierId} onChange={(value) => {setPurchaseSupplierId(value); setFormError("");}}><option value="">Choose supplier</option>{extractedSupplier && purchaseSupplierId === "__new__" && <option value="__new__">{extractedSupplier.name || "Enter supplier name"} (new)</option>}{supplierRows.map((supplier) => <option key={text(supplier._id)} value={text(supplier._id)}>{text(supplier.name)}</option>)}</Select></Field>
                <Field label="Supplier invoice number"><input className="input-control" value={invoiceNo} onChange={(event) => {setInvoiceNo(event.target.value); setFormError("");}} /></Field>
                <Field label="Purchase date"><input className="input-control" type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></Field>
                <Field label="Due date"><input className="input-control" type="date" value={purchaseDueDate} onChange={(event) => setPurchaseDueDate(event.target.value)} /></Field>
              </div>
              {purchaseSupplierId === "__new__" && extractedSupplier && <Field label="New supplier name"><input className="input-control" value={extractedSupplier.name} onChange={(event) => setExtractedSupplier({...extractedSupplier, name:event.target.value})} /></Field>}
              <Button type="button" onClick={() => { setSupplierDraft(emptySupplier()); setEditingSupplierId(""); setReturnToPurchaseSupplier(true); setTab("suppliers"); setScreen("supplier"); }}><Plus size={14} />Add supplier details</Button>
              {purchaseLines.map((line, index) => {
                const gross = line.purchaseRatePaise * line.quantity;
                const discount = Math.min(line.discountPaise, gross);
                const taxable = Math.max(0, gross - discount);
                const lineTax = line.cgstPaise + line.sgstPaise;
                return <div key={index} className="rounded-xl border border-border bg-[#fbfaf7] p-4">
                  <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">Invoice line {index + 1}</h3>{purchaseLines.length > 1 && <Button type="button" onClick={() => setPurchaseLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>Remove line</Button>}</div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
                    <Field label="Medicine name"><Select value={line.medicineId} onChange={(value) => selectPurchaseMedicine(index, value)}><option value="">Choose medicine</option>{line.medicineId === "__new__" && <option value="__new__">{line.medicineName || "Enter medicine name"} (new)</option>}{medicineRows.filter((medicine) => medicine.active !== false).map((medicine) => <option key={text(medicine._id)} value={text(medicine._id)}>{text(medicine.name)}</option>)}</Select><Button type="button" onClick={() => { setMedicineDraft(emptyMedicine()); setEditingMedicineId(""); setReturnToPurchaseLine(index); setTab("medicines"); setScreen("medicine"); }}><Plus size={14} />Add medicine</Button></Field>
                    {line.medicineId === "__new__" && <Field label="New medicine name"><input className="input-control" value={line.medicineName} onChange={(event) => updatePurchaseLine(index, {medicineName:event.target.value})} /></Field>}
                    <Field label="Category"><Select value={line.category === "__custom__" || (line.category !== "" && !knownMedicineCategories.includes(line.category)) ? "__custom__" : line.category} onChange={(value) => updatePurchaseLine(index, {category:value === "__custom__" ? "__custom__" : value})}><option value="">Choose category</option>{knownMedicineCategories.map((category) => <option key={category} value={category}>{category}</option>)}<option value="__custom__">Add new type…</option></Select></Field>
                    {(line.category === "__custom__" || (line.category !== "" && !knownMedicineCategories.includes(line.category))) && <Field label="New medicine type"><input className="input-control" maxLength={80} placeholder="Enter category" value={line.category === "__custom__" ? "" : line.category} onChange={(event) => updatePurchaseLine(index, {category:event.target.value})} /></Field>}
                    <Field label="HSN"><input className="input-control" value={line.hsn} onChange={(event) => updatePurchaseLine(index, {hsn:event.target.value})} /></Field>
                    <Field label="Quantity"><input className="input-control" type="number" min="1" step="1" value={line.quantity} onChange={(event) => updatePurchaseLine(index, {quantity:Number(event.target.value)})} /></Field>
                    <Field label="Free quantity"><input className="input-control" type="number" min="0" step="1" value={line.freeQuantity} onChange={(event) => updatePurchaseLine(index, {freeQuantity:Number(event.target.value)})} /></Field>
                    <Field label="Pack"><input className="input-control" placeholder="e.g. 40ML" value={line.packSize} onChange={(event) => updatePurchaseLine(index, {packSize:event.target.value})} /></Field>
                    <Field label="Batch"><input className="input-control" value="Generated when purchase is saved" readOnly /></Field>
                    <Field label="Expiry"><input className="input-control" type="month" value={line.expiry.slice(0, 7)} onChange={(event) => { const [year, month] = event.target.value.split("-").map(Number); const expiry = year && month ? new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) : ""; updatePurchaseLine(index, {expiry}); }} /></Field>
                    <Field label="Discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.discountPaise / 100} onChange={(event) => updatePurchaseLine(index, {discountPaise:Math.round(Number(event.target.value) * 100), discountMode:"amount"})} /></Field>
                    <Field label="Discount (%)"><input className="input-control" type="number" min="0" max="100" step="0.01" value={line.discountPercent} onChange={(event) => updatePurchaseLine(index, {discountPercent:Number(event.target.value),discountMode:"percent"})} /></Field>
                    <Field label="SGST (%)"><input className="input-control" type="number" min="0" max="100" step="0.01" value={line.sgstPercent} onChange={(event) => updatePurchaseLine(index, {sgstPercent:Number(event.target.value)})} /></Field>
                    <Field label="SGST (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.sgstPaise / 100} onChange={(event) => updatePurchaseLine(index, {sgstPaise:Math.round(Number(event.target.value) * 100)})} /></Field>
                    <Field label="CGST (%)"><input className="input-control" type="number" min="0" max="100" step="0.01" value={line.cgstPercent} onChange={(event) => updatePurchaseLine(index, {cgstPercent:Number(event.target.value)})} /></Field>
                    <Field label="CGST (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.cgstPaise / 100} onChange={(event) => updatePurchaseLine(index, {cgstPaise:Math.round(Number(event.target.value) * 100)})} /></Field>
                    <Field label="Maximum retail price (MRP) ₹"><input className="input-control" type="number" min="0" step="0.01" value={line.mrpPaise / 100} onChange={(event) => updatePurchaseLine(index, {mrpPaise:Math.round(Number(event.target.value) * 100)})} /></Field>
                    <Field label="Price to retailer (PTR) ₹"><input className="input-control" type="number" min="0" step="0.01" value={line.ptrPaise / 100} onChange={(event) => updatePurchaseLine(index, {ptrPaise:Math.round(Number(event.target.value) * 100),sellingPricePaise:Math.round(Number(event.target.value) * 100)})} /></Field>
                    <Field label="Rate (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.purchaseRatePaise / 100} onChange={(event) => updatePurchaseLine(index, {purchaseRatePaise:Math.round(Number(event.target.value) * 100)})} /></Field>
                    <div className="flex flex-col justify-end"><span className="text-xs text-muted-foreground">Grand total</span><strong className="rounded-md bg-white px-3 py-2 text-sm">{money(taxable + lineTax)}</strong></div>
                  </div>
                </div>;
              })}
              <Button type="button" onClick={() => setPurchaseLines((current) => [...current, emptyLine()])}><Plus size={14} />Add purchase row</Button>
              <div className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-3">
                <Field label="Payment status"><Select value={purchasePaymentStatus} onChange={(value) => setPurchasePaymentStatus(value as "Paid" | "Unpaid")}><option value="Unpaid">Unpaid</option><option value="Paid">Paid</option></Select></Field>
                {purchasePaymentStatus === "Paid" && <>
                  <Field label="Payment date"><input className="input-control" type="date" value={purchasePaymentDate} onChange={(event) => setPurchasePaymentDate(event.target.value)} /></Field>
                  <Field label="Payment mode"><Select value={purchasePaymentMode} onChange={(value) => setPurchasePaymentMode(value as typeof purchasePaymentMode)}><option>Cash</option><option>UPI</option><option>Credit</option><option>Debit</option><option>Bank transfer</option></Select></Field>
                </>}
              </div>
              <div className="grid gap-3 border-t pt-3 sm:grid-cols-3">
                <Field label="Invoice discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={purchaseBillDiscountPaise / 100} onChange={(event) => setPurchaseBillDiscountPaise(Math.round(Number(event.target.value) * 100))} /></Field>
                <Field label="Total CGST (₹)"><input className="input-control" value={(purchaseCgstTotal / 100).toFixed(2)} readOnly /></Field>
                <Field label="Total SGST (₹)"><input className="input-control" value={(purchaseSgstTotal / 100).toFixed(2)} readOnly /></Field>
                <Field label="Round off (₹)"><input className="input-control" type="number" step="0.01" value={purchaseRoundOffPaise / 100} onChange={(event) => setPurchaseRoundOffPaise(Math.round(Number(event.target.value) * 100))} /></Field>
              </div>
              {purchaseOtherTaxPaise > 0 && <p className="text-xs text-muted-foreground">Other tax from uploaded invoice: {money(purchaseOtherTaxPaise)} (included in grand total).</p>}
              <p className="border-t pt-3 text-base font-semibold">Grand total: {money(purchaseGrandEstimate)}</p>
              {formError && <div id="purchase-form-error" role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{formError}</div>}
              <Button type="submit" variant="primary" disabled={createPurchase.isPending}><PackagePlus size={15} />Save purchase and update stock</Button>
            </form>
          </Panel>}
          {screen === "list" && <Panel className="pharmacy-list-panel">
            {purchasesQuery.isLoading ? <LoadingBlock /> : purchasesQuery.isError ? <ErrorNotice error={purchasesQuery.error} fallback="Purchases could not be loaded." /> : filteredPurchases.length === 0 ? <EmptyState title="No matching purchases" detail="Change the search or record a supplier invoice." /> : <>
              <div className="table-scroll"><table className="data-table min-w-[850px]"><thead><tr>
              <th>Invoice date</th><th>Invoice number</th><th>Supplier name</th><th>Status</th><th>Balance</th><th>Actions</th>
            </tr></thead><tbody>{purchasePageData.items.map((purchase) => {
              const supplier = record(purchase.supplierId);
              const due = number(purchase.duePaise);
              const lines = Array.isArray(purchase.items) ? purchase.items as ApiRow[] : [];
              return <tr key={text(purchase._id)}>
                <td className="whitespace-nowrap">{displayDate(purchase.date)}</td>
                <td className="font-medium">{text(purchase.invoiceNo)}</td>
                <td><strong>{text(supplier.name, "Supplier")}</strong></td>
                <td><StatusPill value={text(purchase.status)} /></td>
                <td><strong>{money(due)}</strong>{number(purchase.creditPaise) > 0 && <div className="mt-1 text-xs text-muted-foreground">Credit {money(number(purchase.creditPaise))}</div>}</td>
                <td><div className="flex flex-wrap items-center gap-1.5">
                  <Button type="button" className="pharmacy-icon-action" aria-label={`View invoice ${text(purchase.invoiceNo)}`} title="View invoice" onClick={() => {setViewPurchase(purchase); setScreen("invoice-detail");}}><Eye size={18} aria-hidden="true" /></Button>
                  {Boolean(purchase.invoiceExtractionId) && <Button type="button" className="pharmacy-icon-action" aria-label={`Open uploaded invoice ${text(purchase.invoiceNo)}`} title="Open uploaded invoice" onClick={() => void openInvoiceFile(text(purchase.invoiceExtractionId))}><FileText size={18} aria-hidden="true" /></Button>}
                  {due > 0 && <Button type="button" className="pharmacy-icon-action" aria-label={`Pay ${text(purchase.invoiceNo)}`} title="Record payment" onClick={() => payPurchase(purchase)}><CreditCard size={18} aria-hidden="true" /></Button>}
                  {lines.filter((line) => Boolean(line.batchNo)).map((line, index) => {
                    const medicine = medicineRows.find((item) => text(item._id) === text(line.medicineId));
                    const name = text(line.medicineName, text(medicine?.name, `item ${index + 1}`));
                    return <Button key={`${text(line.batchNo)}-${index}`} type="button" className="pharmacy-icon-action" title="Return to supplier" aria-label={`Return ${name} to supplier`} onClick={() => returnPurchaseLine(purchase, line)}><RotateCcw size={18} aria-hidden="true" /></Button>;
                  })}
                </div></td>
              </tr>;
            })}</tbody></table></div>
              <Pagination total={filteredPurchases.length} page={purchasePageData.page} onPageChange={setListPage} id="pharmacy-purchases" label="Purchase register" />
            </>}
          </Panel>}
        </div>
      )}
      {tab === "alerts" && screen === "list" && (
        <Panel className="pharmacy-list-panel">
          {alertsQuery.isLoading ? <LoadingBlock /> : alertsQuery.isError ? <ErrorNotice error={alertsQuery.error} fallback="Stock alerts could not be loaded." /> : filteredAlerts.length === 0 ? <EmptyState title="No matching alerts" detail="Change the search or alert type filter." /> : <>
            <div className="table-scroll"><table className="data-table"><thead><tr><th>Alert</th><th>Medicine</th><th>Batch</th><th>Expiry / quantity</th><th></th></tr></thead><tbody>{alertPageData.items.map((alert, index) => {
            const batch = record(alert.batch);
            const medicine = record(alert.medicine);
            const alertType = text(alert.type);
            const label = alertType.replaceAll("_", " ");
            const medicineId = text(medicine._id, text(record(batch.medicineId)._id));
            return <tr key={`${alertType}-${text(batch._id, text(medicine._id))}-${index}`}><td><StatusPill value={label} /></td><td>{text(alert.medicineName, text(medicine.name))} <DemoTag value={medicine.isDemo || batch.isDemo} /></td><td>{text(batch.batchNo) || "—"}</td><td>{Boolean(batch.expiry) ? displayDate(batch.expiry) : `${number(alert.quantity)} units`}</td><td>{Boolean(medicineId) && <Button type="button" className="pharmacy-icon-action" aria-label={`Manage batches for ${text(medicine.name)}`} title="Manage batches" onClick={() => openInventoryMedicine(medicineId)}><PackagePlus size={18} aria-hidden="true" /></Button>}</td></tr>;
          })}</tbody></table></div>
            <Pagination total={filteredAlerts.length} page={alertPageData.page} onPageChange={setListPage} id="pharmacy-alerts" label="Stock alerts" />
          </>}
        </Panel>
      )}
      {tab === "expired" && screen === "list" && (
        <Panel className="pharmacy-list-panel">
          {stockQuery.isLoading ? <LoadingBlock /> : stockQuery.isError ? <ErrorNotice error={stockQuery.error} fallback="Expired batches could not be loaded." /> : expiredBatchRows.length === 0 ? <EmptyState title="No expired batches" detail="Expired batches will appear here when their expiry date passes." /> : <>
            <div className="table-scroll"><table className="data-table"><thead><tr><th>Medicine</th><th>Category</th><th>Batch</th><th>Expiry date</th><th className="text-center">Qty expired</th><th>Actions</th></tr></thead><tbody>{expiredBatchPageData.items.map(({ medicine, batch, batches, medicineId }) => {
              const purchase = purchaseRows.find((candidate) =>
                rows({ items: candidate.items }).some((line) =>
                  text(line.medicineId) === medicineId && text(line.batchNo) === text(batch.batchNo),
                ),
              );
              const batchLabel = displayInventoryBatchNumber(batch, medicine, batches);
              return <tr key={text(batch._id)} data-testid={`row-expired-batch-${text(batch._id)}`}>
                <td className="font-medium">{text(medicine.name)}</td>
                <td>{text(medicine.category) || "—"}</td>
                <td>{batchLabel}</td>
                <td className="whitespace-nowrap">{displayDate(batch.expiry)}</td>
                <td className="text-center">{number(batch.quantity)}</td>
                <td>
                  <Button
                    type="button"
                    className="pharmacy-icon-action pharmacy-expired-purchase-action"
                    data-testid={`button-view-expired-purchase-${text(batch._id)}`}
                    aria-label={purchase ? `View purchase details for ${text(medicine.name)}, batch ${batchLabel}` : `No purchase details found for ${text(medicine.name)}, batch ${batchLabel}`}
                    title={purchase ? "View purchase details" : "No purchase record found"}
                    disabled={!purchase}
                    onClick={() => purchase && openPurchaseDetails(purchase)}
                  >
                    <Eye size={18} aria-hidden="true" />
                  </Button>
                </td>
              </tr>;
            })}</tbody></table></div>
            <Pagination total={expiredBatchRows.length} page={expiredBatchPageData.page} onPageChange={setListPage} id="pharmacy-expired-batches" label="Expired batches" />
          </>}
        </Panel>
      )}
      {pendingImportFile && <ConfirmationDialog
        title="Import medicine CSV?"
        description="Rows with matching medicine names update existing records. Review the file before continuing."
        confirmLabel={importMedicines.isPending ? "Importing…" : "Import medicines"}
        cancelLabel="Choose another file"
        onCancel={() => setPendingImportFile(null)}
        onConfirm={() => void confirmImportCsv()}
        testId="medicine-csv-import"
        confirmDisabled={importMedicines.isPending}
      />}
    </div>,
  );
}


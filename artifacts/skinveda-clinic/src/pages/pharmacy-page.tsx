import { useEffect, useState, type FormEvent, type ReactNode } from "react";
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
import { AlertTriangle, FileUp, PackagePlus, Plus, RefreshCw, Truck } from "lucide-react";
import { InvoiceImport } from "../components/invoice-import";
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

type Tab = "inventory" | "medicines" | "suppliers" | "purchases" | "alerts";
type PurchaseLineDraft = {
  medicineId: string;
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
  gstPercent: number;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
};
const medicineCategories = ["tablet", "capsule", "cream", "lotion", "serum", "shampoo", "injection"];
const emptyMedicine = (): MedicineInput => ({
  name: "", genericName: "", manufacturer: "", category: "cream", unit: "tube", packSize: 1,
  hsn: "", gstPercent: 0, schedule: "none", rack: "", reorderLevel: 0, active: true,
});
const emptySupplier = (): SupplierInput => ({ name: "", contactPerson: "", phone: "", contactPersons: [""], phoneNumbers: [""], gstin: "", drugLicence: "", fssaiLicence: "", email: "", address: "" });
const emptyLine = (): PurchaseLineDraft => ({
  medicineId: "", category: "", hsn: "", packSize: "", batchNo: "", expiry: "", quantity: 1, freeQuantity: 0,
  purchaseRatePaise: 0, mrpPaise: 0, ptrPaise: 0, ptsPaise: 0, sellingPricePaise: 0, discountPercent: 0, discountPaise: 0, gstPercent: 0,
  cgstPercent: 0, sgstPercent: 0, igstPercent: 0,
});

function pageFrame(children: ReactNode) {
  return <div className="w-full px-6 pb-12 pt-6 md:px-10">{children}</div>;
}

export function PharmacyPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("inventory");
  const [screen, setScreen] = useState<"list" | "medicine" | "supplier" | "purchase" | "action" | "invoice-import" | "invoice-detail">("list");
  const [viewPurchase, setViewPurchase] = useState<ApiRow | null>(null);
  const [action, setAction] = useState<{ type: "add" | "remove" | "payment" | "return"; id: string; purchaseId?: string; label: string; limit?: number } | null>(null);
  const [actionAmount, setActionAmount] = useState("");
  const [actionReason, setActionReason] = useState("");
  const [actionMode, setActionMode] = useState<"Cash" | "UPI" | "Card">("UPI");
  const [search, setSearch] = useState("");
  const [inventoryFilter, setInventoryFilter] = useState("all");
  const [medicineDraft, setMedicineDraft] = useState<MedicineInput>(emptyMedicine());
  const [editingMedicineId, setEditingMedicineId] = useState("");
  const [supplierDraft, setSupplierDraft] = useState<SupplierInput>(emptySupplier());
  const [editingSupplierId, setEditingSupplierId] = useState("");
  const [purchaseSupplierId, setPurchaseSupplierId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayString());
  const [purchaseDueDate, setPurchaseDueDate] = useState("");
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLineDraft[]>([emptyLine()]);
  const [purchasePayment, setPurchasePayment] = useState("");
  const [purchaseBillDiscountPaise, setPurchaseBillDiscountPaise] = useState(0);
  const [purchaseOtherTaxPaise, setPurchaseOtherTaxPaise] = useState(0);
  const [purchaseRoundOffPaise, setPurchaseRoundOffPaise] = useState(0);
  const [purchasePaymentMode, setPurchasePaymentMode] = useState<"Cash" | "UPI" | "Card">("UPI");
  const [selectedLedgerId, setSelectedLedgerId] = useState("");
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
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
  const alertRows = rows(alertsQuery.data);
  const query = search.trim().toLowerCase();
  const filteredStock = stockRows.filter((entry) => {
    const medicine = record(entry.medicine);
    const match = !query || [medicine.name, medicine.genericName, medicine.manufacturer, medicine.rack, ...(Array.isArray(entry.batches) ? entry.batches.map((batch) => record(batch).batchNo) : [])].some((value) => text(value).toLowerCase().includes(query));
    const quantity = number(entry.quantity);
    const status = inventoryFilter === "all" || (inventoryFilter === "low" && quantity > 0 && quantity <= number(medicine.reorderLevel)) || (inventoryFilter === "out" && quantity <= 0) || (inventoryFilter === "expired" && Array.isArray(entry.batches) && entry.batches.some((batch) => text(record(batch).expiry) < todayString() && number(record(batch).quantity) > 0));
    return match && status;
  });
  const filteredMedicines = medicineRows.filter((medicine) => !query || [medicine.name, medicine.genericName, medicine.manufacturer].some((value) => text(value).toLowerCase().includes(query)));
  const filteredSuppliers = supplierRows.filter((supplier) => !query || [supplier.name, supplier.contactPerson, supplier.phone, supplier.gstin, supplier.fssaiLicence, supplier.drugLicence, supplier.email, ...(Array.isArray(supplier.contactPersons) ? supplier.contactPersons : []), ...(Array.isArray(supplier.phoneNumbers) ? supplier.phoneNumbers : [])].some((value) => text(value).toLowerCase().includes(query)));
  const filteredPurchases = purchaseRows.filter((purchase) => !query || [purchase.invoiceNo, record(purchase.supplierId).name].some((value) => text(value).toLowerCase().includes(query)));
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
      const gst = Math.round(taxable * line.cgstPercent / 100) + Math.round(taxable * line.sgstPercent / 100) + Math.round(taxable * line.igstPercent / 100);
      return total + taxable + gst;
    }, 0);
  })();
  const purchaseGrandEstimate = purchaseEstimate + purchaseOtherTaxPaise + purchaseRoundOffPaise;

  useEffect(() => {
    const open = () => { setEditingMedicineId(""); setMedicineDraft(emptyMedicine()); setTab("medicines"); setScreen("medicine"); setFormError(""); setSuccess(""); };
    window.addEventListener("skinveda:new-medicine", open);
    return () => window.removeEventListener("skinveda:new-medicine", open);
  }, []);

  function refresh() {
    void queryClient.invalidateQueries();
  }
  function addBatch(medicineId: string) {
    setPurchaseLines([{...emptyLine(), medicineId}]);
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
      onSuccess: () => {
        setSuccess(editingMedicineId ? "Medicine details saved." : "Medicine added.");
        setMedicineDraft(emptyMedicine());
        setEditingMedicineId("");
        setScreen("list");
        refresh();
      },
      onError: (error) => setFormError(errorMessage(error, "Medicine could not be saved.")),
    });
  }
  function editMedicine(medicine: ApiRow) {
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
  async function importCsv(file?: File) {
    if (!file) return;
    if (!window.confirm("Importing a CSV updates existing medicines with matching names. Continue?")) return;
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
    const data = { ...supplierDraft, contactPersons, phoneNumbers, contactPerson: contactPersons[0] ?? "", phone: phoneNumbers[0] ?? "" };
    mutation.mutate((editingSupplierId ? { id: editingSupplierId, data } : { data }) as never, {
      onSuccess: () => { setSupplierDraft(emptySupplier()); setEditingSupplierId(""); setScreen("list"); setSuccess("Supplier saved."); refresh(); },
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
    setPurchaseLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  }
  function selectPurchaseMedicine(index: number, medicineId: string) {
    const medicine = medicineRows.find((item) => text(item._id) === medicineId);
    const gst = number(medicine?.gstPercent);
    const category = text(medicine?.category);
    updatePurchaseLine(index, {
      medicineId, category, hsn: text(medicine?.hsn), packSize: medicine?.packSize == null ? "" : String(medicine.packSize),
      gstPercent: gst, cgstPercent: gst / 2, sgstPercent: gst / 2, igstPercent: 0,
    });
  }
  function savePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setSuccess("");
    if (!purchaseSupplierId) return setFormError("Choose a supplier.");
    if (!invoiceNo.trim()) return setFormError("Enter the supplier invoice number.");
    if (purchaseLines.some((item) => !item.medicineId || !item.category || item.category === "__custom__" || !item.batchNo || !item.expiry)) return setFormError("Complete each product, category, batch number and expiry date.");
    const payments = Number(purchasePayment) > 0
      ? [{ mode: purchasePaymentMode, amountPaise: Math.round(Number(purchasePayment) * 100) }]
      : [];
    const data: PurchaseInput = {
      supplierId: purchaseSupplierId,
      invoiceNo: invoiceNo.trim(),
      date: purchaseDate,
      dueDate: purchaseDueDate || null,
      items: purchaseLines.map((item) => ({
        ...item,
        purchaseRatePaise: Math.round(item.purchaseRatePaise),
        mrpPaise: Math.round(item.mrpPaise),
        ptrPaise: Math.round(item.ptrPaise),
        ptsPaise: Math.round(item.ptsPaise),
        sellingPricePaise: Math.round(item.ptrPaise || item.sellingPricePaise),
        discountPaise: Math.round(item.discountPaise),
        discountPercent: item.discountPercent,
        gstPercent: item.cgstPercent + item.sgstPercent + item.igstPercent,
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
        setPurchaseDueDate("");
        setPurchaseLines([emptyLine()]);
        setPurchasePayment("");
        setPurchaseBillDiscountPaise(0);
        setPurchaseOtherTaxPaise(0);
        setPurchaseRoundOffPaise(0);
        setScreen("list");
        refresh();
      },
      onError: (error) => setFormError(errorMessage(error, "Purchase could not be saved.")),
    });
  }
  function adjust(batchId: string, quantity: number) {
    setAction({ type: quantity > 0 ? "add" : "remove", id: batchId, label: quantity > 0 ? "Add stock" : "Remove stock" });
    setActionAmount(""); setActionReason(""); setFormError(""); setScreen("action");
  }
  function payPurchase(purchase: ApiRow) {
    const due = number(purchase.duePaise);
    if (due <= 0) return setFormError("There is no outstanding balance on this purchase.");
    setAction({ type: "payment", id: text(purchase._id), label: `Payment for ${text(purchase.invoiceNo)}`, limit: due });
    setActionAmount(""); setActionReason(""); setFormError(""); setScreen("action");
  }
  function returnPurchaseLine(purchase: ApiRow, targetLine?: ApiRow) {
    const line = targetLine ?? (Array.isArray(purchase.items) ? record(purchase.items[0]) : {});
    const medicineId = text(line.medicineId);
    const batch = rows({ items: stockRows.flatMap((entry) => Array.isArray(entry.batches) ? entry.batches as ApiRow[] : []) })
      .find((entry) => text(entry.medicineId) === medicineId && text(entry.batchNo) === text(line.batchNo));
    if (!batch) return setFormError("The purchase batch was not found in current stock.");
    setAction({ type: "return", id: text(batch._id), purchaseId: text(purchase._id), label: `Return batch ${text(line.batchNo)}`, limit: number(batch.quantity) });
    setActionAmount(""); setActionReason(""); setFormError(""); setScreen("action");
  }
  function submitAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    const amount = Number(actionAmount);
    setFormError("");
    if (!Number.isFinite(amount) || amount <= 0 || (action.type !== "payment" && !Number.isInteger(amount))) return setFormError("Enter a valid positive amount.");
    if (action.type !== "payment" && !actionReason.trim()) return setFormError("Enter a reason.");
    const done = (message: string) => { setSuccess(message); setScreen("list"); setAction(null); refresh(); };
    const failed = (error: unknown) => setFormError(errorMessage(error, "The action could not be completed."));
    if (action.type === "payment") {
      if (Math.round(amount * 100) > (action.limit ?? 0)) return setFormError("Payment exceeds the outstanding balance.");
      addPurchasePayment.mutate({ id: action.id, data: { payments: [{ mode: actionMode, amountPaise: Math.round(amount * 100) }] } }, { onSuccess: () => done("Supplier payment recorded."), onError: failed });
    } else if (action.type === "return") {
      returnPurchase.mutate({ id: action.purchaseId ?? "", data: { items: [{ batchId: action.id, quantity: amount }], reason: actionReason.trim() } }, { onSuccess: () => done("Purchase return recorded and stock reduced."), onError: failed });
    } else {
      adjustStock.mutate({ data: { batchId: action.id, quantityChange: action.type === "add" ? amount : -amount, reason: actionReason.trim() } }, { onSuccess: () => done("Stock adjustment saved to the movement ledger."), onError: failed });
    }
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "inventory", label: "Inventory" }, { id: "medicines", label: "Medicine master" },
    { id: "suppliers", label: "Suppliers" }, { id: "purchases", label: "Purchases" }, { id: "alerts", label: "Alerts" },
  ];

  return pageFrame(
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3"><nav aria-label="Pharmacy sections" className="flex flex-wrap gap-2">{tabs.map((item) => <button type="button" key={item.id} onClick={() => { setTab(item.id); setScreen("list"); setSearch(""); setFormError(""); setSuccess(""); }} className={`tab-button ${tab === item.id && screen === "list" ? "tab-button-active" : ""}`}>{item.label}{item.id === "alerts" && alertRows.length > 0 ? ` (${alertRows.length})` : ""}</button>)}</nav><Button type="button" onClick={refresh}><RefreshCw size={15} />Refresh</Button></div>
      {formError && <div className="mb-4"><ErrorNotice error={formError} fallback="The request could not be completed." /></div>}
      {success && <div className="mb-4"><Notice type="success">{success}</Notice></div>}
      {tab === "purchases" && screen === "invoice-import" && <InvoiceImport onClose={() => setScreen("list")} onSaved={() => { setScreen("list"); setSuccess("Purchase saved and stock updated."); refresh(); }} />}
      {tab === "purchases" && screen === "invoice-detail" && viewPurchase && <Panel title={`Invoice ${text(viewPurchase.invoiceNo)}`} detail="Saved invoice details as reviewed at the time of purchase." action={<Button type="button" onClick={() => setScreen("list")}>Back to purchases</Button>}>
        <div className="space-y-5">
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
          </section>
          <section className="rounded-lg border border-border p-4">
            <h3 className="mb-3 font-semibold">Invoice line items</h3>
            <div className="space-y-4">{rows({items:viewPurchase.items}).map((line,index) => <div key={index} className="border-b border-border pb-3 last:border-0">
              <h4 className="mb-2 font-semibold">{text(line.medicineName, `Line ${index+1}`)}</h4>
              <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
                {[
                  ["Category",text(line.category)],["HSN",text(line.hsn)],["Batch",text(line.batchNo)],["Expiry",displayDate(line.expiry)],
                  ["Quantity",text(line.quantity)],["Free quantity",text(line.freeQuantity)],["Pack",text(line.packSize)],
                  ["Rate",money(number(line.purchaseRatePaise))],["MRP",money(number(line.mrpPaise))],
                  ["PTR",line.ptrPaise == null ? "—" : money(number(line.ptrPaise))],["PTS",line.ptsPaise == null ? "—" : money(number(line.ptsPaise))],
                  ["Discount",`${text(line.discountPercent)}% · ${money(number(line.discountPaise))}`],
                  ["CGST",`${text(line.cgstPercent)}% · ${money(number(line.cgstPaise))}`],
                  ["SGST",`${text(line.sgstPercent)}% · ${money(number(line.sgstPaise))}`],
                  ["IGST",`${text(line.igstPercent)}% · ${money(number(line.igstPaise))}`],
                  ["Amount",money(number(line.totalPaise))],
                ].map(([label,value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm">{value}</dd></div>)}
              </dl>
            </div>)}</div>
          </section>
          {Object.entries(record(viewPurchase.invoiceData)).filter(([section]) => section !== "items").map(([section, raw]) => {
          const display = (key: string) => key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
          const fields = (value: unknown) => <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(record(value)).filter(([, v]) => !Array.isArray(v)).map(([key, v]) => <div key={key}><dt className="text-xs text-muted-foreground">{display(key)}</dt><dd className="text-sm">{v == null || v === "" ? "—" : String(v)}</dd></div>)}</dl>;
          return <section key={section} className="rounded-lg border border-border p-4"><h3 className="mb-3 font-semibold">{display(section)}</h3>{Array.isArray(raw) ? raw.map((entry, index) => <div key={index} className="mb-4 border-b border-border pb-3 last:mb-0 last:border-0"><h4 className="mb-2 text-sm font-semibold">Item {index + 1}</h4>{fields(entry)}</div>) : <>{fields(raw)}{Array.isArray(record(raw).tax_slabs) && (record(raw).tax_slabs as unknown[]).map((slab, index) => <div key={index} className="mt-3 border-t border-border pt-3"><h4 className="mb-2 text-sm font-semibold">Tax slab {index + 1}</h4>{fields(slab)}</div>)}</>}</section>;
        })}
        </div>
      </Panel>}
      {screen === "action" && action && <Panel title={action.label} detail={action.type === "payment" ? `Outstanding balance ${money(action.limit ?? 0)}` : action.type === "return" ? `Current stock: ${action.limit ?? 0} units. A return reduces stock and adjusts the supplier balance.` : "Adjust this batch and record the reason in its stock history."} action={<Button type="button" onClick={() => { setScreen("list"); setAction(null); setFormError(""); }}>Back</Button>}><form onSubmit={submitAction} className="max-w-2xl space-y-4">{action.type === "return" && <p className="text-sm text-muted-foreground">Return value is allocated proportionally from the discounted purchase total, including free units. Any supplier credit is shown on the original purchase and is not automatically applied elsewhere.</p>}<Field label={action.type === "payment" ? "Payment amount (₹)" : "Quantity"}><input className="input-control" type="number" min={action.type === "payment" ? "0.01" : "1"} step={action.type === "payment" ? "0.01" : "1"} required value={actionAmount} onChange={(event) => setActionAmount(event.target.value)} /></Field>{action.type === "payment" ? <Field label="Payment method"><Select value={actionMode} onChange={(value) => setActionMode(value as typeof actionMode)}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field> : <Field label="Reason"><textarea className="input-control min-h-[80px] py-3" required value={actionReason} onChange={(event) => setActionReason(event.target.value)} /></Field>}<Button type="submit" variant="primary" disabled={adjustStock.isPending || addPurchasePayment.isPending || returnPurchase.isPending}>Confirm {action.label.toLowerCase()}</Button></form></Panel>}
      {screen === "list" && tab !== "alerts" && <div className="mb-5 flex flex-wrap items-end gap-3"><div className="w-full max-w-sm"><Field label={`Search ${tab}`}><input className="input-control" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tab === "inventory" ? "Medicine, batch or rack" : tab === "purchases" ? "Invoice or supplier" : `Search ${tab}`} /></Field></div>{tab === "inventory" && <div className="w-full max-w-xs"><Field label="Stock status"><Select value={inventoryFilter} onChange={setInventoryFilter}><option value="all">All stock</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="expired">Has expired stock</option></Select></Field></div>}{tab === "medicines" && <Button type="button" variant="primary" onClick={() => { setEditingMedicineId(""); setMedicineDraft(emptyMedicine()); setScreen("medicine"); }}>Add medicine</Button>}{tab === "suppliers" && <Button type="button" variant="primary" onClick={() => { setEditingSupplierId(""); setSupplierDraft(emptySupplier()); setScreen("supplier"); }}>Add supplier</Button>}{tab === "purchases" && <><Button type="button" variant="primary" onClick={() => setScreen("invoice-import")}><FileUp size={15} />Upload invoice</Button><Button type="button" onClick={() => setScreen("purchase")}>Record purchase</Button></>}</div>}
      {tab === "inventory" && screen === "list" && (
        <div className="space-y-5">
          <Panel title="Current stock" detail="Batches are sold by earliest expiry first. Expired batches are blocked at billing.">
            {stockQuery.isLoading ? <LoadingBlock /> : stockQuery.isError ? <ErrorNotice error={stockQuery.error} fallback="Inventory could not be loaded." /> : filteredStock.length === 0 ? <EmptyState title="No matching inventory" detail="Change the filters or record a supplier purchase." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Medicine</th><th>Batch / expiry</th><th>On hand</th><th>Reorder</th><th>Rate / MRP / PTR</th><th>Actions</th></tr></thead><tbody>
              {filteredStock.flatMap((entry) => {
                const medicine = record(entry.medicine);
                const batches = Array.isArray(entry.batches) ? entry.batches as ApiRow[] : [];
                return batches.length ? batches.map((batch) => <tr key={text(batch._id)}>
                  <td><strong>{text(medicine.name)}</strong> <DemoTag value={medicine.isDemo} />{medicine.active === false && <span className="ml-2 text-sm text-muted-foreground">Inactive</span>}<div className="text-sm text-muted-foreground">{text(medicine.genericName)} · {text(medicine.category)}</div></td>
                  <td>{text(batch.batchNo)}<div className="text-sm text-muted-foreground">Expiry {displayDate(batch.expiry)} {text(batch.expiry) < todayString() ? "· Expired" : ""}</div></td>
                  <td className={number(entry.quantity) <= number(medicine.reorderLevel) ? "font-bold text-destructive" : "font-semibold"}>{number(batch.quantity)} {text(medicine.unit)}</td>
                  <td>{money(number(batch.purchaseRatePaise))} / {money(number(batch.mrpPaise))} / {batch.ptrPaise == null ? money(number(batch.sellingPricePaise)) : money(number(batch.ptrPaise))}</td>
                  <td><div className="flex flex-wrap gap-1"><Button type="button" onClick={() => addBatch(text(medicine._id))}>New batch</Button><Button type="button" onClick={() => adjust(text(batch._id), 1)}>Add stock</Button><Button type="button" onClick={() => adjust(text(batch._id), -1)}>Remove stock</Button><Button type="button" onClick={() => { setSelectedLedgerId(text(medicine._id)); setTab("inventory"); }}>Ledger</Button></div></td>
                </tr>) : [<tr key={text(medicine._id)}><td><strong>{text(medicine.name)}</strong> <DemoTag value={medicine.isDemo} /></td><td>No batches</td><td className="font-bold text-destructive">0</td><td>{number(medicine.reorderLevel)}</td><td>—</td><td><div className="flex flex-wrap gap-1"><Button type="button" onClick={() => addBatch(text(medicine._id))}>New batch</Button><Button type="button" onClick={() => editMedicine(medicine)}>Edit medicine</Button></div></td></tr>];
              })}
            </tbody></table></div>}
          </Panel>
          {selectedLedgerId && <Panel title="Stock movement ledger" detail="Every receipt, sale, return and adjustment is recorded." action={<Button type="button" onClick={() => setSelectedLedgerId("")}>Close</Button>}>
            {ledgerQuery.isLoading ? <LoadingBlock /> : ledgerQuery.isError ? <ErrorNotice error={ledgerQuery.error} fallback="Stock history could not be loaded." /> : rows(ledgerQuery.data).length === 0 ? <EmptyState title="No stock movements" detail="Transactions appear here as inventory changes." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Batch</th><th>Movement</th><th>Quantity</th><th>Reason</th></tr></thead><tbody>{rows(ledgerQuery.data).map((movement) => <tr key={text(movement._id)}><td>{displayDate(text(movement.createdAt).slice(0, 10))}</td><td>{text(record(movement.batchId).batchNo)}</td><td>{text(movement.type)}</td><td className={number(movement.quantityChange) < 0 ? "text-destructive" : "text-primary"}>{number(movement.quantityChange) > 0 ? "+" : ""}{number(movement.quantityChange)}</td><td>{text(movement.reason) || "—"}</td></tr>)}</tbody></table></div>}
          </Panel>}
        </div>
      )}
      {tab === "medicines" && (
        <div>
          {screen === "medicine" && <Panel title={editingMedicineId ? "Edit medicine" : "Add medicine"} detail="Medicine names and pack sizes are used across stock, prescriptions and bills." action={<Button type="button" onClick={() => setScreen("list")}>Back to medicines</Button>}>
            <form onSubmit={saveMedicine} className="space-y-3">
              <Field label="Medicine name"><input className="input-control" required value={medicineDraft.name} onChange={(event) => setMedicineDraft((current) => ({ ...current, name: event.target.value }))} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Generic name"><input className="input-control" value={medicineDraft.genericName} onChange={(event) => setMedicineDraft((current) => ({ ...current, genericName: event.target.value }))} /></Field>
                <Field label="Manufacturer"><input className="input-control" value={medicineDraft.manufacturer} onChange={(event) => setMedicineDraft((current) => ({ ...current, manufacturer: event.target.value }))} /></Field>
                <Field label="Category"><Select value={knownMedicineCategories.includes(medicineDraft.category) ? medicineDraft.category : "__custom__"} onChange={(value) => setMedicineDraft((current) => ({ ...current, category: value === "__custom__" ? "" : value }))}>{knownMedicineCategories.map((value) => <option key={value}>{value}</option>)}<option value="__custom__">Add new type…</option></Select></Field>
                {!knownMedicineCategories.includes(medicineDraft.category) && <Field label="New medicine type"><input className="input-control" required maxLength={80} placeholder="Enter category" value={medicineDraft.category} onChange={(event) => setMedicineDraft((current) => ({ ...current, category: event.target.value }))} /></Field>}
                <Field label="Unit"><input className="input-control" value={medicineDraft.unit} onChange={(event) => setMedicineDraft((current) => ({ ...current, unit: event.target.value }))} /></Field>
                <Field label="Pack size"><input className="input-control" type="number" min="1" value={medicineDraft.packSize} onChange={(event) => setMedicineDraft((current) => ({ ...current, packSize: Number(event.target.value) }))} /></Field>
                <Field label="GST %"><input className="input-control" type="number" min="0" max="100" value={medicineDraft.gstPercent} onChange={(event) => setMedicineDraft((current) => ({ ...current, gstPercent: Number(event.target.value) }))} /></Field>
                <Field label="Schedule"><Select value={medicineDraft.schedule ?? "none"} onChange={(value) => setMedicineDraft((current) => ({ ...current, schedule: value as MedicineInput["schedule"] }))}><option value="none">Not scheduled</option><option value="H">Schedule H</option><option value="H1">Schedule H1</option></Select></Field>
                <Field label="Reorder level"><input className="input-control" type="number" min="0" value={medicineDraft.reorderLevel} onChange={(event) => setMedicineDraft((current) => ({ ...current, reorderLevel: Number(event.target.value) }))} /></Field>
                <Field label="Rack"><input className="input-control" value={medicineDraft.rack} onChange={(event) => setMedicineDraft((current) => ({ ...current, rack: event.target.value }))} /></Field>
                <Field label="HSN"><input className="input-control" value={medicineDraft.hsn} onChange={(event) => setMedicineDraft((current) => ({ ...current, hsn: event.target.value }))} /></Field>
              </div>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={medicineDraft.active} onChange={(event) => setMedicineDraft((current) => ({ ...current, active: event.target.checked }))} />Active for prescriptions and billing</label>
              <div className="flex gap-2"><Button type="submit" variant="primary" disabled={createMedicine.isPending || updateMedicine.isPending}><PackagePlus size={15} />{editingMedicineId ? "Save medicine" : "Add medicine"}</Button>{editingMedicineId && <Button type="button" onClick={() => { setEditingMedicineId(""); setMedicineDraft(emptyMedicine()); }}>Cancel</Button>}</div>
            </form>
            <div className="mt-5 border-t border-border pt-4"><label className="button-secondary cursor-pointer"><FileUp size={15} />Import medicine CSV<input className="sr-only" type="file" accept=".csv,text/csv" onChange={(event) => void importCsv(event.target.files?.[0])} /></label><p className="mt-2 text-[10px] leading-4 text-muted-foreground">Required headers: name, category, unit, pack size. Optional columns: generic name, manufacturer, GST, HSN, schedule, rack, reorder level.</p></div>
          </Panel>}
          {screen === "list" && <Panel title="Medicine catalog" detail="Medicines in this catalog are available throughout prescriptions, purchasing and billing.">
            {medicinesQuery.isLoading ? <LoadingBlock /> : medicinesQuery.isError ? <ErrorNotice error={medicinesQuery.error} fallback="Medicines could not be loaded." /> : filteredMedicines.length === 0 ? <EmptyState title="No matching medicines" detail="Change the search or add a medicine." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Medicine</th><th>Category</th><th>Stock</th><th>Tax / schedule</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filteredMedicines.map((medicine) => <tr key={text(medicine._id)}><td><strong>{text(medicine.name)}</strong> <DemoTag value={medicine.isDemo} /><div className="text-sm text-muted-foreground">{text(medicine.genericName)} · {text(medicine.manufacturer)}</div></td><td>{text(medicine.category)} · {text(medicine.unit)}</td><td>{number(medicine.stockQuantity)}</td><td>{number(medicine.gstPercent)}% · {text(medicine.schedule)}</td><td><StatusPill value={medicine.active === false ? "Inactive" : "Active"} /></td><td><Button type="button" onClick={() => editMedicine(medicine)}>Edit</Button></td></tr>)}</tbody></table></div>}
          </Panel>}
        </div>
      )}
      {tab === "suppliers" && (
        <div>
          {screen === "supplier" && <Panel title={editingSupplierId ? "Edit supplier" : "Add supplier"} detail="Supplier balances are calculated from purchases, payments and returns." action={<Button type="button" onClick={() => setScreen("list")}>Back to suppliers</Button>}>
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
                <Field label="Drug licence"><input className="input-control" value={supplierDraft.drugLicence} onChange={(event) => setSupplierDraft((current) => ({ ...current, drugLicence: event.target.value }))} /></Field>
                <Field label="FSSAI licence"><input className="input-control" value={supplierDraft.fssaiLicence ?? ""} onChange={(event) => setSupplierDraft((current) => ({ ...current, fssaiLicence: event.target.value }))} /></Field>
                <Field label="Email"><input className="input-control" type="email" value={supplierDraft.email ?? ""} onChange={(event) => setSupplierDraft((current) => ({ ...current, email: event.target.value }))} /></Field>
              </div>
              <Field label="Address"><textarea className="input-control min-h-[72px] resize-y py-3" value={supplierDraft.address} onChange={(event) => setSupplierDraft((current) => ({ ...current, address: event.target.value }))} /></Field>
              <div className="flex gap-2"><Button type="submit" variant="primary" disabled={createSupplier.isPending || updateSupplier.isPending}><Truck size={15} />{editingSupplierId ? "Save supplier" : "Add supplier"}</Button>{editingSupplierId && <Button type="button" onClick={() => { setEditingSupplierId(""); setSupplierDraft(emptySupplier()); }}>Cancel</Button>}</div>
            </form>
          </Panel>}
          {screen === "list" && <Panel title="Supplier directory" detail="Outstanding amounts include recorded purchase returns.">
            {suppliersQuery.isLoading ? <LoadingBlock /> : suppliersQuery.isError ? <ErrorNotice error={suppliersQuery.error} fallback="Suppliers could not be loaded." /> : filteredSuppliers.length === 0 ? <EmptyState title="No matching suppliers" detail="Change the search or add a supplier." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Supplier</th><th>Contact persons</th><th>Contact numbers</th><th>GSTIN / licences</th><th>Outstanding</th><th>Actions</th></tr></thead><tbody>{filteredSuppliers.map((supplier) => {
              const contacts = Array.isArray(supplier.contactPersons) && supplier.contactPersons.length ? supplier.contactPersons.map((value) => text(value)).filter(Boolean) : [text(supplier.contactPerson)].filter(Boolean);
              const phones = Array.isArray(supplier.phoneNumbers) && supplier.phoneNumbers.length ? supplier.phoneNumbers.map((value) => text(value)).filter(Boolean) : [text(supplier.phone)].filter(Boolean);
              return <tr key={text(supplier._id)}><td><strong>{text(supplier.name)}</strong> <DemoTag value={supplier.isDemo} /><div className="text-sm text-muted-foreground">{text(supplier.email)}</div></td><td>{contacts.length ? contacts.map((value, index) => <div key={index}>{value}</div>) : "—"}</td><td>{phones.length ? phones.map((value, index) => <div key={index}>{value}</div>) : "—"}</td><td>{text(supplier.gstin) || "—"}<div className="text-sm text-muted-foreground">Drug: {text(supplier.drugLicence) || "—"} · FSSAI: {text(supplier.fssaiLicence) || "—"}</div></td><td className="font-semibold">{money(number(supplier.outstandingPaise))}</td><td><Button type="button" onClick={() => editSupplier(supplier)}>Edit</Button></td></tr>;
            })}</tbody></table></div>}
          </Panel>}
        </div>
      )}
      {tab === "purchases" && (
        <div className="space-y-5">
          {screen === "purchase" && <Panel title="Record supplier purchase" detail="Saving a purchase creates or updates batches, records stock movement and calculates GST." action={<Button type="button" onClick={() => setScreen("list")}>Back to purchases</Button>}>
            <form onSubmit={savePurchase} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Supplier"><Select value={purchaseSupplierId} onChange={setPurchaseSupplierId}><option value="">Choose supplier</option>{supplierRows.map((supplier) => <option key={text(supplier._id)} value={text(supplier._id)}>{text(supplier.name)}</option>)}</Select></Field>
                <Field label="Supplier invoice number"><input className="input-control" value={invoiceNo} onChange={(event) => setInvoiceNo(event.target.value)} required /></Field>
                <Field label="Purchase date"><input className="input-control" type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></Field>
                <Field label="Due date"><input className="input-control" type="date" value={purchaseDueDate} onChange={(event) => setPurchaseDueDate(event.target.value)} /></Field>
              </div>
              {purchaseLines.map((line, index) => {
                const gross = line.purchaseRatePaise * line.quantity;
                const discount = Math.min(line.discountPaise, gross);
                const taxable = Math.max(0, gross - discount);
                const lineTax = Math.round(taxable * line.cgstPercent / 100) + Math.round(taxable * line.sgstPercent / 100) + Math.round(taxable * line.igstPercent / 100);
                return <div key={index} className="rounded-xl border border-border bg-[#fbfaf7] p-4">
                  <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">Invoice line {index + 1}</h3>{purchaseLines.length > 1 && <Button type="button" onClick={() => setPurchaseLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>Remove line</Button>}</div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
                    <Field label="Product description"><Select value={line.medicineId} onChange={(value) => selectPurchaseMedicine(index, value)}><option value="">Choose product</option>{medicineRows.filter((medicine) => medicine.active !== false).map((medicine) => <option key={text(medicine._id)} value={text(medicine._id)}>{text(medicine.name)}</option>)}</Select></Field>
                    <Field label="Category"><Select value={line.category === "__custom__" || (line.category !== "" && !knownMedicineCategories.includes(line.category)) ? "__custom__" : line.category} onChange={(value) => updatePurchaseLine(index, {category:value === "__custom__" ? "__custom__" : value})}><option value="">Choose category</option>{knownMedicineCategories.map((category) => <option key={category} value={category}>{category}</option>)}<option value="__custom__">Add new type…</option></Select></Field>
                    {(line.category === "__custom__" || (line.category !== "" && !knownMedicineCategories.includes(line.category))) && <Field label="New medicine type"><input className="input-control" required maxLength={80} placeholder="Enter category" value={line.category === "__custom__" ? "" : line.category} onChange={(event) => updatePurchaseLine(index, {category:event.target.value})} /></Field>}
                    <Field label="HSN"><input className="input-control" value={line.hsn} onChange={(event) => updatePurchaseLine(index, {hsn:event.target.value})} /></Field>
                    <Field label="Quantity"><input className="input-control" type="number" min="1" step="1" value={line.quantity} onChange={(event) => { const quantity=Number(event.target.value); const gross=line.purchaseRatePaise * quantity; updatePurchaseLine(index, {quantity,discountPaise:Math.round(gross * line.discountPercent / 100)}); }} /></Field>
                    <Field label="Free quantity"><input className="input-control" type="number" min="0" step="1" value={line.freeQuantity} onChange={(event) => updatePurchaseLine(index, {freeQuantity:Number(event.target.value)})} /></Field>
                    <Field label="Pack"><input className="input-control" placeholder="e.g. 40ML" value={line.packSize} onChange={(event) => updatePurchaseLine(index, {packSize:event.target.value})} /></Field>
                    <Field label="Batch"><input className="input-control" value={line.batchNo} onChange={(event) => updatePurchaseLine(index, {batchNo:event.target.value})} /></Field>
                    <Field label="Expiry"><input className="input-control" type="month" value={line.expiry.slice(0, 7)} onChange={(event) => { const [year, month] = event.target.value.split("-").map(Number); const expiry = year && month ? new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) : ""; updatePurchaseLine(index, {expiry}); }} /></Field>
                    <Field label="Discount %"><input className="input-control" type="number" min="0" max="100" step="0.01" value={line.discountPercent} onChange={(event) => { const discountPercent=Number(event.target.value); updatePurchaseLine(index, {discountPercent, discountPaise:Math.round(gross * discountPercent / 100)}); }} /></Field>
                    <Field label="Discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.discountPaise / 100} onChange={(event) => { const discountPaise=Math.round(Number(event.target.value) * 100); updatePurchaseLine(index, {discountPaise, discountPercent:gross ? discountPaise / gross * 100 : 0}); }} /></Field>
                    <Field label="SGST %"><input className="input-control" type="number" min="0" max="100" step="0.01" value={line.sgstPercent} onChange={(event) => updatePurchaseLine(index, {sgstPercent:Number(event.target.value)})} /></Field>
                    <Field label="CGST %"><input className="input-control" type="number" min="0" max="100" step="0.01" value={line.cgstPercent} onChange={(event) => updatePurchaseLine(index, {cgstPercent:Number(event.target.value)})} /></Field>
                    <Field label="IGST %"><input className="input-control" type="number" min="0" max="100" step="0.01" value={line.igstPercent} onChange={(event) => updatePurchaseLine(index, {igstPercent:Number(event.target.value)})} /></Field>
                    <Field label="MRP (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.mrpPaise / 100} onChange={(event) => updatePurchaseLine(index, {mrpPaise:Math.round(Number(event.target.value) * 100)})} /></Field>
                    <Field label="PTR (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.ptrPaise / 100} onChange={(event) => updatePurchaseLine(index, {ptrPaise:Math.round(Number(event.target.value) * 100),sellingPricePaise:Math.round(Number(event.target.value) * 100)})} /></Field>
                    <Field label="PTS (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.ptsPaise / 100} onChange={(event) => updatePurchaseLine(index, {ptsPaise:Math.round(Number(event.target.value) * 100)})} /></Field>
                    <Field label="Rate (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.purchaseRatePaise / 100} onChange={(event) => { const purchaseRatePaise=Math.round(Number(event.target.value) * 100); const nextGross=purchaseRatePaise * line.quantity; updatePurchaseLine(index, {purchaseRatePaise,discountPaise:Math.round(nextGross * line.discountPercent / 100)}); }} /></Field>
                    <div className="flex flex-col justify-end"><span className="text-xs text-muted-foreground">Amount (before GST)</span><strong className="rounded-md bg-white px-3 py-2 text-sm">{money(taxable)}</strong><span className="text-xs text-muted-foreground">SGST {money(Math.round(taxable * line.sgstPercent / 100))} · CGST {money(Math.round(taxable * line.cgstPercent / 100))} · IGST {money(Math.round(taxable * line.igstPercent / 100))}</span><span className="text-xs text-muted-foreground">Line total {money(taxable + lineTax)}</span></div>
                  </div>
                </div>;
              })}
              <Button type="button" onClick={() => setPurchaseLines((current) => [...current, emptyLine()])}><Plus size={14} />Add purchase row</Button>
              <details className="rounded-lg border border-border px-4 py-3"><summary className="cursor-pointer text-sm font-semibold">Record payment now (optional)</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Payment amount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={purchasePayment} onChange={(event) => setPurchasePayment(event.target.value)} placeholder="Leave blank if unpaid" /></Field>
                <Field label="Payment mode"><Select value={purchasePaymentMode} onChange={(value) => setPurchasePaymentMode(value as "Cash" | "UPI" | "Card")}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
              </div></details>
              <div className="grid gap-3 border-t pt-3 sm:grid-cols-3">
                <Field label="Invoice discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={purchaseBillDiscountPaise / 100} onChange={(event) => setPurchaseBillDiscountPaise(Math.round(Number(event.target.value) * 100))} /></Field>
                <Field label="Other tax / charges (₹)"><input className="input-control" type="number" min="0" step="0.01" value={purchaseOtherTaxPaise / 100} onChange={(event) => setPurchaseOtherTaxPaise(Math.round(Number(event.target.value) * 100))} /></Field>
                <Field label="Round off (₹)"><input className="input-control" type="number" step="0.01" value={purchaseRoundOffPaise / 100} onChange={(event) => setPurchaseRoundOffPaise(Math.round(Number(event.target.value) * 100))} /></Field>
              </div>
              <p className="border-t pt-3 text-base font-semibold">Estimated purchase total: {money(purchaseGrandEstimate)} <span className="text-sm font-normal text-muted-foreground">line GST included; invoice discount, other charges and round-off applied</span></p>
              <Button type="submit" variant="primary" disabled={createPurchase.isPending}><PackagePlus size={15} />Save purchase and update stock</Button>
            </form>
          </Panel>}
          {screen === "list" && <Panel title="Purchase register" detail="Supplier payments and returns update outstanding balances without deleting invoices.">
            {purchasesQuery.isLoading ? <LoadingBlock /> : purchasesQuery.isError ? <ErrorNotice error={purchasesQuery.error} fallback="Purchases could not be loaded." /> : filteredPurchases.length === 0 ? <EmptyState title="No matching purchases" detail="Change the search or record a supplier invoice." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Date / invoice</th><th>Supplier</th><th>Items</th><th>Total</th><th>Balance / status</th><th>Actions</th></tr></thead><tbody>{filteredPurchases.map((purchase) => {
              const supplier = record(purchase.supplierId);
              return <tr key={text(purchase._id)}><td>{displayDate(purchase.date)}<div className="text-sm text-muted-foreground">Invoice {text(purchase.invoiceNo)}</div><div className="text-sm text-muted-foreground">Due date {purchase.dueDate ? displayDate(purchase.dueDate) : "—"}</div></td><td>{text(supplier.name)} <DemoTag value={purchase.isDemo || supplier.isDemo} /></td><td>{Array.isArray(purchase.items) ? purchase.items.length : 0}</td><td>{money(number(purchase.totalPaise))}{number(purchase.returnedPaise) > 0 && <div className="text-sm text-muted-foreground">Returned {money(number(purchase.returnedPaise))}</div>}</td><td><StatusPill value={text(purchase.status)} /><div className="mt-1 text-sm">Due {money(number(purchase.duePaise))}</div>{number(purchase.creditPaise) > 0 && <div className="text-sm text-muted-foreground">Supplier credit {money(number(purchase.creditPaise))}</div>}</td><td><div className="flex flex-wrap gap-1"><Button type="button" onClick={() => {setViewPurchase(purchase); setScreen("invoice-detail");}}>View details</Button>{Boolean(purchase.invoiceExtractionId) && <a className="text-sm font-semibold text-primary underline" href={`/api/pharmacy/invoice-extraction/${encodeURIComponent(text(purchase.invoiceExtractionId))}/file`} target="_blank" rel="noreferrer">View invoice</a>}{number(purchase.duePaise) > 0 && <Button type="button" onClick={() => payPurchase(purchase)}>Record payment</Button>}{Array.isArray(purchase.items) && (purchase.items as ApiRow[]).map((line, index) => <Button key={index} type="button" onClick={() => returnPurchaseLine(purchase, line)}>Return {text(line.batchNo, "batch")}</Button>)}</div></td></tr>;
            })}</tbody></table></div>}
          </Panel>}
        </div>
      )}
      {tab === "alerts" && screen === "list" && (
        <Panel title="Stock and expiry alerts" detail="Review low stock, out-of-stock medicines and batches nearing expiry.">
          {alertsQuery.isLoading ? <LoadingBlock /> : alertsQuery.isError ? <ErrorNotice error={alertsQuery.error} fallback="Stock alerts could not be loaded." /> : alertRows.length === 0 ? <EmptyState title="No current alerts" detail="Stock and expiry alerts will appear here." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Alert</th><th>Medicine</th><th>Batch</th><th>Expiry / quantity</th><th></th></tr></thead><tbody>{alertRows.map((alert, index) => {
            const batch = record(alert.batch);
            const medicine = record(alert.medicine);
            const alertType = text(alert.type);
            const label = alertType.replaceAll("_", " ");
            return <tr key={`${alertType}-${text(batch._id, text(medicine._id))}-${index}`}><td><StatusPill value={label} /></td><td>{text(alert.medicineName, text(medicine.name))} <DemoTag value={medicine.isDemo || batch.isDemo} /></td><td>{text(batch.batchNo) || "—"}</td><td>{Boolean(batch.expiry) ? displayDate(batch.expiry) : `${number(alert.quantity)} units`}</td><td>{Boolean(batch._id) && <Button type="button" onClick={() => adjust(text(batch._id), alertType.includes("out_of_stock") ? 1 : -1)}><AlertTriangle size={13} />Adjust</Button>}</td></tr>;
          })}</tbody></table></div>}
        </Panel>
      )}
    </>,
  );
}


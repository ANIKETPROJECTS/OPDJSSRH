import { useState, type FormEvent, type ReactNode } from "react";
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
import {
  type ApiRow,
  Button,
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

type Tab = "inventory" | "medicines" | "suppliers" | "purchases" | "alerts";
type PurchaseLineDraft = {
  medicineId: string;
  batchNo: string;
  expiry: string;
  quantity: number;
  freeQuantity: number;
  purchaseRatePaise: number;
  mrpPaise: number;
  sellingPricePaise: number;
  discountPaise: number;
  gstPercent: number;
};
const emptyMedicine = (): MedicineInput => ({
  name: "", genericName: "", manufacturer: "", category: "cream", unit: "tube", packSize: 1,
  hsn: "", gstPercent: 0, schedule: "none", rack: "", reorderLevel: 0, active: true,
});
const emptySupplier = (): SupplierInput => ({ name: "", contactPerson: "", phone: "", gstin: "", drugLicence: "", address: "" });
const emptyLine = (): PurchaseLineDraft => ({
  medicineId: "", batchNo: "", expiry: "", quantity: 1, freeQuantity: 0,
  purchaseRatePaise: 0, mrpPaise: 0, sellingPricePaise: 0, discountPaise: 0, gstPercent: 0,
});

function pageFrame(children: ReactNode) {
  return <div className="mx-auto max-w-[1250px] px-5 pb-12 pt-8 md:px-9 md:pt-10">{children}</div>;
}

export function PharmacyPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("inventory");
  const [medicineDraft, setMedicineDraft] = useState<MedicineInput>(emptyMedicine());
  const [editingMedicineId, setEditingMedicineId] = useState("");
  const [supplierDraft, setSupplierDraft] = useState<SupplierInput>(emptySupplier());
  const [editingSupplierId, setEditingSupplierId] = useState("");
  const [purchaseSupplierId, setPurchaseSupplierId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayString());
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLineDraft[]>([emptyLine()]);
  const [purchasePayment, setPurchasePayment] = useState("");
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
  const supplierRows = rows(suppliersQuery.data);
  const stockRows = rows(stockQuery.data);
  const purchaseRows = rows(purchasesQuery.data);
  const alertRows = rows(alertsQuery.data);

  function refresh() {
    void queryClient.invalidateQueries();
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
  }
  async function importCsv(file?: File) {
    if (!file) return;
    setFormError("");
    setSuccess("");
    try {
      const csv = await file.text();
      importMedicines.mutate({ data: { csv } }, {
        onSuccess: (result) => {
          const response = record(result);
          const count = number(response.imported);
          const errors = Array.isArray(response.errors) ? response.errors.length : 0;
          setSuccess(`${count} medicine rows imported${errors ? `; ${errors} row${errors === 1 ? "" : "s"} need review` : ""}.`);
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
    mutation.mutate((editingSupplierId ? { id: editingSupplierId, data: supplierDraft } : { data: supplierDraft }) as never, {
      onSuccess: () => { setSupplierDraft(emptySupplier()); setEditingSupplierId(""); setSuccess("Supplier saved."); refresh(); },
      onError: (error) => setFormError(errorMessage(error, "Supplier could not be saved.")),
    });
  }
  function editSupplier(supplier: ApiRow) {
    setEditingSupplierId(text(supplier._id));
    setSupplierDraft({
      name: text(supplier.name),
      contactPerson: text(supplier.contactPerson),
      phone: text(supplier.phone),
      gstin: text(supplier.gstin),
      drugLicence: text(supplier.drugLicence),
      address: text(supplier.address),
    });
    setTab("suppliers");
  }
  function updatePurchaseLine(index: number, patch: Partial<PurchaseLineDraft>) {
    setPurchaseLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  }
  function selectPurchaseMedicine(index: number, medicineId: string) {
    const medicine = medicineRows.find((item) => text(item._id) === medicineId);
    updatePurchaseLine(index, { medicineId, gstPercent: number(medicine?.gstPercent) });
  }
  function savePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setSuccess("");
    if (!purchaseSupplierId) return setFormError("Choose a supplier.");
    if (!invoiceNo.trim()) return setFormError("Enter the supplier invoice number.");
    if (purchaseLines.some((item) => !item.medicineId || !item.batchNo || !item.expiry)) return setFormError("Complete each medicine, batch number and expiry date.");
    const payments = Number(purchasePayment) > 0
      ? [{ mode: purchasePaymentMode, amountPaise: Math.round(Number(purchasePayment) * 100) }]
      : [];
    const data: PurchaseInput = {
      supplierId: purchaseSupplierId,
      invoiceNo: invoiceNo.trim(),
      date: purchaseDate,
      items: purchaseLines.map((item) => ({
        ...item,
        purchaseRatePaise: Math.round(item.purchaseRatePaise),
        mrpPaise: Math.round(item.mrpPaise),
        sellingPricePaise: Math.round(item.sellingPricePaise),
        discountPaise: Math.round(item.discountPaise),
      })),
      discountPaise: 0,
      payments,
    };
    createPurchase.mutate({ data }, {
      onSuccess: () => {
        setSuccess("Purchase recorded and stock updated.");
        setInvoiceNo("");
        setPurchaseLines([emptyLine()]);
        setPurchasePayment("");
        refresh();
      },
      onError: (error) => setFormError(errorMessage(error, "Purchase could not be saved.")),
    });
  }
  function adjust(batchId: string, quantity: number) {
    const quantityText = window.prompt(`Enter adjustment quantity to ${quantity > 0 ? "add" : "remove"}:`, String(Math.abs(quantity)));
    const amount = Number(quantityText);
    if (!Number.isInteger(amount) || amount <= 0) return;
    const reason = window.prompt("Enter the stock adjustment reason:");
    if (!reason?.trim()) return;
    adjustStock.mutate({ data: { batchId, quantityChange: quantity > 0 ? amount : -amount, reason: reason.trim() } }, {
      onSuccess: () => { setSuccess("Stock adjustment saved to the movement ledger."); refresh(); },
      onError: (error) => setFormError(errorMessage(error, "Stock could not be adjusted.")),
    });
  }
  function payPurchase(purchase: ApiRow) {
    const due = Math.max(0, number(purchase.totalPaise) - (Array.isArray(purchase.payments) ? (purchase.payments as ApiRow[]).reduce((sum, item) => sum + number(item.amountPaise), 0) : 0));
    const amount = Number(window.prompt(`Outstanding balance ${money(due)}. Enter payment in rupees:`));
    if (!Number.isFinite(amount) || amount <= 0) return;
    const mode = window.prompt("Payment mode: Cash, UPI, or Card", "UPI");
    if (!["Cash", "UPI", "Card"].includes(mode ?? "")) return;
    addPurchasePayment.mutate({ id: text(purchase._id), data: { payments: [{ mode: mode as "Cash" | "UPI" | "Card", amountPaise: Math.round(amount * 100) }] } }, {
      onSuccess: () => { setSuccess("Supplier payment recorded."); refresh(); },
      onError: (error) => setFormError(errorMessage(error, "Supplier payment could not be saved.")),
    });
  }
  function returnPurchaseLine(purchase: ApiRow, targetLine?: ApiRow) {
    const line = targetLine ?? (Array.isArray(purchase.items) ? record(purchase.items[0]) : {});
    const medicineId = text(line.medicineId);
    const batch = rows({ items: stockRows.flatMap((entry) => Array.isArray(entry.batches) ? entry.batches as ApiRow[] : []) })
      .find((entry) => text(entry.medicineId) === medicineId && text(entry.batchNo) === text(line.batchNo));
    if (!batch) return setFormError("The purchase batch was not found in current stock.");
    const quantity = Number(window.prompt("Enter quantity to return:", "1"));
    if (!Number.isInteger(quantity) || quantity <= 0) return;
    const reason = window.prompt("Enter the supplier return reason:");
    if (!reason?.trim()) return;
    returnPurchase.mutate({ id: text(purchase._id), data: { items: [{ batchId: text(batch._id), quantity }], reason: reason.trim() } }, {
      onSuccess: () => { setSuccess("Purchase return recorded and stock reduced."); refresh(); },
      onError: (error) => setFormError(errorMessage(error, "Purchase return could not be saved.")),
    });
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "inventory", label: "Inventory" }, { id: "medicines", label: "Medicine master" },
    { id: "suppliers", label: "Suppliers" }, { id: "purchases", label: "Purchases" }, { id: "alerts", label: "Alerts" },
  ];

  return pageFrame(
    <>
      <PageTitle eyebrow="Phase 4 · Pharmacy" title="Pharmacy & inventory" detail="Manage medicine records, supplier purchases, batches, stock alerts and a full movement ledger." action={<Button type="button" onClick={refresh}><RefreshCw size={15} />Refresh data</Button>} />
      <div className="mb-5 flex flex-wrap gap-2 border-b border-border pb-3">{tabs.map((item) => <button type="button" key={item.id} onClick={() => setTab(item.id)} className={`tab-button ${tab === item.id ? "tab-button-active" : ""}`}>{item.label}</button>)}</div>
      {formError && <div className="mb-4"><ErrorNotice error={formError} fallback="The request could not be completed." /></div>}
      {success && <div className="mb-4"><Notice type="success">{success}</Notice></div>}
      {tab === "inventory" && (
        <div className="space-y-5">
          <Panel title="Current stock" detail="Batches are sold by earliest expiry first. Expired batches are blocked at billing.">
            {stockQuery.isLoading ? <LoadingBlock /> : stockQuery.isError ? <ErrorNotice error={stockQuery.error} fallback="Inventory could not be loaded." /> : stockRows.length === 0 ? <EmptyState title="No medicine stock yet" detail="Add medicine records and record a supplier purchase." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Medicine</th><th>Batch / expiry</th><th>On hand</th><th>Reorder</th><th>Purchase / sale price</th><th>Actions</th></tr></thead><tbody>
              {stockRows.flatMap((entry) => {
                const medicine = record(entry.medicine);
                const batches = Array.isArray(entry.batches) ? entry.batches as ApiRow[] : [];
                return batches.length ? batches.map((batch) => <tr key={text(batch._id)}>
                  <td><strong>{text(medicine.name)}</strong> <DemoTag value={medicine.isDemo} /><div className="text-[10px] text-muted-foreground">{text(medicine.genericName)} · {text(medicine.category)}</div></td>
                  <td>{text(batch.batchNo)}<div className="text-[10px] text-muted-foreground">Expiry {displayDate(batch.expiry)}</div></td>
                  <td className={number(batch.quantity) <= number(medicine.reorderLevel) ? "font-bold text-destructive" : "font-semibold"}>{number(batch.quantity)} {text(medicine.unit)}</td>
                  <td>{number(medicine.reorderLevel)}</td><td>{money(number(batch.purchaseRatePaise))} / {money(number(batch.sellingPricePaise))}</td>
                  <td><div className="flex gap-1"><Button type="button" onClick={() => adjust(text(batch._id), 1)}>Adjust</Button><Button type="button" onClick={() => { setSelectedLedgerId(text(medicine._id)); setTab("inventory"); }}>Ledger</Button></div></td>
                </tr>) : [<tr key={text(medicine._id)}><td><strong>{text(medicine.name)}</strong> <DemoTag value={medicine.isDemo} /></td><td>No batches</td><td className="font-bold text-destructive">0</td><td>{number(medicine.reorderLevel)}</td><td>—</td><td><Button type="button" onClick={() => editMedicine(medicine)}>Edit medicine</Button></td></tr>];
              })}
            </tbody></table></div>}
          </Panel>
          {selectedLedgerId && <Panel title="Stock movement ledger" detail="Every receipt, sale, return and adjustment is recorded." action={<Button type="button" onClick={() => setSelectedLedgerId("")}>Close</Button>}>
            {ledgerQuery.isLoading ? <LoadingBlock /> : rows(ledgerQuery.data).length === 0 ? <EmptyState title="No stock movements" detail="Transactions appear here as inventory changes." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Batch</th><th>Movement</th><th>Quantity</th><th>Reason</th></tr></thead><tbody>{rows(ledgerQuery.data).map((movement) => <tr key={text(movement._id)}><td>{displayDate(text(movement.createdAt).slice(0, 10))}</td><td>{text(record(movement.batchId).batchNo)}</td><td>{text(movement.type)}</td><td className={number(movement.quantityChange) < 0 ? "text-destructive" : "text-primary"}>{number(movement.quantityChange) > 0 ? "+" : ""}{number(movement.quantityChange)}</td><td>{text(movement.reason) || "—"}</td></tr>)}</tbody></table></div>}
          </Panel>}
        </div>
      )}
      {tab === "medicines" && (
        <div className="grid items-start gap-5 xl:grid-cols-[.78fr_1.22fr]">
          <Panel title={editingMedicineId ? "Edit medicine" : "Add medicine"} detail="Medicine names and pack sizes are used across stock, prescriptions and bills.">
            <form onSubmit={saveMedicine} className="space-y-3">
              <Field label="Medicine name"><input className="input-control" required value={medicineDraft.name} onChange={(event) => setMedicineDraft((current) => ({ ...current, name: event.target.value }))} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Generic name"><input className="input-control" value={medicineDraft.genericName} onChange={(event) => setMedicineDraft((current) => ({ ...current, genericName: event.target.value }))} /></Field>
                <Field label="Manufacturer"><input className="input-control" value={medicineDraft.manufacturer} onChange={(event) => setMedicineDraft((current) => ({ ...current, manufacturer: event.target.value }))} /></Field>
                <Field label="Category"><Select value={medicineDraft.category} onChange={(value) => setMedicineDraft((current) => ({ ...current, category: value as MedicineInput["category"] }))}>{["tablet", "capsule", "cream", "lotion", "serum", "shampoo", "injection", "other"].map((value) => <option key={value}>{value}</option>)}</Select></Field>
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
          </Panel>
          <Panel title="Medicine master" detail="Inactive medicines remain in historical records and are hidden from new prescriptions by default.">
            {medicinesQuery.isLoading ? <LoadingBlock /> : medicineRows.length === 0 ? <EmptyState title="No medicines yet" detail="Add one above or import a CSV list." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Medicine</th><th>Category</th><th>Stock</th><th>Tax / schedule</th><th>Status</th><th></th></tr></thead><tbody>{medicineRows.map((medicine) => <tr key={text(medicine._id)}><td><strong>{text(medicine.name)}</strong> <DemoTag value={medicine.isDemo} /><div className="text-[10px] text-muted-foreground">{text(medicine.genericName)} · {text(medicine.manufacturer)}</div></td><td>{text(medicine.category)} · {text(medicine.unit)}</td><td>{number(medicine.stockQuantity)}</td><td>{number(medicine.gstPercent)}% · {text(medicine.schedule)}</td><td><StatusPill value={medicine.active === false ? "Inactive" : "Active"} /></td><td><Button type="button" onClick={() => editMedicine(medicine)}>Edit</Button></td></tr>)}</tbody></table></div>}
          </Panel>
        </div>
      )}
      {tab === "suppliers" && (
        <div className="grid items-start gap-5 xl:grid-cols-[.78fr_1.22fr]">
          <Panel title={editingSupplierId ? "Edit supplier" : "Add supplier"} detail="Supplier balances are calculated from purchases, payments and returns.">
            <form onSubmit={saveSupplier} className="space-y-3">
              <Field label="Supplier name"><input className="input-control" required value={supplierDraft.name} onChange={(event) => setSupplierDraft((current) => ({ ...current, name: event.target.value }))} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Contact person"><input className="input-control" value={supplierDraft.contactPerson} onChange={(event) => setSupplierDraft((current) => ({ ...current, contactPerson: event.target.value }))} /></Field>
                <Field label="Phone"><input className="input-control" value={supplierDraft.phone} onChange={(event) => setSupplierDraft((current) => ({ ...current, phone: event.target.value }))} /></Field>
                <Field label="GSTIN"><input className="input-control" value={supplierDraft.gstin} onChange={(event) => setSupplierDraft((current) => ({ ...current, gstin: event.target.value.toUpperCase() }))} /></Field>
                <Field label="Drug licence"><input className="input-control" value={supplierDraft.drugLicence} onChange={(event) => setSupplierDraft((current) => ({ ...current, drugLicence: event.target.value }))} /></Field>
              </div>
              <Field label="Address"><textarea className="input-control min-h-[72px] resize-y py-3" value={supplierDraft.address} onChange={(event) => setSupplierDraft((current) => ({ ...current, address: event.target.value }))} /></Field>
              <div className="flex gap-2"><Button type="submit" variant="primary" disabled={createSupplier.isPending || updateSupplier.isPending}><Truck size={15} />{editingSupplierId ? "Save supplier" : "Add supplier"}</Button>{editingSupplierId && <Button type="button" onClick={() => { setEditingSupplierId(""); setSupplierDraft(emptySupplier()); }}>Cancel</Button>}</div>
            </form>
          </Panel>
          <Panel title="Supplier directory" detail="Outstanding amounts include recorded purchase returns.">
            {suppliersQuery.isLoading ? <LoadingBlock /> : supplierRows.length === 0 ? <EmptyState title="No suppliers yet" detail="Add a supplier before entering a pharmacy purchase." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Supplier</th><th>Contact</th><th>GSTIN</th><th>Outstanding</th><th></th></tr></thead><tbody>{supplierRows.map((supplier) => <tr key={text(supplier._id)}><td><strong>{text(supplier.name)}</strong> <DemoTag value={supplier.isDemo} /></td><td>{text(supplier.contactPerson)}<div className="text-[10px] text-muted-foreground">{text(supplier.phone)}</div></td><td>{text(supplier.gstin) || "—"}</td><td className="font-semibold">{money(number(supplier.outstandingPaise))}</td><td><Button type="button" onClick={() => editSupplier(supplier)}>Edit</Button></td></tr>)}</tbody></table></div>}
          </Panel>
        </div>
      )}
      {tab === "purchases" && (
        <div className="space-y-5">
          <Panel title="Record supplier purchase" detail="Saving a purchase creates or updates batches, records stock movement and calculates GST.">
            <form onSubmit={savePurchase} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Supplier"><Select value={purchaseSupplierId} onChange={setPurchaseSupplierId}><option value="">Choose supplier</option>{supplierRows.map((supplier) => <option key={text(supplier._id)} value={text(supplier._id)}>{text(supplier.name)}</option>)}</Select></Field>
                <Field label="Supplier invoice number"><input className="input-control" value={invoiceNo} onChange={(event) => setInvoiceNo(event.target.value)} required /></Field>
                <Field label="Purchase date"><input className="input-control" type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></Field>
              </div>
              {purchaseLines.map((line, index) => <div key={index} className="rounded-xl border border-border bg-[#fbfaf7] p-4">
                <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  <Field label="Medicine"><Select value={line.medicineId} onChange={(value) => selectPurchaseMedicine(index, value)}><option value="">Choose medicine</option>{medicineRows.map((medicine) => <option key={text(medicine._id)} value={text(medicine._id)}>{text(medicine.name)}</option>)}</Select></Field>
                  <Field label="Batch number"><input className="input-control" value={line.batchNo} onChange={(event) => updatePurchaseLine(index, { batchNo: event.target.value })} /></Field>
                  <Field label="Expiry date"><input className="input-control" type="date" value={line.expiry} onChange={(event) => updatePurchaseLine(index, { expiry: event.target.value })} /></Field>
                  <Field label="Quantity"><input className="input-control" type="number" min="1" value={line.quantity} onChange={(event) => updatePurchaseLine(index, { quantity: Number(event.target.value) })} /></Field>
                  <Field label="Free quantity"><input className="input-control" type="number" min="0" value={line.freeQuantity} onChange={(event) => updatePurchaseLine(index, { freeQuantity: Number(event.target.value) })} /></Field>
                  <Field label="Purchase rate (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.purchaseRatePaise / 100} onChange={(event) => updatePurchaseLine(index, { purchaseRatePaise: Math.round(Number(event.target.value) * 100) })} /></Field>
                  <Field label="MRP (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.mrpPaise / 100} onChange={(event) => updatePurchaseLine(index, { mrpPaise: Math.round(Number(event.target.value) * 100) })} /></Field>
                  <Field label="Selling price (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.sellingPricePaise / 100} onChange={(event) => updatePurchaseLine(index, { sellingPricePaise: Math.round(Number(event.target.value) * 100) })} /></Field>
                  <Field label="Line discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.discountPaise / 100} onChange={(event) => updatePurchaseLine(index, { discountPaise: Math.round(Number(event.target.value) * 100) })} /></Field>
                  <Field label="GST %"><input className="input-control" type="number" min="0" max="100" value={line.gstPercent} onChange={(event) => updatePurchaseLine(index, { gstPercent: Number(event.target.value) })} /></Field>
                </div>
                {purchaseLines.length > 1 && <button type="button" className="mt-2 text-[11px] font-semibold text-destructive" onClick={() => setPurchaseLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>Remove row</button>}
              </div>)}
              <Button type="button" onClick={() => setPurchaseLines((current) => [...current, emptyLine()])}><Plus size={14} />Add purchase row</Button>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Payment received now (₹)"><input className="input-control" type="number" min="0" step="0.01" value={purchasePayment} onChange={(event) => setPurchasePayment(event.target.value)} placeholder="Optional" /></Field>
                <Field label="Payment mode"><Select value={purchasePaymentMode} onChange={(value) => setPurchasePaymentMode(value as "Cash" | "UPI" | "Card")}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
              </div>
              <Button type="submit" variant="primary" disabled={createPurchase.isPending}><PackagePlus size={15} />Save purchase and update stock</Button>
            </form>
          </Panel>
          <Panel title="Purchase register" detail="Supplier payments and returns update outstanding balances without deleting invoices.">
            {purchaseRows.length === 0 ? <EmptyState title="No purchases yet" detail="Record the first supplier invoice above." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Date / invoice</th><th>Supplier</th><th>Items</th><th>Total</th><th>Paid / status</th><th>Actions</th></tr></thead><tbody>{purchaseRows.map((purchase) => {
              const supplier = record(purchase.supplierId);
              return <tr key={text(purchase._id)}><td>{displayDate(purchase.date)}<div className="text-[10px] text-muted-foreground">{text(purchase.invoiceNo)}</div></td><td>{text(supplier.name)} <DemoTag value={purchase.isDemo || supplier.isDemo} /></td><td>{Array.isArray(purchase.items) ? purchase.items.length : 0}</td><td>{money(number(purchase.totalPaise))}</td><td><StatusPill value={text(purchase.status)} /><div className="mt-1 text-[10px] text-muted-foreground">{Array.isArray(purchase.payments) ? money((purchase.payments as ApiRow[]).reduce((sum, payment) => sum + number(payment.amountPaise), 0)) : money(0)}</div></td><td><div className="flex flex-col items-start gap-1"><Button type="button" onClick={() => payPurchase(purchase)}>Record payment</Button>{Array.isArray(purchase.items) && (purchase.items as ApiRow[]).map((line, index) => <Button key={index} type="button" onClick={() => returnPurchaseLine(purchase, line)}>Return {text(line.batchNo, "batch")}</Button>)}</div></td></tr>;
            })}</tbody></table></div>}
          </Panel>
        </div>
      )}
      {tab === "alerts" && (
        <Panel title="Stock and expiry alerts" detail="Review low stock, out-of-stock medicines and batches nearing expiry.">
          {alertsQuery.isLoading ? <LoadingBlock /> : alertRows.length === 0 ? <EmptyState title="No current alerts" detail="Stock and expiry alerts will appear here." /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Alert</th><th>Medicine</th><th>Batch</th><th>Expiry / quantity</th><th></th></tr></thead><tbody>{alertRows.map((alert, index) => {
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


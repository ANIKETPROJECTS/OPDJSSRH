import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCreateBill, useGetStock, useListBills, useListMedicines, type BillInput } from "@workspace/api-client-react";
import { Button, ErrorNotice, Field, Notice, Select, money, number, record, rows, text, todayString, type ApiRow } from "./clinic-ui";

type Item = { medicineId: string | null; medicineName: string; quantity: number };

export function PrescriptionBilling({ patientId, prescriptionId, items, settings, serviceIds }: {
  patientId: string;
  prescriptionId: string;
  items: Item[];
  settings: ApiRow;
  serviceIds: string[];
}) {
  const queryClient = useQueryClient();
  const [includeMedicines, setIncludeMedicines] = useState(true);
  const [paymentMode, setPaymentMode] = useState<"Cash" | "UPI" | "Card">("Cash");
  const [payment, setPayment] = useState("");
  const [error, setError] = useState("");
  const [created, setCreated] = useState<ApiRow | null>(null);
  const billsQuery = useListBills({ patientId }, { query: { enabled: Boolean(patientId && prescriptionId) } });
  const medicinesQuery = useListMedicines({});
  const stockQuery = useGetStock();
  const createBill = useCreateBill();
  const services = Array.isArray(settings.services) ? settings.services.map(record).filter((service) => service.active !== false) : [];
  const medicineRows = rows(medicinesQuery.data);
  const batches = useMemo(() => rows(stockQuery.data).flatMap((entry) => Array.isArray(entry.batches) ? entry.batches.map(record) : []), [stockQuery.data]);
  const existing = rows(billsQuery.data).find((bill) => text(bill.prescriptionId) === prescriptionId && bill.status !== "Cancelled" && bill.status !== "Returned");
  const bill = created && text(created.prescriptionId) === prescriptionId ? created : existing;
  const prescribed = items.filter((item) => item.medicineName.trim());
  const missingCatalog = prescribed.filter((item) => !item.medicineId);
  const billable = prescribed.filter((item) => item.medicineId);
  const selectedServices = services.filter((service) => serviceIds.includes(text(service.id)));
  const estimates = billable.map((item) => {
    const medicine = medicineRows.find((row) => text(row._id) === item.medicineId);
    const batch = batches.filter((row) => text(row.medicineId) === item.medicineId && text(row.expiry) >= todayString() && number(row.quantity) >= item.quantity).sort((a, b) => text(a.expiry).localeCompare(text(b.expiry)))[0];
    const base = number(batch?.sellingPricePaise) * item.quantity;
    return { item, batch, total: base + Math.round(base * number(medicine?.gstPercent) / 100) };
  });
  const serviceTotal = selectedServices.reduce((sum, service) => {
    const base = number(service.feePaise);
    return sum + base + Math.round(base * number(service.gstPercent) / 100);
  }, 0);
  const total = serviceTotal + (includeMedicines ? estimates.reduce((sum, entry) => sum + entry.total, 0) : 0);

  function issueInvoice() {
    setError("");
    if (!prescriptionId || !patientId) return setError("Save the prescription before creating an invoice.");
    if (bill) return setError("An active invoice already exists for this prescription.");
    if (selectedServices.length !== serviceIds.length) return setError("A selected service is no longer active. Update and save the prescription before billing.");
    if (includeMedicines && missingCatalog.length) return setError("Select a catalog medicine for each item, or exclude medicines from this invoice.");
    if (includeMedicines && estimates.some((entry) => !entry.batch)) return setError("There is not enough unexpired stock in a single batch for one or more medicines.");
    const lines: BillInput["lines"] = [
      ...selectedServices.map((service) => ({ type: "service" as const, serviceId: text(service.id), quantity: 1, discountPaise: 0 })),
      ...(includeMedicines ? billable.map((item) => ({ type: "medicine" as const, medicineId: item.medicineId, quantity: item.quantity, discountPaise: 0 })) : []),
    ];
    if (!lines.length) return setError("Choose a clinic service or add stocked medicines.");
    const amount = Number(payment || 0);
    if (!Number.isFinite(amount) || amount < 0) return setError("Enter a valid payment amount.");
    const data: BillInput = { patientId, prescriptionId, walkInName: "", lines, discountPaise: 0, payments: amount > 0 ? [{ mode: paymentMode, amountPaise: Math.round(amount * 100) }] : [] };
    createBill.mutate({ data }, {
      onSuccess: (result) => {
        setCreated(record(result));
        setPayment("");
        void queryClient.invalidateQueries();
      },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Invoice could not be created."),
    });
  }

  return <section className="mt-8 border-t pt-6" aria-labelledby="prescription-billing-title">
    <h3 id="prescription-billing-title" className="text-lg font-semibold">Billing</h3>
    <p className="mt-1 text-sm text-muted-foreground">Prices are taken from clinic services and available medicine batches. Confirming an invoice deducts medicine stock.</p>
    {!prescriptionId && <p className="mt-3 text-sm">Save the current prescription to enable invoicing.</p>}
    {bill && <div className="mt-4"><Notice type="success">Invoice {text(bill.invoiceNo)} created · {money(number(bill.totalPaise))} · {text(bill.status)}. Find the invoice in Billing.</Notice></div>}
    <div className="mt-4 grid gap-4 md:grid-cols-3">
      <Field label="Payment method"><Select value={paymentMode} onChange={(value) => setPaymentMode(value as typeof paymentMode)}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
      <Field label="Payment received (₹)"><input className="input-control" type="number" min="0" step="0.01" value={payment} onChange={(event) => setPayment(event.target.value)} placeholder="Leave blank for unpaid" /></Field>
    </div>
    {selectedServices.length > 0 && <div className="mt-4 space-y-2"><h4 className="text-sm font-semibold">Selected services</h4>{selectedServices.map((service) => <div key={text(service.id)} className="flex justify-between gap-3 border-b py-2 text-sm"><span>{text(service.name)}</span><span>{money(number(service.feePaise) + Math.round(number(service.feePaise) * number(service.gstPercent) / 100))}</span></div>)}</div>}
    {selectedServices.length !== serviceIds.length && <p className="mt-3 text-sm text-amber-700">A selected service is no longer available. Update the prescription before billing.</p>}
    <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={includeMedicines} onChange={(event) => setIncludeMedicines(event.target.checked)} /> Include prescribed medicines in invoice</label>
    {includeMedicines && <div className="mt-3 space-y-2">{estimates.map(({ item, batch, total: lineTotal }, index) => <div key={index} className="flex justify-between gap-3 border-b py-2 text-sm"><span>{item.medicineName} · Qty {item.quantity}</span><span>{batch ? money(lineTotal) : "No suitable stock"}</span></div>)}{missingCatalog.length > 0 && <p className="text-sm text-amber-700">Free-text medicines cannot be billed until selected from the medicine catalog.</p>}</div>}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4"><div><span className="text-sm text-muted-foreground">Estimated total including GST</span><p className="text-xl font-semibold">{money(total)}</p><p className="text-xs text-muted-foreground">The server verifies prices, tax and stock when the invoice is created.</p></div><Button type="button" variant="primary" onClick={issueInvoice} disabled={!prescriptionId || Boolean(bill) || billsQuery.isLoading || billsQuery.isError || medicinesQuery.isLoading || medicinesQuery.isError || stockQuery.isLoading || stockQuery.isError || createBill.isPending}>Confirm and create invoice</Button></div>
    {billsQuery.isError && <ErrorNotice error={billsQuery.error} fallback="Existing invoices could not be checked." />}
    {stockQuery.isError && <ErrorNotice error={stockQuery.error} fallback="Medicine stock could not be loaded." />}
    {medicinesQuery.isError && <ErrorNotice error={medicinesQuery.error} fallback="Medicine prices could not be loaded." />}
    {error && <ErrorNotice error={error} fallback="Invoice could not be created." />}
  </section>;
}

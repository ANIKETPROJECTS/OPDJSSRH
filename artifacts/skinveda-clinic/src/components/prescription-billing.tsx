import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetStockQueryKey, getListBillsQueryKey, getListMedicinesQueryKey, useAddBillPayment, useCreateBill, useGetStock, useListBills, useListMedicines, useUpdateBillMedicineProvided, type BillInput } from "@workspace/api-client-react";
import { Button, ErrorNotice, Field, Notice, Select, money, number, record, rows, text, todayString, type ApiRow } from "./clinic-ui";

type Item = { medicineId: string | null; medicineName: string; quantity: number };

export function PrescriptionBilling({ patientId, prescriptionId, items, settings, serviceIds, mode = "doctor" }: {
  patientId: string;
  prescriptionId: string;
  items: Item[];
  settings: ApiRow;
  serviceIds: string[];
  mode?: "doctor" | "receptionist";
}) {
  const queryClient = useQueryClient();
  const [includeMedicines, setIncludeMedicines] = useState(true);
  const [paymentMode, setPaymentMode] = useState<"Cash" | "UPI" | "Card">("Cash");
  const [payment, setPayment] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(todayString());
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<ApiRow | null>(null);
  const billsQuery = useListBills({ patientId }, { query: { enabled: Boolean(patientId && prescriptionId), queryKey: getListBillsQueryKey({ patientId }), refetchInterval: 30_000, refetchOnWindowFocus: true } });
  const medicinesQuery = useListMedicines({}, { query: { queryKey: getListMedicinesQueryKey({}), refetchInterval: 30_000, refetchOnWindowFocus: true } });
  const stockQuery = useGetStock({ query: { queryKey: getGetStockQueryKey(), refetchInterval: 30_000, refetchOnWindowFocus: true } });
  const createBill = useCreateBill();
  const addPayment = useAddBillPayment();
  const updateMedicineProvided = useUpdateBillMedicineProvided();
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
    const medicineBatches = batches
      .filter((row) => text(row.medicineId) === item.medicineId && text(row.expiry) >= todayString())
      .sort((a, b) => text(a.expiry).localeCompare(text(b.expiry)));
    const availableQuantity = medicineBatches.reduce((sum, row) => sum + Math.max(0, number(row.quantity)), 0);
    const batch = medicineBatches.find((row) => number(row.quantity) >= item.quantity);
    const base = number(batch?.sellingPricePaise) * item.quantity;
    return { item, batch, availableQuantity, total: base + Math.round(base * number(medicine?.gstPercent) / 100) };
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
    if (mode === "receptionist" && missingCatalog.length) return setError("Ask the doctor to select a pharmacy medicine for every prescribed item before invoicing.");
    if (includeMedicines && missingCatalog.length) return setError("Select a catalog medicine for each item, or exclude medicines from this invoice.");
    if (includeMedicines && estimates.some((entry) => !entry.batch)) return setError("There is not enough unexpired stock in a single batch for one or more medicines.");
    const lines: BillInput["lines"] = [
      ...selectedServices.map((service) => ({ type: "service" as const, serviceId: text(service.id), quantity: 1, discountPaise: 0 })),
      ...(includeMedicines ? billable.map((item) => ({ type: "medicine" as const, medicineId: item.medicineId, quantity: item.quantity, discountPaise: 0 })) : []),
    ];
    if (!lines.length) return setError("Choose a clinic service or add stocked medicines.");
     const amount = mode === "doctor" ? Number(payment || 0) : 0;
    if (!Number.isFinite(amount) || amount < 0) return setError("Enter a valid payment amount.");
     if (amount > 0 && !paymentDate) return setError("Choose the payment date.");
     const data: BillInput = { patientId, prescriptionId, walkInName: "", lines, discountPaise: 0, payments: amount > 0 ? [{ mode: paymentMode, amountPaise: Math.round(amount * 100), paidAt: paymentDate }] : [] };
    createBill.mutate({ data }, {
      onSuccess: (result) => {
        setCreated(record(result));
        setPayment("");
        void queryClient.invalidateQueries();
      },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Invoice could not be created."),
    });
  }

  function recordPayment() {
    if (!bill || !text(bill._id)) return setError("The invoice could not be found.");
    const duePaise = number(bill.duePaise);
    if (duePaise <= 0) return setPaymentDialogOpen(false);
    const amountInPaise = Number(paymentAmount) * 100;
    const amountPaise = Math.round(amountInPaise);
    if (!Number.isFinite(amountInPaise) || amountPaise <= 0 || !Number.isSafeInteger(amountPaise) || Math.abs(amountInPaise - amountPaise) > 0.0001) {
      return setError("Enter a payment amount with up to two decimal places.");
    }
    if (amountPaise > duePaise) return setError("Payment cannot exceed the outstanding balance.");
    if (!paymentDate) return setError("Choose the payment date.");
    setError("");
    addPayment.mutate({ id: text(bill._id), data: { payments: [{ mode: paymentMode, amountPaise, paidAt: paymentDate }] } }, {
      onSuccess: (result) => {
        setCreated(record(result));
        setPaymentDialogOpen(false);
        void queryClient.invalidateQueries();
      },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Payment could not be recorded."),
    });
  }

  function setMedicinesProvided(provided: boolean) {
    if (!bill || !text(bill._id)) return;
    setError("");
    updateMedicineProvided.mutate({ id: text(bill._id), data: { provided } }, {
      onSuccess: (result) => {
        setCreated(record(result));
        void queryClient.invalidateQueries();
      },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Medicine status could not be updated."),
    });
  }

  const hasMedicineLines = Array.isArray(bill?.lines) && bill.lines.some((line) => text(record(line).type) === "medicine");
  const currentDuePaise = number(bill?.duePaise);
  const enteredPaymentPaise = Math.round(Number(paymentAmount) * 100);
  const remainingAfterPaymentPaise = Math.max(0, currentDuePaise - (Number.isFinite(enteredPaymentPaise) ? enteredPaymentPaise : 0));

  return <section className="mt-8 border-t pt-6" aria-labelledby="prescription-billing-title">
    <h3 id="prescription-billing-title" className="text-lg font-semibold">Billing</h3>
    <p className="mt-1 text-sm text-muted-foreground">Prices are taken from clinic services and available medicine batches. Confirming an invoice deducts medicine stock.</p>
    {!prescriptionId && <p className="mt-3 text-sm">Save the current prescription to enable invoicing.</p>}
    {bill && mode === "receptionist" && <div className="mt-4 grid gap-3 rounded-lg border border-[#dfe8e0] bg-[#f8faf7] p-4 sm:grid-cols-2" data-testid="panel-reception-checkout-status">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Payment status</p>
        <p className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${text(bill.status) === "Paid" ? "bg-[#eaf4ec] text-[#2d6b45]" : "bg-[#fbf2df] text-[#87651b]"}`} data-testid="status-prescription-payment">{text(bill.status, "Due")}</p>
        <p className="mt-1 text-xs text-muted-foreground">{money(number(bill.paidPaise))} paid · {money(number(bill.duePaise))} outstanding</p>
      </div>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Medicine handoff</p>
        <p className="mt-1 text-sm font-semibold text-[#30483d]" data-testid="status-prescription-medicines">{hasMedicineLines ? bill.medicinesProvided ? "Provided" : "Pending" : "No medicines on this invoice"}</p>
        {hasMedicineLines && <p className="mt-1 text-xs text-muted-foreground">Mark as provided after handing the medicines to the patient.</p>}
      </div>
      <p className="border-t border-[#e5ebe5] pt-2 text-xs text-muted-foreground sm:col-span-2">Invoice {text(bill.invoiceNo)} · Total {money(number(bill.totalPaise))}</p>
    </div>}
    {bill && mode !== "receptionist" && <div className="mt-4"><Notice type="success">Invoice {text(bill.invoiceNo)} · {money(number(bill.totalPaise))} · {text(bill.status)}{number(bill.duePaise) > 0 ? ` · Balance ${money(number(bill.duePaise))}` : ""}</Notice></div>}
    {mode === "doctor" && <div className="mt-4 grid gap-4 md:grid-cols-3">
      <Field label="Payment method"><Select value={paymentMode} onChange={(value) => setPaymentMode(value as typeof paymentMode)}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
      <Field label="Payment received (₹)"><input className="input-control" type="number" min="0" step="0.01" value={payment} onChange={(event) => setPayment(event.target.value)} placeholder="Leave blank for unpaid" /></Field>
      <Field label="Payment date"><input className="input-control" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></Field>
    </div>}
    {bill && Array.isArray(bill.lines) ? <div className="mt-4 space-y-2"><h4 className="text-sm font-semibold">Invoice items</h4>{bill.lines.map((value, index) => { const line = record(value); return <div key={index} className="flex justify-between gap-3 border-b py-2 text-sm"><span>{text(line.name)} · Qty {number(line.quantity)}</span><span>{money(number(line.totalPaise))}</span></div>; })}</div> : <>
      {selectedServices.length > 0 && <div className="mt-4 space-y-2"><h4 className="text-sm font-semibold">Selected services</h4>{selectedServices.map((service) => <div key={text(service.id)} className="flex justify-between gap-3 border-b py-2 text-sm"><span>{text(service.name)}</span><span>{money(number(service.feePaise) + Math.round(number(service.feePaise) * number(service.gstPercent) / 100))}</span></div>)}</div>}
      {selectedServices.length !== serviceIds.length && <p className="mt-3 text-sm text-amber-700">A selected service is no longer available. Update the prescription before billing.</p>}
      {mode === "doctor" && <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={includeMedicines} onChange={(event) => setIncludeMedicines(event.target.checked)} /> Include prescribed medicines in invoice</label>}
      {includeMedicines && <div className="mt-3 space-y-2">{estimates.map(({ item, batch, availableQuantity }, index) => <div key={index} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm" data-testid={`stock-estimate-${item.medicineId ?? index}`}><span>{item.medicineName} · Qty {item.quantity}</span><span className={batch ? "text-right" : "text-right text-amber-700"}>{batch ? `${availableQuantity} available` : availableQuantity === 0 ? "0 available · no unexpired stock" : availableQuantity < item.quantity ? `${availableQuantity} available · ${item.quantity} required` : `${availableQuantity} available across batches · no single batch has ${item.quantity}`}</span></div>)}{missingCatalog.length > 0 && <p className="text-sm text-amber-700">Free-text medicines cannot be billed until selected from the medicine catalog.</p>}</div>}
    </>}
      {mode === "receptionist" && !bill && prescriptionId && billsQuery.isSuccess && <div className="mt-4 rounded-lg border border-[#dce8df] bg-[#f5f8f4] px-4 py-3" role="status" data-testid="status-reception-invoice-next-step">
        <p className="text-sm font-semibold text-[#30483d]">Next: create the invoice</p>
        <p className="mt-1 text-xs leading-5 text-[#63746b]">After the invoice is created, payment status and the medicine-provided checkbox will appear here. The doctor’s prescription above stays read-only.</p>
      </div>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4"><div><span className="text-sm text-muted-foreground">{bill ? "Invoice total" : "Estimated total including GST"}</span><p className="text-xl font-semibold">{money(bill ? number(bill.totalPaise) : total)}</p><p className="text-xs text-muted-foreground">{bill ? `${money(number(bill.paidPaise))} paid · ${money(number(bill.duePaise))} outstanding` : "The server verifies prices, tax and stock when the invoice is created."}</p></div>{!bill && <Button type="button" variant="primary" data-testid="button-create-prescription-invoice" onClick={issueInvoice} disabled={!prescriptionId || billsQuery.isLoading || billsQuery.isError || medicinesQuery.isLoading || medicinesQuery.isError || stockQuery.isLoading || stockQuery.isError || createBill.isPending}>Create invoice</Button>}</div>
     {mode === "receptionist" && bill && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-[#f8faf7] p-4">
       <div className="flex flex-wrap items-center gap-4">
           {number(bill.duePaise) > 0 && <Button type="button" variant="primary" data-testid="button-open-prescription-payment" onClick={() => { setError(""); setPaymentAmount((number(bill.duePaise) / 100).toFixed(2)); setPaymentDate(todayString()); setPaymentDialogOpen(true); }}>Record payment</Button>}
          {hasMedicineLines && <label className="flex items-center gap-2 text-sm font-medium"><input data-testid="checkbox-medicines-provided" type="checkbox" checked={Boolean(bill.medicinesProvided)} onChange={(event) => setMedicinesProvided(event.target.checked)} disabled={updateMedicineProvided.isPending} /> Mark all invoiced medicines as provided</label>}
       </div>
       {hasMedicineLines && Boolean(bill.medicinesProvided) && <span className="text-xs text-muted-foreground">Marked provided {bill.medicinesProvidedAt ? `on ${text(bill.medicinesProvidedAt).slice(0, 10)}` : ""}</span>}
     </div>}
     {mode === "receptionist" && paymentDialogOpen && bill && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentDialogOpen(false); }}>
       <section className="w-full max-w-md rounded-xl border border-border bg-white p-5 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="prescription-payment-title">
         <h4 id="prescription-payment-title" className="text-lg font-semibold">Record payment</h4>
         <p className="mt-1 text-sm text-muted-foreground">Outstanding balance: {money(number(bill.duePaise))}</p>
         <div className="mt-4 grid gap-3">
           <Field label="Payment amount (₹)"><input data-testid="input-prescription-payment-amount" className="input-control" type="number" min="0.01" step="0.01" max={(number(bill.duePaise) / 100).toFixed(2)} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></Field>
           <p className="text-xs text-muted-foreground">Enter any amount up to the balance to record a partial payment. Remaining after this payment: {money(remainingAfterPaymentPaise)}.</p>
           <Field label="Payment date"><input data-testid="input-prescription-payment-date" className="input-control" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></Field>
           <Field label="Payment mode"><Select value={paymentMode} onChange={(value) => setPaymentMode(value as typeof paymentMode)}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
         </div>
         <div className="mt-5 flex justify-end gap-2"><Button type="button" data-testid="button-cancel-prescription-payment" onClick={() => setPaymentDialogOpen(false)}>Cancel</Button><Button type="button" variant="primary" data-testid="button-confirm-prescription-payment" onClick={recordPayment} disabled={addPayment.isPending || number(bill.duePaise) <= 0}>{addPayment.isPending ? "Saving…" : enteredPaymentPaise === number(bill.duePaise) ? "Confirm full payment" : "Record partial payment"}</Button></div>
       </section>
     </div>}
    {billsQuery.isError && <ErrorNotice error={billsQuery.error} fallback="Existing invoices could not be checked." />}
    {stockQuery.isError && <ErrorNotice error={stockQuery.error} fallback="Medicine stock could not be loaded." />}
    {medicinesQuery.isError && <ErrorNotice error={medicinesQuery.error} fallback="Medicine prices could not be loaded." />}
    {error && <ErrorNotice error={error} fallback="Invoice could not be created." />}
  </section>;
}

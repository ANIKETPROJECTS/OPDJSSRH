import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAddBillPayment,
  useCancelBill,
  useCreateBill,
  useExportClinicData,
  useGetClinicSettings,
  useGetReport,
  useGetStock,
  useListBills,
  useListMedicines,
  useListPatients,
  useListPrescriptions,
  useReturnBill,
  type BillInput,
  type GetReportParams,
} from "@workspace/api-client-react";
import { Download, FileText, Plus, Printer, ReceiptText, RotateCcw } from "lucide-react";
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
  return <div className="mx-auto max-w-[1250px] px-5 pb-12 pt-8 md:px-9 md:pt-10">{children}</div>;
}

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadCsv(data: unknown, fileName: string) {
  const result = record(data);
  const items = Array.isArray(result.items) ? result.items.map((value) => record(value)) : [];
  const headers = [...new Set(items.flatMap((item) => Object.keys(item).filter((key) => typeof item[key] !== "object")))];
  const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = [headers.map(quote).join(","), ...items.map((item) => headers.map((header) => quote(item[header])).join(","))].join("\r\n");
  downloadFile(fileName, csv, "text/csv;charset=utf-8");
}

export function BillingPage() {
  const queryClient = useQueryClient();
  const [patientId, setPatientId] = useState("");
  const [walkInName, setWalkInName] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const [payments, setPayments] = useState<PaymentDraft[]>([blankPayment()]);
  const [billDiscount, setBillDiscount] = useState("");
  const [selectedBill, setSelectedBill] = useState<ApiRow | null>(null);
  const [prescriptionId, setPrescriptionId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [billRange, setBillRange] = useState({ from: todayString(), to: todayString() });
  const patientsQuery = useListPatients({});
  const prescriptionsQuery = useListPrescriptions({});
  const medicinesQuery = useListMedicines({});
  const stockQuery = useGetStock();
  const settingsQuery = useGetClinicSettings();
  const billsQuery = useListBills(billRange);
  const createBill = useCreateBill();
  const addPayment = useAddBillPayment();
  const returnBill = useReturnBill();
  const cancelBill = useCancelBill();
  const patientRows = rows(patientsQuery.data).filter((patient) => patient.archived !== true);
  const prescriptionRows = rows(prescriptionsQuery.data);
  const medicineRows = rows(medicinesQuery.data).filter((medicine) => medicine.active !== false);
  const stockRows = rows(stockQuery.data);
  const settings = record(settingsQuery.data);
  const serviceRows = Array.isArray(settings.services) ? settings.services.map((value) => record(value)).filter((service) => service.active !== false) : [];
  const flatBatches = useMemo(() => stockRows.flatMap((entry) => Array.isArray(entry.batches) ? entry.batches as ApiRow[] : []), [stockRows]);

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
    const prescription = prescriptionRows.find((item) => text(item._id) === id);
    if (!prescription) return;
    const patient = record(prescription.patientId);
    setPatientId(text(patient._id, text(prescription.patientId)));
    const rxItems = Array.isArray(prescription.items) ? prescription.items as ApiRow[] : [];
    const billLines: LineDraft[] = rxItems.filter((item) =>
      item.medicineId && medicineRows.some((medicine) => text(medicine._id) === text(item.medicineId)),
    ).map((item) => ({
      type: "medicine",
      medicineId: text(item.medicineId),
      serviceId: "",
      batchId: "",
      quantity: Math.max(1, number(item.quantity, 1)),
      discountPaise: 0,
    }));
    if (rxItems.length > billLines.length) setError("Free-text prescription items were skipped. Add them to the bill manually if stocked.");
    setLines(billLines.length ? billLines : [emptyLine()]);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!patientId && !walkInName.trim()) return setError("Choose a patient or enter a walk-in customer name.");
    if (lines.some((line) => line.type === "medicine" ? !line.medicineId : !line.serviceId)) return setError("Choose a medicine or clinic service for each line.");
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
        void queryClient.invalidateQueries();
      },
      onError: (mutationError) => setError(errorMessage(mutationError, "Bill could not be saved.")),
    });
  }
  function addBillPayment(bill: ApiRow) {
    const due = number(bill.duePaise);
    const amount = Number(window.prompt(`Outstanding balance ${money(due)}. Enter payment in rupees:`));
    if (!Number.isFinite(amount) || amount <= 0) return;
    const mode = window.prompt("Payment mode: Cash, UPI, or Card", "UPI");
    if (!["Cash", "UPI", "Card"].includes(mode ?? "")) return;
    addPayment.mutate({ id: text(bill._id), data: { payments: [{ mode: mode as "Cash" | "UPI" | "Card", amountPaise: Math.round(amount * 100) }] } }, {
      onSuccess: () => { setSuccess("Bill payment recorded."); void queryClient.invalidateQueries(); },
      onError: (mutationError) => setError(errorMessage(mutationError, "Bill payment could not be saved.")),
    });
  }
  function recordReturn(bill: ApiRow, targetLine?: ApiRow) {
    const saleLines = Array.isArray(bill.lines) ? (bill.lines as ApiRow[]).filter((line) => line.type === "medicine" && line.batchId) : [];
    const line = targetLine ?? saleLines[0];
    if (!line) return setError("This bill has no medicine batch that can be returned.");
    const quantity = Number(window.prompt(`Return quantity for ${text(line.name)} (billed: ${number(line.quantity)}):`, "1"));
    if (!Number.isInteger(quantity) || quantity <= 0) return;
    const reason = window.prompt("Enter the sale return reason:");
    if (!reason?.trim()) return;
    returnBill.mutate({ id: text(bill._id), data: { items: [{ batchId: text(line.batchId), quantity }], reason: reason.trim() } }, {
      onSuccess: () => { setSuccess("Sale return recorded and stock restored."); void queryClient.invalidateQueries(); },
      onError: (mutationError) => setError(errorMessage(mutationError, "Sale return could not be saved.")),
    });
  }
  function cancel(bill: ApiRow) {
    if (!window.confirm(`Cancel invoice ${text(bill.invoiceNo)}? Its medicine stock will be restored and the original invoice retained.`)) return;
    const reason = window.prompt("Enter a cancellation reason:");
    if (!reason?.trim()) return;
    cancelBill.mutate({ id: text(bill._id), data: { reason: reason.trim() } }, {
      onSuccess: () => { setSuccess("Bill cancelled; stock restored and the original invoice retained."); void queryClient.invalidateQueries(); },
      onError: (mutationError) => setError(errorMessage(mutationError, "Bill could not be cancelled.")),
    });
  }

  const calculateEstimate = () => lines.reduce((total, line) => {
    if (line.type === "medicine") {
      const medicine = medicineRows.find((item) => text(item._id) === line.medicineId);
      const batch = flatBatches.find((item) => text(item._id) === line.batchId) ?? flatBatches.find((item) => text(item.medicineId) === line.medicineId && text(item.expiry) >= todayString());
      const gross = number(batch?.sellingPricePaise) * line.quantity;
      return total + gross - line.discountPaise + Math.round((gross - line.discountPaise) * number(medicine?.gstPercent) / 100);
    }
    const service = serviceRows.find((item) => text(item.id) === line.serviceId);
    const gross = number(service?.feePaise) * line.quantity;
    return total + gross - line.discountPaise + Math.round((gross - line.discountPaise) * number(service?.gstPercent) / 100);
  }, 0) - Math.round(Number(billDiscount || 0) * 100);

  return pageFrame(
    <>
      <PageTitle eyebrow="Phase 5 · Checkout" title="Billing" detail="Create sequential invoices, accept split payments, record returns and keep cancelled bills for audit." action={<Button type="button" onClick={() => window.print()} disabled={!selectedBill}><Printer size={15} />Print selected bill</Button>} />
      {error && <div className="mb-4"><ErrorNotice error={error} fallback="Billing action could not be completed." /></div>}
      {success && <div className="mb-4"><Notice type="success">{success}</Notice></div>}
      <div className="grid items-start gap-5 xl:grid-cols-[.95fr_1.05fr]">
        <Panel title="Create invoice" detail="The server recalculates discounts, GST and totals, checks expiry and deducts stock atomically.">
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Patient"><Select value={patientId} onChange={setPatientId}><option value="">Walk-in / no patient selected</option>{patientRows.map((patient) => <option key={text(patient._id)} value={text(patient._id)}>{text(patient.patientId)} · {text(patient.name)}{patient.isDemo ? " · DEMO" : ""}</option>)}</Select></Field>
              {!patientId && <Field label="Walk-in customer name"><input className="input-control" value={walkInName} onChange={(event) => setWalkInName(event.target.value)} /></Field>}
            </div>
            <Field label="Send prescription to pharmacy (optional)"><Select value={prescriptionId} onChange={loadPrescription}><option value="">Choose a prescription to load its medicines</option>{prescriptionRows.map((prescription) => <option key={text(prescription._id)} value={text(prescription._id)}>{text(record(prescription.patientId).name, "Patient")} · {displayDate(prescription.createdLocalDate)} · {text(prescription.diagnosis, "Prescription")}</option>)}</Select></Field>
            <div className="space-y-3">
              {lines.map((line, index) => <div key={index} className="rounded-xl border border-border bg-[#fbfaf7] p-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Line type"><Select value={line.type} onChange={(value) => updateLine(index, { type: value as LineDraft["type"], medicineId: "", serviceId: "", batchId: "" })}><option value="medicine">Medicine</option><option value="service">Clinic service</option></Select></Field>
                  {line.type === "medicine" ? <>
                    <Field label="Medicine"><Select value={line.medicineId} onChange={(value) => chooseMedicine(index, value)}><option value="">Choose medicine</option>{medicineRows.map((medicine) => <option key={text(medicine._id)} value={text(medicine._id)}>{text(medicine.name)} · stock {number(medicine.stockQuantity)}{medicine.isDemo ? " · DEMO" : ""}</option>)}</Select></Field>
                    <Field label="Batch (optional; FEFO if blank)"><Select value={line.batchId} onChange={(value) => updateLine(index, { batchId: value })}><option value="">Earliest expiry available</option>{flatBatches.filter((batch) => text(batch.medicineId) === line.medicineId).map((batch) => <option key={text(batch._id)} value={text(batch._id)} disabled={number(batch.quantity) <= 0 || text(batch.expiry) < todayString()}>{text(batch.batchNo)} · exp {displayDate(batch.expiry)} · qty {number(batch.quantity)}</option>)}</Select></Field>
                  </> : <Field label="Clinic service"><Select value={line.serviceId} onChange={(value) => chooseService(index, value)}><option value="">Choose service</option>{serviceRows.map((service) => <option key={text(service.id)} value={text(service.id)}>{text(service.name)} · {money(number(service.feePaise))}</option>)}</Select></Field>}
                  <Field label="Quantity"><input className="input-control" type="number" min="1" value={line.quantity} onChange={(event) => updateLine(index, { quantity: Math.max(1, Number(event.target.value)) })} /></Field>
                  <Field label="Line discount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={line.discountPaise / 100} onChange={(event) => updateLine(index, { discountPaise: Math.round(Number(event.target.value) * 100) })} /></Field>
                </div>
                {lines.length > 1 && <button className="mt-2 text-[11px] font-semibold text-destructive" type="button" onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>Remove line</button>}
              </div>)}
              <Button type="button" onClick={() => setLines((current) => [...current, emptyLine()])}><Plus size={14} />Add line</Button>
            </div>
            <Field label="Invoice discount (₹)"><input className="input-control max-w-xs" type="number" min="0" step="0.01" value={billDiscount} onChange={(event) => setBillDiscount(event.target.value)} /></Field>
            <div className="rounded-lg bg-[#f3f7f4] px-4 py-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Estimated total</p><p className="mt-1 text-xl font-bold text-primary">{money(Math.max(0, calculateEstimate()))}</p><p className="mt-1 text-[10px] text-muted-foreground">Final total, GST and discount allocation are verified by the server.</p></div>
            <div className="space-y-2">
              <div className="flex items-center justify-between"><h3 className="text-xs font-bold">Payments</h3><Button type="button" onClick={() => setPayments((current) => [...current, blankPayment()])}><Plus size={13} />Add split payment</Button></div>
              {payments.map((payment, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Field label={`Mode ${index + 1}`}><Select value={payment.mode} onChange={(value) => updatePayment(index, { mode: value as PaymentDraft["mode"] })}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
                <Field label="Amount (₹)"><input className="input-control" type="number" min="0" step="0.01" value={payment.amount} onChange={(event) => updatePayment(index, { amount: event.target.value })} /></Field>
                {payments.length > 1 && <button type="button" className="self-end pb-3 text-[11px] font-semibold text-destructive" onClick={() => setPayments((current) => current.filter((_, paymentIndex) => paymentIndex !== index))}>Remove</button>}
              </div>)}
            </div>
            <Button type="submit" variant="primary" disabled={createBill.isPending}><ReceiptText size={15} />Create invoice</Button>
          </form>
        </Panel>
        <Panel title="Invoice register" detail="Saved invoices cannot be edited; record payments, returns or cancellations instead.">
          <div className="mb-4 grid gap-3 sm:grid-cols-2"><Field label="From"><input className="input-control" type="date" value={billRange.from} onChange={(event) => setBillRange((current) => ({ ...current, from: event.target.value }))} /></Field><Field label="To"><input className="input-control" type="date" value={billRange.to} onChange={(event) => setBillRange((current) => ({ ...current, to: event.target.value }))} /></Field></div>
          {billsQuery.isLoading ? <LoadingBlock /> : billsQuery.isError ? <ErrorNotice error={billsQuery.error} fallback="Bills could not be loaded." /> : rows(billsQuery.data).length === 0 ? <EmptyState title="No bills in this date range" detail="Create an invoice to begin the register." /> : <div className="space-y-2">{rows(billsQuery.data).map((bill) => {
            const patient = record(bill.patientId);
            return <div key={text(bill._id)} className={`rounded-xl border p-3 ${selectedBill?._id === bill._id ? "border-primary/50 bg-[#f5faf6]" : "border-border bg-white"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold">{text(bill.invoiceNo)} <DemoTag value={bill.isDemo || patient.isDemo} /></p><p className="mt-1 text-[10px] text-muted-foreground">{displayDate(bill.date)} · {text(patient.name, text(bill.walkInName, "Walk-in"))}</p></div><div className="text-right"><p className="text-sm font-bold">{money(number(bill.totalPaise))}</p><StatusPill value={text(bill.status)} /></div></div>
              <div className="mt-3 flex flex-wrap gap-1"><Button type="button" onClick={() => setSelectedBill(bill)}><FileText size={13} />View / print</Button>{bill.status !== "Cancelled" && bill.status !== "Returned" && number(bill.duePaise) > 0 && <Button type="button" onClick={() => addBillPayment(bill)}>Record payment</Button>}{bill.status !== "Cancelled" && bill.status !== "Returned" && (Array.isArray(bill.lines) ? (bill.lines as ApiRow[]).filter((line) => line.type === "medicine").map((line, index) => <Button key={index} type="button" onClick={() => recordReturn(bill, line)}><RotateCcw size={13} />Return {text(line.name, "medicine")}</Button>) : null)}{bill.status !== "Cancelled" && <Button type="button" onClick={() => cancel(bill)}>Cancel bill</Button>}</div>
            </div>;
          })}</div>}
        </Panel>
      </div>
      {selectedBill && <div className="print-only invoice-paper">
        <header className="mb-7 flex justify-between border-b pb-4"><div><h1 className="text-2xl font-bold">{text(record(settings.clinic).name, "SkinVeda Clinic")}</h1><p>{text(record(settings.clinic).address)}</p><p>{text(record(settings.clinic).phone)}</p><p>GSTIN: {text(record(settings.clinic).gstin)}</p></div><div className="text-right"><h2 className="text-xl font-semibold">Tax Invoice</h2><p>Invoice {text(selectedBill.invoiceNo)}</p><p>Date {displayDate(selectedBill.date)}</p></div></header>
        <p className="mb-5"><strong>Bill to:</strong> {text(record(selectedBill.patientId).name, text(selectedBill.walkInName, "Walk-in"))} · {text(record(selectedBill.patientId).phone)}</p>
        <table className="w-full border-collapse text-sm"><thead><tr className="border-b text-left"><th className="py-2">Description</th><th>Qty</th><th>Rate</th><th>GST</th><th className="text-right">Amount</th></tr></thead><tbody>{(Array.isArray(selectedBill.lines) ? selectedBill.lines as ApiRow[] : []).map((line, index) => <tr key={index} className="border-b"><td className="py-2">{text(line.name)}</td><td>{number(line.quantity)}</td><td>{money(number(line.unitPricePaise))}</td><td>{money(number(line.gstPaise))}</td><td className="text-right">{money(number(line.totalPaise))}</td></tr>)}</tbody></table>
        <div className="ml-auto mt-5 w-[280px] space-y-1 text-right text-sm"><p>Discount: {money(number(selectedBill.discountPaise))}</p><p>GST: {money(number(selectedBill.gstPaise))}</p><p className="border-t pt-2 text-lg font-bold">Total: {money(number(selectedBill.totalPaise))}</p><p>Paid: {money(number(selectedBill.paidPaise))}</p><p>Due: {money(number(selectedBill.duePaise))}</p></div>
        <footer className="mt-16 border-t pt-3 text-xs text-muted-foreground">Thank you. Keep this invoice for your records.</footer>
      </div>}
    </>,
  );
}

export function ReportsPage() {
  const [type, setType] = useState<GetReportParams["type"]>("collections");
  const [from, setFrom] = useState(todayString());
  const [to, setTo] = useState(todayString());
  const [enabled, setEnabled] = useState(false);
  const params: GetReportParams = { type, from, to };
  const reportQuery = useGetReport(params, { query: { enabled } });
  const exportQuery = useExportClinicData({ query: { enabled: false } });
  const settingsQuery = useGetClinicSettings();
  const settings = record(settingsQuery.data);
  function exportData() {
    void exportQuery.refetch().then((result) => {
      if (!result.data) return;
      downloadFile(`skinveda-clinic-export-${todayString()}.json`, JSON.stringify(result.data, null, 2), "application/json");
    });
  }
  const reportData = record(reportQuery.data);
  const reportRows = rows(reportQuery.data);
  const label = reportTypes.find(([id]) => id === type)?.[1] ?? "Report";

  return pageFrame(
    <>
      <PageTitle eyebrow="Phase 6 · Insights" title="Reports & export" detail="Review collections, GST, stock valuation, scheduled medicine sales, dues and appointment activity." action={<Button type="button" onClick={exportData} disabled={exportQuery.isFetching}><Download size={15} />Export all clinic data</Button>} />
      <Panel title="Report filters" detail="Choose a report and India-local date range, then export the visible rows as CSV.">
        <div className="grid gap-3 md:grid-cols-[1.2fr_1fr_1fr_auto_auto] md:items-end">
          <Field label="Report"><Select value={type} onChange={setType}>{reportTypes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select></Field>
          <Field label="From"><input className="input-control" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="To"><input className="input-control" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <Button type="button" variant="primary" onClick={() => { setEnabled(true); void reportQuery.refetch(); }}>Run report</Button>
          <Button type="button" onClick={() => downloadCsv(reportQuery.data, `skinveda-${type}-${from}-to-${to}.csv`)} disabled={!reportQuery.data}><Download size={14} />CSV</Button>
        </div>
        {reportQuery.isError && <div className="mt-4"><ErrorNotice error={reportQuery.error} fallback="Report could not be generated." /></div>}
      </Panel>
      <Panel className="mt-5" title={label} detail={enabled ? `${displayDate(from)} – ${displayDate(to)}` : "Run a report to load results."}>
        {!enabled ? <EmptyState title="Choose report filters" detail="Reports are generated from saved clinic records and date filters." /> : reportQuery.isLoading ? <LoadingBlock /> : reportRows.length === 0 ? <EmptyState title="No rows for this report" detail="Try a wider date range or another report type." /> : <>
          {reportData.collectedPaise !== undefined && <div className="mb-4 grid gap-3 sm:grid-cols-3"><div className="metric-card"><span>Collected</span><strong>{money(number(reportData.collectedPaise))}</strong></div><div className="metric-card"><span>Medicines</span><strong>{money(number(reportData.medicinesPaise))}</strong></div><div className="metric-card"><span>Services</span><strong>{money(number(reportData.servicesPaise))}</strong></div></div>}
          <div className="table-scroll"><table className="data-table"><thead><tr>{Object.keys(reportRows[0] ?? {}).filter((key) => typeof reportRows[0]?.[key] !== "object").map((key) => <th key={key}>{key.replaceAll(/([A-Z])/g, " $1").replaceAll("_", " ")}</th>)}</tr></thead><tbody>{reportRows.map((item, index) => <tr key={String(item._id ?? item.invoiceNo ?? index)}>{Object.entries(item).filter(([, value]) => typeof value !== "object").map(([key, value]) => <td key={key}>{typeof value === "number" && key.toLowerCase().includes("paise") ? money(value) : String(value ?? "—")}</td>)}</tr>)}</tbody></table></div>
        </>}
      </Panel>
      <Panel className="mt-5" title="Data protection" detail="The export includes patient records, prescriptions, invoices and inventory. Store the downloaded file securely.">
        <Notice type="warning">The JSON export contains sensitive clinic and patient data. Only download it to an approved, access-controlled device.</Notice>
        {exportQuery.isError && <div className="mt-3"><ErrorNotice error={exportQuery.error} fallback="Data export could not be downloaded." /></div>}
      </Panel>
      {enabled && <div className="print-only report-paper">
        <h1 className="mb-2 text-2xl font-bold">{text(record(settings.clinic).name, "SkinVeda Clinic")}</h1>
        <p className="mb-5">{label} · {displayDate(from)} – {displayDate(to)}</p>
        <table className="w-full border-collapse text-sm"><thead><tr className="border-b text-left">{Object.keys(reportRows[0] ?? {}).filter((key) => typeof reportRows[0]?.[key] !== "object").map((key) => <th key={key} className="py-2">{key}</th>)}</tr></thead><tbody>{reportRows.map((item, index) => <tr key={String(item._id ?? item.invoiceNo ?? index)} className="border-b">{Object.entries(item).filter(([, value]) => typeof value !== "object").map(([key, value]) => <td key={key} className="py-2">{typeof value === "number" && key.toLowerCase().includes("paise") ? money(value) : String(value ?? "—")}</td>)}</tr>)}</tbody></table>
      </div>}
    </>,
  );
}


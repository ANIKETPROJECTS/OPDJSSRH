import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetStockQueryKey, getListBillsQueryKey, getListMedicinesQueryKey, useAddBillPayment, useAdjustPrescriptionMedicinePurchases, useCreatePrescriptionInvoices, useGetStock, useListBills, useListMedicines, useRecordPrescriptionPayments } from "@workspace/api-client-react";
import { Button, ErrorNotice, Field, Select, money, number, record, rows, text, todayString, type ApiRow } from "./clinic-ui";

type Item = { medicineId: string | null; medicineName: string; quantity: number; purchaseSource?: "clinic" | "outside" };
type CreatedInvoices = { prescriptionId: string; items: ApiRow[] };
type PurchaseSource = "clinic" | "outside";

function parsePriceInputToPaise(value: string): number | null {
  const amount = Number(value);
  const paise = amount * 100;
  if (!Number.isFinite(amount) || amount < 0 || paise > 100000000 || !Number.isSafeInteger(Math.round(paise)) || Math.abs(paise - Math.round(paise)) > 0.0001) {
    return null;
  }
  return Math.round(paise);
}

function inputPricePaise(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = parsePriceInputToPaise(value);
  return parsed === null ? fallback : parsed;
}

function invoiceCategoryLabel(invoice: ApiRow): string {
  const category = text(invoice.invoiceCategory, "mixed");
  return category === "consultation" ? "Consultation" : category === "medicine" ? "Medicines" : category === "procedure" || category === "other" ? "Procedure" : "Mixed / legacy invoice";
}

export function PrescriptionBilling({ patientId, prescriptionId, appointmentId = "", items, settings, serviceIds, billingRevision = 0, mode = "doctor", draftDirty = false }: {
  patientId: string;
  prescriptionId: string;
  appointmentId?: string;
  items: Item[];
  settings: ApiRow;
  serviceIds: string[];
  billingRevision?: number;
  mode?: "doctor" | "receptionist";
  draftDirty?: boolean;
}) {
  const queryClient = useQueryClient();
  const [includeMedicines, setIncludeMedicines] = useState(true);
  const [servicePriceInputs, setServicePriceInputs] = useState<Record<string, string>>({});
  const [medicinePriceInputs, setMedicinePriceInputs] = useState<Record<number, string>>({});
  const [medicineSources, setMedicineSources] = useState<Record<number, PurchaseSource>>(() => Object.fromEntries(
    items.map((item, index) => [index, item.purchaseSource === "outside" ? "outside" : "clinic"]),
  ));
  const [savedMedicineSources, setSavedMedicineSources] = useState<Record<number, PurchaseSource>>(() => Object.fromEntries(
    items.map((item, index) => [index, item.purchaseSource === "outside" ? "outside" : "clinic"]),
  ));
  const itemSourceKey = items.map((item) => `${item.medicineId ?? ""}:${item.medicineName}:${item.quantity}:${item.purchaseSource ?? "clinic"}`).join("|");
  const previousItemSourceKey = useRef(itemSourceKey);
  const [paymentMode, setPaymentMode] = useState<"Cash" | "UPI" | "Card">("Cash");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(todayString());
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [bulkPaymentDialogOpen, setBulkPaymentDialogOpen] = useState(false);
  const [paymentBillId, setPaymentBillId] = useState("");
  const [error, setError] = useState("");
  const [created, setCreated] = useState<CreatedInvoices | null>(null);
  const billsQuery = useListBills({ patientId }, { query: { enabled: Boolean(patientId && prescriptionId), queryKey: getListBillsQueryKey({ patientId }), refetchInterval: 30_000, refetchOnWindowFocus: true } });
  const medicinesQuery = useListMedicines({}, { query: { queryKey: getListMedicinesQueryKey({}), refetchInterval: 30_000, refetchOnWindowFocus: true } });
  const stockQuery = useGetStock({ query: { queryKey: getGetStockQueryKey(), refetchInterval: 30_000, refetchOnWindowFocus: true } });
  const createInvoices = useCreatePrescriptionInvoices();
  const adjustPrescriptionMedicinePurchases = useAdjustPrescriptionMedicinePurchases();
  const addPayment = useAddBillPayment();
  const recordPrescriptionPayments = useRecordPrescriptionPayments();
  const services = Array.isArray(settings.services) ? settings.services.map(record).filter((service) => service.active !== false) : [];
  const batches = useMemo(() => rows(stockQuery.data).flatMap((entry) => Array.isArray(entry.batches) ? entry.batches.map(record) : []), [stockQuery.data]);
  const existingInvoices = rows(billsQuery.data).filter((bill) => text(bill.prescriptionId) === prescriptionId && bill.status !== "Cancelled");
  const appointmentInvoices = rows(billsQuery.data).filter((bill) => appointmentId && text(bill.appointmentId) === appointmentId && text(bill.status) === "Paid");
  const paidServiceIds = new Set(appointmentInvoices.flatMap((bill) => Array.isArray(bill.lines) ? bill.lines.map((line: unknown) => text(record(line).serviceId)) : []).filter(Boolean));
  const unpaidServiceIds = serviceIds.filter((id) => !paidServiceIds.has(id));
  const invoices = created?.prescriptionId === prescriptionId ? created.items : existingInvoices;
  const outstandingInvoices = invoices.filter((invoice) => number(invoice.duePaise) > 0 && !["Cancelled", "Returned"].includes(text(invoice.status)));
  const totalOutstandingPaise = outstandingInvoices.reduce((total, invoice) => total + number(invoice.duePaise), 0);
  const paymentBill = invoices.find((bill) => text(bill._id) === paymentBillId);
  const prescribed = items.map((item, index) => ({ item, index })).filter(({ item }) => item.medicineName.trim());
  useEffect(() => {
    if (previousItemSourceKey.current === itemSourceKey) return;
    previousItemSourceKey.current = itemSourceKey;
    const nextSources = Object.fromEntries(items.map((item, index) => [index, item.purchaseSource === "outside" ? "outside" : "clinic"])) as Record<number, PurchaseSource>;
    setMedicineSources(nextSources);
    setSavedMedicineSources(nextSources);
    setMedicinePriceInputs({});
  }, [itemSourceKey, items]);
  const sourceFor = ({ item, index }: { item: Item; index: number }): PurchaseSource =>
    medicineSources[index] ?? (item.purchaseSource === "outside" ? "outside" : "clinic");
  const savedSourceFor = ({ item, index }: { item: Item; index: number }): PurchaseSource =>
    savedMedicineSources[index] ?? (item.purchaseSource === "outside" ? "outside" : "clinic");
  const medicineInvoice = invoices.find((invoice) => text(invoice.invoiceCategory) === "medicine");
  const medicineIdCounts = new Map<string, number>();
  for (const { item } of prescribed) {
    const medicineId = text(item.medicineId);
    if (medicineId) medicineIdCounts.set(medicineId, (medicineIdCounts.get(medicineId) ?? 0) + 1);
  }
  const hasDuplicateMedicineIds = [...medicineIdCounts.values()].some((count) => count > 1);
  const medicineInvoicePayments = Array.isArray(medicineInvoice?.payments) ? medicineInvoice.payments : [];
  const canAdjustUnpaidMedicineInvoice = mode === "receptionist" &&
    Boolean(medicineInvoice) &&
    ["Due", "Adjusted"].includes(text(medicineInvoice?.status)) &&
    number(medicineInvoice?.paidPaise) === 0 &&
    number(medicineInvoice?.duePaise) === number(medicineInvoice?.totalPaise) &&
    medicineInvoicePayments.length === 0 &&
    !Boolean(medicineInvoice?.medicinesProvided) &&
    number(medicineInvoice?.returnCount) === 0 &&
    number(medicineInvoice?.returnedPaise) === 0 &&
    !hasDuplicateMedicineIds;
  const purchaseChoicesLocked = billsQuery.isLoading || billsQuery.isError ||
    ((billingRevision > 0 || invoices.length > 0) && !canAdjustUnpaidMedicineInvoice);
  const clinicMedicineItems = mode === "receptionist"
    ? prescribed.filter((entry) => sourceFor(entry) === "clinic")
    : includeMedicines ? prescribed : [];
  const outsideMedicineItems = mode === "receptionist"
    ? prescribed.filter((entry) => sourceFor(entry) === "outside")
    : [];
  const clinicMedicineItemIndexes = mode === "receptionist" ? clinicMedicineItems.map(({ index }) => index) : [];
  const clinicPurchaseChoicesDirty = mode === "receptionist" && prescribed.some(({ item, index }) => (
    sourceFor({ item, index }) !== savedSourceFor({ item, index })
  ));
  const missingCatalog = clinicMedicineItems.filter(({ item }) => !item.medicineId);
  const billable = clinicMedicineItems.filter(({ item }) => item.medicineId);
  const selectedServices = services.filter((service) => unpaidServiceIds.includes(text(service.id)));
  const estimates = billable.map(({ item, index }) => {
    const medicineBatches = batches
      .filter((row) => text(row.medicineId) === item.medicineId && text(row.expiry) >= todayString())
      .sort((a, b) => text(a.expiry).localeCompare(text(b.expiry)) || text(a.createdAt).localeCompare(text(b.createdAt)));
    const availableQuantity = medicineBatches.reduce((sum, row) => sum + Math.max(0, number(row.quantity)), 0);
    const batch = medicineBatches.find((row) => number(row.quantity) >= item.quantity);
    const mrpBatch = batch ?? medicineBatches.find((row) => number(row.quantity) > 0) ?? medicineBatches[0];
    const mrpPaise = number(mrpBatch?.mrpPaise);
    const unitPricePaise = inputPricePaise(medicinePriceInputs[index], mrpPaise);
    return { item, index, batch, availableQuantity, mrpPaise, unitPricePaise, total: unitPricePaise * item.quantity };
  });
  const serviceGroups = [
    { label: "Consultation", services: selectedServices.filter((service) => text(service.category) === "consultation") },
    { label: "Procedure", services: selectedServices.filter((service) => text(service.category) !== "consultation") },
  ].filter((group) => group.services.length > 0);
  const medicineEstimate = estimates.reduce((sum, entry) => sum + entry.total, 0);
  const serviceTotal = selectedServices.reduce((sum, service) => {
    return sum + inputPricePaise(servicePriceInputs[text(service.id)], number(service.feePaise));
  }, 0);
  const total = serviceTotal + medicineEstimate;
  const noClinicCharges = mode === "receptionist" && selectedServices.length === 0 && clinicMedicineItems.length === 0;
  const nothingToSubmit = selectedServices.length === 0 && clinicMedicineItems.length === 0 && !clinicPurchaseChoicesDirty;
  const needsMedicineData = clinicMedicineItems.length > 0;

  function issueInvoices() {
    setError("");
    if (!prescriptionId || !patientId) return setError("Save the prescription before creating an invoice.");
    if (draftDirty) return setError("Save the current reception edits before creating invoices.");
    if (purchaseChoicesLocked) return setError("Billing has already been issued for this prescription.");
    if (invoices.length) return setError("Active invoices already exist for this prescription.");
    if (selectedServices.length !== unpaidServiceIds.length) return setError("A selected clinic service is no longer active. Update and save the prescription before billing.");
    if (mode === "receptionist" && missingCatalog.length) return setError("Select a pharmacy catalog item for each medicine the patient will buy from the clinic.");
    if (mode === "doctor" && includeMedicines && missingCatalog.length) return setError("Select a catalog medicine for each item, or exclude medicines from this invoice.");
    if (clinicMedicineItems.length > 0 && estimates.some((entry) => !entry.batch)) return setError("There is not enough unexpired stock in a single batch for one or more clinic medicines.");
    if (!selectedServices.length && clinicMedicineItems.length === 0 && !clinicPurchaseChoicesDirty) {
      return setError("Choose a clinic service or mark the medicines the patient will buy from the clinic.");
    }
    const servicePriceOverrides: Array<{ serviceId: string; unitPricePaise: number }> = [];
    for (const service of selectedServices) {
      const serviceId = text(service.id);
      const rawPrice = servicePriceInputs[serviceId];
      if (rawPrice === undefined || rawPrice.trim() === "") continue;
      const unitPricePaise = parsePriceInputToPaise(rawPrice);
      if (unitPricePaise === null) return setError(`Enter a valid price for ${text(service.name, "the clinic service")}.`);
      if (unitPricePaise !== number(service.feePaise)) servicePriceOverrides.push({ serviceId, unitPricePaise });
    }
    const medicinePriceOverrides: Array<{ itemIndex: number; unitPricePaise: number }> = [];
    for (const { item, index } of clinicMedicineItems) {
      const rawPrice = medicinePriceInputs[index];
      if (rawPrice === undefined || rawPrice.trim() === "") continue;
      const unitPricePaise = parsePriceInputToPaise(rawPrice);
      if (unitPricePaise === null) return setError(`Enter a valid price for ${item.medicineName}.`);
      const estimate = estimates.find((entry) => entry.index === index);
      if (estimate && unitPricePaise > estimate.mrpPaise) return setError(`The price for ${item.medicineName} cannot exceed its selected batch MRP.`);
      if (estimate && unitPricePaise !== estimate.mrpPaise) medicinePriceOverrides.push({ itemIndex: index, unitPricePaise });
    }
    createInvoices.mutate({
      id: prescriptionId,
      data: {
        includeMedicines: mode === "doctor" ? includeMedicines : clinicMedicineItemIndexes.length > 0,
        ...(mode === "receptionist" ? { clinicMedicineItemIndexes } : {}),
        ...(servicePriceOverrides.length ? { servicePriceOverrides } : {}),
        ...(medicinePriceOverrides.length ? { medicinePriceOverrides } : {}),
      },
    }, {
      onSuccess: (result) => {
        const newInvoices = rows(result);
        setCreated({ prescriptionId, items: newInvoices });
        setSavedMedicineSources(Object.fromEntries(prescribed.map((entry) => [entry.index, sourceFor(entry)])));
        void queryClient.invalidateQueries();
      },
      onError: (failure) => {
        setError(failure instanceof Error ? failure.message : "Category invoices could not be created.");
      },
    });
  }

  function applyUnpaidMedicinePurchaseChoices(index: number) {
    setError("");
    if (!canAdjustUnpaidMedicineInvoice || !medicineInvoice) {
      return setError("Only a fully unpaid medicine invoice with no recorded handoff can be changed.");
    }
    const nextSources = { ...medicineSources, [index]: medicineSources[index] === "outside" ? "clinic" as const : "outside" as const };
    setMedicineSources(nextSources);
    const nextIndexes = prescribed.filter((entry) =>
      (nextSources[entry.index] ?? (entry.item.purchaseSource === "outside" ? "outside" : "clinic")) === "clinic",
    ).map((entry) => entry.index);
    adjustPrescriptionMedicinePurchases.mutate({
      id: prescriptionId,
      data: { clinicMedicineItemIndexes: nextIndexes },
    }, {
      onSuccess: (result) => {
        const response = record(result);
        const updatedInvoice: ApiRow = {
          ...record(medicineInvoice),
          ...record(response.bill),
        };
        setCreated({
          prescriptionId,
          items: invoices.map((invoice) => text(invoice._id) === text(updatedInvoice._id) ? updatedInvoice : invoice),
        });
        setSavedMedicineSources(nextSources);
        void queryClient.invalidateQueries();
      },
      onError: (failure) => {
        setMedicineSources(savedMedicineSources);
        setError(failure instanceof Error ? failure.message : "Medicine selection could not be updated.");
      },
    });
  }

  function rememberBill(data: unknown) {
    const updated = record(data);
    const updatedId = text(updated._id);
    setCreated((current) => {
      const currentInvoices = current?.prescriptionId === prescriptionId ? current.items : existingInvoices;
      const exists = currentInvoices.some((invoice) => text(invoice._id) === updatedId);
      return {
        prescriptionId,
        items: exists ? currentInvoices.map((invoice) => text(invoice._id) === updatedId ? updated : invoice) : [updated, ...currentInvoices],
      };
    });
  }

  function recordPayment() {
    if (!paymentBill || !text(paymentBill._id)) return setError("The invoice could not be found.");
    const duePaise = number(paymentBill.duePaise);
    if (duePaise <= 0) return setPaymentDialogOpen(false);
    const amountInPaise = Number(paymentAmount) * 100;
    const amountPaise = Math.round(amountInPaise);
    if (!Number.isFinite(amountInPaise) || amountPaise <= 0 || !Number.isSafeInteger(amountPaise) || Math.abs(amountInPaise - amountPaise) > 0.0001) {
      return setError("Enter a payment amount with up to two decimal places.");
    }
    if (amountPaise > duePaise) return setError("Payment cannot exceed the outstanding balance.");
    if (!paymentDate) return setError("Choose the payment date.");
    setError("");
    addPayment.mutate({ id: text(paymentBill._id), data: { payments: [{ mode: paymentMode, amountPaise, paidAt: paymentDate }] } }, {
      onSuccess: (result) => {
        rememberBill(result);
        setPaymentDialogOpen(false);
        void queryClient.invalidateQueries();
      },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Payment could not be recorded."),
    });
  }

  function recordAllOutstandingPayments() {
    if (!prescriptionId) return setError("Save the prescription before recording payments.");
    if (!paymentDate) return setError("Choose the payment date.");
    if (outstandingInvoices.length < 2) return setError("At least two invoices must have outstanding balances.");
    setError("");
    recordPrescriptionPayments.mutate({ id: prescriptionId, data: { mode: paymentMode, paidAt: paymentDate } }, {
      onSuccess: (result) => {
        const updatedById = new Map(rows(result).map((invoice) => [text(invoice._id), invoice]));
        setCreated({
          prescriptionId,
          items: invoices.map((invoice) => updatedById.get(text(invoice._id)) ?? invoice),
        });
        setBulkPaymentDialogOpen(false);
        void queryClient.invalidateQueries();
      },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "All outstanding invoice payments could not be recorded."),
    });
  }

  const currentDuePaise = number(paymentBill?.duePaise);
  const enteredPaymentPaise = Math.round(Number(paymentAmount) * 100);
  const remainingAfterPaymentPaise = Math.max(0, currentDuePaise - (Number.isFinite(enteredPaymentPaise) ? enteredPaymentPaise : 0));

  return <section className={mode === "receptionist" ? "mt-0 border-t-0 pt-0" : "mt-8 border-t pt-6"} aria-labelledby="prescription-billing-title">
    <div className="flex flex-wrap items-center gap-3">
      <h3 id="prescription-billing-title" className="text-lg font-semibold">Invoices</h3>
    </div>
    {appointmentInvoices.length > 0 && <div className="mt-3 border border-border p-3" data-testid="appointment-paid-invoices">
      <p className="font-semibold">Paid at appointment booking</p>
      {appointmentInvoices.map((invoice) => <p className="text-sm" key={text(invoice._id)}>
        {text(invoice.invoiceNo)} · {invoiceCategoryLabel(invoice)} · {money(number(invoice.totalPaise))} paid
      </p>)}
      <p className="text-sm text-muted-foreground">These services will not be invoiced again.</p>
    </div>}
    {!prescriptionId && <p className="mt-3 text-sm">Save the current prescription to enable invoicing.</p>}

    {mode === "receptionist" && outstandingInvoices.length > 1 && <div className="prescription-bulk-payment-bar" data-testid="panel-prescription-bulk-payment">
      <div>
        <span>{outstandingInvoices.length} open invoices</span>
        <strong>{money(totalOutstandingPaise)}</strong>
      </div>
      <Button type="button" variant="primary" data-testid="button-open-prescription-bulk-payment" onClick={() => {
        setError("");
        setPaymentDate(todayString());
        setPaymentDialogOpen(false);
        setBulkPaymentDialogOpen(true);
      }} disabled={recordPrescriptionPayments.isPending || addPayment.isPending || adjustPrescriptionMedicinePurchases.isPending}>Record all balances</Button>
    </div>}

    {invoices.length > 0 ? <div className="prescription-invoice-list" data-testid="list-prescription-category-invoices">
      {invoices.map((invoice) => {
        const invoiceId = text(invoice._id);
        const categoryLabel = invoiceCategoryLabel(invoice);
        const invoicePaidPaise = number(invoice.paidPaise);
        const invoiceDuePaise = number(invoice.duePaise);
        const invoiceReturnedPaise = number(invoice.returnedPaise);
        const paymentSummary = text(invoice.status) === "Adjusted"
          ? "No medicines selected"
          : text(invoice.status) === "Returned"
          ? "Returned in full"
          : invoiceReturnedPaise > 0
            ? `${money(invoiceReturnedPaise)} returned · ${money(invoiceDuePaise)} balance`
            : invoiceDuePaise <= 0
              ? "Paid in full"
          : invoicePaidPaise > 0
            ? `${money(invoicePaidPaise)} paid · ${money(invoiceDuePaise)} balance`
            : `Balance ${money(invoiceDuePaise)}`;
        return <article key={invoiceId} className="prescription-invoice-row" data-testid={`card-prescription-invoice-${invoiceId}`}>
          <div className="prescription-invoice-summary">
            <div className="prescription-invoice-identity">
              <span className="prescription-invoice-category">{categoryLabel}</span>
              <h4>{text(invoice.invoiceNo, "Invoice")}</h4>
            </div>
            <div className="prescription-invoice-balance-action">
              <div className="prescription-invoice-totals">
                <p>Total <strong>{money(number(invoice.totalPaise))}</strong></p>
                <p>{paymentSummary}</p>
              </div>
              {mode === "receptionist" && number(invoice.duePaise) > 0 && <Button type="button" data-testid={`button-open-prescription-payment-${invoiceId}`} className="prescription-invoice-record-payment" onClick={() => {
                setError("");
                setPaymentBillId(invoiceId);
                setPaymentAmount((number(invoice.duePaise) / 100).toFixed(2));
                setPaymentDate(todayString());
                setBulkPaymentDialogOpen(false);
                setPaymentDialogOpen(true);
              }} disabled={recordPrescriptionPayments.isPending || addPayment.isPending || adjustPrescriptionMedicinePurchases.isPending}>Record payment</Button>}
            </div>
          </div>
          {Array.isArray(invoice.lines) && <div className="prescription-invoice-lines">{(text(invoice.invoiceCategory) === "medicine" && Array.isArray(invoice.originalIssuedLines) && invoice.originalIssuedLines.length ? invoice.originalIssuedLines : invoice.lines).map((value, index) => {
            const line = record(value);
            const lineName = text(line.name);
            if (line.type === "service" && lineName.toLowerCase() === categoryLabel.toLowerCase()) return null;
            const matchingMedicineItems = line.type === "medicine"
              ? prescribed.filter(({ item }) => item.medicineId === text(line.medicineId))
              : [];
            const matchingMedicineItem = matchingMedicineItems.length === 1 ? matchingMedicineItems[0] : undefined;
            const lineClinicPurchase = matchingMedicineItem ? sourceFor(matchingMedicineItem) === "clinic" : true;
            const lineCanChange = canAdjustUnpaidMedicineInvoice &&
              Boolean(medicineInvoice && invoiceId === text(medicineInvoice._id)) &&
              Boolean(matchingMedicineItem);
            return <div key={`${invoiceId}-${index}`} className="prescription-invoice-line">
              <span className="prescription-invoice-line-name">
                {line.type === "medicine" && <input
                  type="checkbox"
                  checked={lineClinicPurchase}
                  disabled={!lineCanChange || adjustPrescriptionMedicinePurchases.isPending}
                  aria-label={`Clinic purchase for ${lineName}`}
                  data-testid={`checkbox-invoice-medicine-source-${invoiceId}-${index}`}
                  onChange={() => {
                    if (!matchingMedicineItem) return;
                    applyUnpaidMedicinePurchaseChoices(matchingMedicineItem.index);
                  }}
                />}
                {lineName}
              </span>
               <span>{line.type === "medicine" && !lineClinicPurchase ? "Outside" : money(number(line.totalPaise))}</span>
            </div>;
          })}</div>}
        </article>;
      })}
    </div> : <>
      {(serviceGroups.length > 0 || prescribed.length > 0) && <div className="mt-4 divide-y divide-[#e4e9e4]" data-testid="list-prescription-estimate">
        {serviceGroups.map((group) => <div key={group.label} className="py-3" data-testid={`row-prescription-estimate-${group.label.toLowerCase()}`}>
          <p className="mb-2 text-base font-semibold text-[#30483d]">{group.label}</p>
          <div className="space-y-2">
            {group.services.map((service) => {
              const serviceId = text(service.id);
              const basePrice = number(service.feePaise);
              const inputValue = servicePriceInputs[serviceId] ?? (basePrice / 100).toFixed(2);
              return <div key={serviceId} className={`prescription-billing-price-row${mode === "receptionist" ? " is-editable" : ""}`}>
                <span>{text(service.name)}</span>
                {mode === "receptionist" ? <label className="prescription-billing-price-field">
                  <span className="sr-only">Price for {text(service.name)} in rupees</span>
                  <span aria-hidden="true">₹</span>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    step="0.01"
                    value={inputValue}
                    aria-label={`Price for ${text(service.name)} in rupees`}
                    data-testid={`input-service-price-${serviceId}`}
                    disabled={purchaseChoicesLocked || createInvoices.isPending}
                    onChange={(event) => setServicePriceInputs((current) => ({ ...current, [serviceId]: event.target.value }))}
                    onBlur={(event) => {
                      if (event.target.value.trim() !== "") return;
                      setServicePriceInputs((current) => {
                        const next = { ...current };
                        delete next[serviceId];
                        return next;
                      });
                    }}
                  />
                </label> : <strong>{money(basePrice)}</strong>}
                {mode === "receptionist" && <span className="prescription-billing-price-spacer" aria-hidden="true" />}
              </div>;
            })}
          </div>
        </div>)}
        {mode === "receptionist" && prescribed.length > 0 && <div className="prescription-medicine-purchase-list" data-testid="list-prescription-medicine-purchase-sources">
          <div className="prescription-medicine-purchase-heading">
            <strong>Medicine purchases</strong>
          </div>
          {prescribed.map((entry) => {
            const source = sourceFor(entry);
            const estimate = estimates.find((candidate) => candidate.index === entry.index);
            const catalogLabel = !entry.item.medicineId ? "Catalog needed" : estimate?.batch ? money(estimate.total) : "Stock unavailable";
            const priceInputValue = estimate ? medicinePriceInputs[entry.index] ?? (estimate.mrpPaise / 100).toFixed(2) : "";
            return <div key={`${entry.index}-${entry.item.medicineName}`} className={`prescription-medicine-purchase-choice${source === "clinic" && estimate?.batch ? " has-price" : ""}`} data-testid={`row-medicine-purchase-source-${entry.index}`}>
              <label className="prescription-medicine-purchase-name">
                <input
                  type="checkbox"
                  checked={source === "clinic"}
                  aria-label={`Include ${entry.item.medicineName} in the clinic medicine invoice`}
                  data-testid={`checkbox-medicine-purchase-source-${entry.index}`}
                  onChange={() => {
                    setMedicineSources((current) => ({
                      ...current,
                      [entry.index]: source === "clinic" ? "outside" : "clinic",
                    }));
                    setError("");
                  }}
                  disabled={purchaseChoicesLocked || billsQuery.isLoading || billsQuery.isError || createInvoices.isPending}
                />
                <span>{entry.item.medicineName}</span>
              </label>
              {source === "clinic" && estimate?.batch && <label className="prescription-billing-price-field">
                <span className="sr-only">Unit price for {entry.item.medicineName} in rupees</span>
                <span aria-hidden="true">₹</span>
                <input
                  type="number"
                  min={0}
                  max={estimate.mrpPaise / 100}
                  step="0.01"
                  value={priceInputValue}
                  aria-label={`Unit price for ${entry.item.medicineName} in rupees`}
                  data-testid={`input-medicine-price-${entry.index}`}
                  disabled={purchaseChoicesLocked || createInvoices.isPending}
                  onChange={(event) => setMedicinePriceInputs((current) => ({ ...current, [entry.index]: event.target.value }))}
                  onBlur={(event) => {
                    if (event.target.value.trim() !== "") return;
                    setMedicinePriceInputs((current) => {
                      const next = { ...current };
                      delete next[entry.index];
                      return next;
                    });
                  }}
                />
              </label>}
              <strong>{source === "outside" ? "Outside" : catalogLabel}</strong>
            </div>;
          })}
          {missingCatalog.length > 0 && <p className="prescription-medicine-purchase-warning">Select a pharmacy catalog item for: {missingCatalog.map(({ item }) => item.medicineName).join(", ")}</p>}
          {estimates.filter((entry) => !entry.batch).length > 0 && <ul className="prescription-medicine-purchase-warning">
            {estimates.filter((entry) => !entry.batch).map(({ item, availableQuantity }) => <li key={item.medicineId}>
              {item.medicineName}: {availableQuantity === 0 ? "no unexpired stock" : availableQuantity < item.quantity ? `${availableQuantity} available; ${item.quantity} required` : `${availableQuantity} across batches; no single batch has ${item.quantity}`}
            </li>)}
          </ul>}
        </div>}
        {mode === "doctor" && includeMedicines && prescribed.length > 0 && <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 py-3" data-testid="row-prescription-estimate-medicines">
          <div className="min-w-0">
            <p className="text-base font-semibold text-[#30483d]">Medicines</p>
            <p className="mt-1 text-sm text-muted-foreground">{prescribed.map(({ item }) => `${item.medicineName} · Qty ${item.quantity}`).join(" · ")}</p>
            {missingCatalog.length > 0 && <p className="mt-1 text-sm text-amber-700">Select catalog medicines for: {missingCatalog.map(({ item }) => item.medicineName).join(", ")}</p>}
          </div>
          <strong className="text-base font-semibold">{medicineEstimate > 0 ? money(medicineEstimate) : "—"}</strong>
        </div>}
      </div>}
      {selectedServices.length !== serviceIds.length && <p className="mt-3 text-sm text-amber-700">A selected service is no longer available. Update and save the prescription before billing.</p>}
      {mode === "doctor" && <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={includeMedicines} onChange={(event) => setIncludeMedicines(event.target.checked)} /> Create a separate medicine invoice</label>}
      {noClinicCharges && <p className="mt-4 text-sm text-muted-foreground">All prescribed medicines are marked as purchased outside. No clinic invoice or stock deduction is needed.</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="prescription-clinic-estimate-total"><span className="text-sm text-muted-foreground">Estimated clinic total</span><p className="text-xl font-semibold">{money(total)}</p></div>
        {mode === "receptionist" && draftDirty && <p className="text-xs text-amber-800" data-testid="status-save-prescription-before-invoicing">This estimate reflects your current edits. Save the prescription before creating invoices.</p>}
        <Button type="button" variant="primary" data-testid="button-create-prescription-invoices" onClick={issueInvoices} disabled={draftDirty || !prescriptionId || purchaseChoicesLocked || billsQuery.isLoading || billsQuery.isError || (needsMedicineData && (medicinesQuery.isLoading || medicinesQuery.isError || stockQuery.isLoading || stockQuery.isError)) || createInvoices.isPending || nothingToSubmit}>
          {createInvoices.isPending ? "Saving…" : purchaseChoicesLocked ? "Billing already issued" : noClinicCharges && clinicPurchaseChoicesDirty ? "Save purchase choices" : noClinicCharges ? "No clinic invoice needed" : "Create category invoices"}
        </Button>
      </div>
    </>}

    {mode === "receptionist" && paymentDialogOpen && paymentBill && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentDialogOpen(false); }}>
      <section className="w-full max-w-md rounded-xl border border-border bg-white p-5 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="prescription-payment-title">
        <h4 id="prescription-payment-title" className="text-lg font-semibold">Record payment · {text(paymentBill.invoiceNo)}</h4>
        <p className="mt-1 text-sm text-muted-foreground">Outstanding balance: {money(number(paymentBill.duePaise))}</p>
        <div className="mt-4 grid gap-3">
          <Field label="Payment amount (₹)"><input data-testid="input-prescription-payment-amount" className="input-control" type="number" min="0.01" step="0.01" max={(number(paymentBill.duePaise) / 100).toFixed(2)} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></Field>
          <p className="text-xs text-muted-foreground">Enter any amount up to this invoice’s balance. Remaining after payment: {money(remainingAfterPaymentPaise)}.</p>
          <Field label="Payment date"><input data-testid="input-prescription-payment-date" className="input-control" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></Field>
          <Field label="Payment mode"><Select value={paymentMode} onChange={(value) => setPaymentMode(value as typeof paymentMode)}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
        </div>
        {error && <p className="prescription-bulk-payment-error" role="alert">{error}</p>}
        <div className="mt-5 flex justify-end gap-2"><Button type="button" data-testid="button-cancel-prescription-payment" onClick={() => { setError(""); setPaymentDialogOpen(false); }}>Cancel</Button><Button type="button" variant="primary" data-testid="button-confirm-prescription-payment" onClick={recordPayment} disabled={addPayment.isPending || number(paymentBill.duePaise) <= 0}>{addPayment.isPending ? "Saving…" : enteredPaymentPaise === number(paymentBill.duePaise) ? "Confirm full payment" : "Record partial payment"}</Button></div>
      </section>
    </div>}
    {mode === "receptionist" && bulkPaymentDialogOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !recordPrescriptionPayments.isPending) setBulkPaymentDialogOpen(false); }}>
      <section className="prescription-bulk-payment-dialog" role="dialog" aria-modal="true" aria-labelledby="prescription-bulk-payment-title">
        <h4 id="prescription-bulk-payment-title">Record all outstanding payments</h4>
        <p>Each invoice will remain separate and receive its full remaining balance.</p>
        <div className="prescription-bulk-payment-lines" data-testid="list-prescription-bulk-payment-lines">
          {outstandingInvoices.map((invoice) => (
            <div key={text(invoice._id)}>
              <span>{invoiceCategoryLabel(invoice)} · {text(invoice.invoiceNo)}</span>
              <strong>{money(number(invoice.duePaise))}</strong>
            </div>
          ))}
        </div>
        <div className="prescription-bulk-payment-total">
          <span>Total to record</span><strong>{money(totalOutstandingPaise)}</strong>
        </div>
        <div className="prescription-bulk-payment-fields">
          <Field label="Payment date"><input data-testid="input-prescription-bulk-payment-date" className="input-control" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></Field>
          <Field label="Payment mode"><Select value={paymentMode} onChange={(value) => setPaymentMode(value as typeof paymentMode)}><option>Cash</option><option>UPI</option><option>Card</option></Select></Field>
        </div>
        {error && <p className="prescription-bulk-payment-error" role="alert">{error}</p>}
        <div className="prescription-bulk-payment-dialog-actions">
          <Button type="button" data-testid="button-cancel-prescription-bulk-payment" onClick={() => { setError(""); setBulkPaymentDialogOpen(false); }} disabled={recordPrescriptionPayments.isPending}>Cancel</Button>
          <Button type="button" variant="primary" data-testid="button-confirm-prescription-bulk-payment" onClick={recordAllOutstandingPayments} disabled={recordPrescriptionPayments.isPending || addPayment.isPending || outstandingInvoices.length < 2}>
            {recordPrescriptionPayments.isPending ? "Recording…" : "Record all payments"}
          </Button>
        </div>
      </section>
    </div>}
    {billsQuery.isError && <ErrorNotice error={billsQuery.error} fallback="Existing invoices could not be checked." />}
    {needsMedicineData && stockQuery.isError && <ErrorNotice error={stockQuery.error} fallback="Medicine stock could not be loaded." />}
    {needsMedicineData && medicinesQuery.isError && <ErrorNotice error={medicinesQuery.error} fallback="Medicine prices could not be loaded." />}
    {error && !paymentDialogOpen && !bulkPaymentDialogOpen && <ErrorNotice error={error} fallback="Category invoices could not be created." />}
  </section>;
}

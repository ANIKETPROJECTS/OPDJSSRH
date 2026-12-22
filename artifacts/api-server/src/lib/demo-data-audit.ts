import mongoose from "mongoose";
import { connectDatabase } from "./database";
import {
  AppointmentModel,
  BatchModel,
  BillModel,
  DemoSeedModel,
  MedicineModel,
  PatientModel,
  PrescriptionModel,
  PurchaseModel,
  ReturnModel,
  StockMovementModel,
  SupplierModel,
  TemplateModel,
} from "../modules";

type Row = Record<string, any>;

const problems = new Map<string, number>();
const fail = (key: string) => problems.set(key, (problems.get(key) ?? 0) + 1);
const id = (value: unknown) => value == null ? "" : String(value);
const sum = (values: unknown[]) => values.reduce<number>((total, value) => {
  const amount = Number(value);
  return total + (Number.isFinite(amount) ? amount : 0);
}, 0);

async function audit(): Promise<void> {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("The demo data audit is restricted to the Development environment.");
  }

  await connectDatabase();
  const marker = await DemoSeedModel.exists({ key: "bulk-demo-v3" });
  if (!marker) fail("expanded-seed-marker-missing");

  const [
    patients,
    appointments,
    prescriptions,
    templates,
    medicines,
    batches,
    suppliers,
    purchases,
    bills,
    returns,
    movements,
  ] = await Promise.all([
    PatientModel.find({ isDemo: true }).lean(),
    AppointmentModel.find({ isDemo: true }).lean(),
    PrescriptionModel.find({ isDemo: true }).lean(),
    TemplateModel.find({ isDemo: true }).lean(),
    MedicineModel.find({ isDemo: true }).lean(),
    BatchModel.find({ isDemo: true }).lean(),
    SupplierModel.find({ isDemo: true }).lean(),
    PurchaseModel.find({ isDemo: true }).lean(),
    BillModel.find({ isDemo: true }).lean(),
    ReturnModel.find({ isDemo: true }).lean(),
    StockMovementModel.find({ isDemo: true }).lean(),
  ]) as Row[][];

  const counts = {
    patients: patients.length,
    appointments: appointments.length,
    prescriptions: prescriptions.length,
    templates: templates.length,
    medicines: medicines.length,
    batches: batches.length,
    suppliers: suppliers.length,
    purchases: purchases.length,
    bills: bills.length,
    returns: returns.length,
    stockMovements: movements.length,
  };
  const expectedCounts = {
    patients: 84,
    appointments: 132,
    prescriptions: 58,
    templates: 12,
    medicines: 16,
    batches: 32,
    suppliers: 9,
    purchases: 9,
    bills: 96,
    returns: 4,
  };
  for (const [key, expected] of Object.entries(expectedCounts)) {
    if (counts[key as keyof typeof expectedCounts] < expected) fail(`unexpected-${key}-count`);
  }

  const invoiceCategoryCounts: Record<string, number> = {
    consultation: 0,
    procedure: 0,
    medicine: 0,
  };
  const invoicePrefixByCategory: Record<string, string> = {
    consultation: "SV-C-",
    procedure: "SV-P-",
    medicine: "SV-M-",
  };
  for (const bill of bills) {
    const category = String(bill.invoiceCategory);
    const prefix = invoicePrefixByCategory[category];
    if (!prefix) {
      fail("invoice-category");
      continue;
    }
    invoiceCategoryCounts[category] = (invoiceCategoryCounts[category] ?? 0) + 1;
    const date = String(bill.date);
    const expectedPrefix = `${prefix}${date.slice(2).replaceAll("-", "")}-`;
    if (!String(bill.invoiceNo).startsWith(expectedPrefix)) fail("invoice-category-number");
    const lines = Array.isArray(bill.lines) ? bill.lines as Row[] : [];
    const expectedLineType = category === "medicine" ? "medicine" : "service";
    if (lines.length !== 1 || lines[0]?.type !== expectedLineType) fail("invoice-category-lines");
  }
  for (const category of ["consultation", "procedure", "medicine"]) {
    if (invoiceCategoryCounts[category] !== 32) fail(`invoice-category-count-${category}`);
  }

  const visibleSeedText = [
    ...patients.flatMap((record) => [record.name, record.address, record.medicalHistory, record.currentMedicines, record.notes]),
    ...appointments.map((record) => record.note),
    ...prescriptions.flatMap((record) => [record.complaints, record.findings, record.diagnosis, record.advice,
      ...(Array.isArray(record.items) ? (record.items as Row[]).flatMap((item) => [item.dose, item.instructions]) : [])]),
    ...templates.flatMap((record) => [record.name, record.diagnosis, record.advice]),
    ...medicines.flatMap((record) => [record.name, record.genericName, record.manufacturer]),
    ...suppliers.flatMap((record) => [record.name, record.address]),
    ...returns.map((record) => record.reason),
  ].filter((value) => typeof value === "string").join(" ");
  if (/\b(demo|sample|synthetic)\b/i.test(visibleSeedText)) fail("visible-placeholder-text");

  const patientIds = new Set(patients.map((patient) => id(patient._id)));
  const appointmentIds = new Set(appointments.map((appointment) => id(appointment._id)));
  const medicineIds = new Set(medicines.map((medicine) => id(medicine._id)));
  const batchById = new Map(batches.map((batch) => [id(batch._id), batch]));
  const supplierIds = new Set(suppliers.map((supplier) => id(supplier._id)));
  const purchaseIds = new Set(purchases.map((purchase) => id(purchase._id)));
  const billById = new Map(bills.map((bill) => [id(bill._id), bill]));
  const billIds = new Set(billById.keys());
  const slotKeys = new Set<string>();
  const expectedStock = new Map<string, number>();

  for (const template of templates) {
    for (const item of (Array.isArray(template.items) ? template.items : []) as Row[]) {
      if (item.medicineId && !medicineIds.has(id(item.medicineId))) fail("template-medicine-reference");
    }
  }

  for (const appointment of appointments) {
    if (!patientIds.has(id(appointment.patientId))) fail("appointment-patient-reference");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(appointment.date))) fail("appointment-date-format");
    if (typeof appointment.slot === "string") {
      const key = `${appointment.date}|${appointment.slot}`;
      if (slotKeys.has(key)) fail("duplicate-appointment-slot");
      slotKeys.add(key);
    }
  }

  const appointmentsById = new Map(appointments.map((appointment) => [id(appointment._id), appointment]));
  for (const prescription of prescriptions) {
    if (!patientIds.has(id(prescription.patientId))) fail("prescription-patient-reference");
    if (prescription.appointmentId) {
      const appointment = appointmentsById.get(id(prescription.appointmentId));
      if (!appointment) fail("prescription-appointment-reference");
      else if (id(appointment.patientId) !== id(prescription.patientId)) fail("prescription-patient-mismatch");
    }
  }

  for (const batch of batches) {
    if (!medicineIds.has(id(batch.medicineId))) fail("batch-medicine-reference");
    if (Number(batch.quantity) < 0) fail("negative-batch-stock");
  }

  for (const purchase of purchases) {
    if (!supplierIds.has(id(purchase.supplierId))) fail("purchase-supplier-reference");
    const items = Array.isArray(purchase.items) ? purchase.items as Row[] : [];
    if (sum(items.map((item) => item.totalPaise)) !== Number(purchase.totalPaise)) fail("purchase-line-total");
    const paid = sum(Array.isArray(purchase.payments) ? (purchase.payments as Row[]).map((payment) => payment.amountPaise) : []);
    if (Number(purchase.totalPaise) !== Number(purchase.subtotalPaise) - Number(purchase.discountPaise) + Number(purchase.gstPaise)) {
      fail("purchase-grand-total");
    }
    if (paid < 0 || paid > Number(purchase.totalPaise)) fail("purchase-payment-total");
    for (const item of items) {
      const taxable = Math.max(0, Number(item.purchaseRatePaise) * Number(item.quantity) - Number(item.discountPaise ?? 0));
      const expectedGst = Math.round(taxable * Number(item.gstPercent) / 100);
      if (Number(item.totalPaise) !== taxable + expectedGst) fail("purchase-line-calculation");
      if (!medicineIds.has(id(item.medicineId))) fail("purchase-medicine-reference");
      const matchingBatch = batches.find((batch) =>
        id(batch.medicineId) === id(item.medicineId) && batch.batchNo === item.batchNo,
      );
      if (!matchingBatch) fail("purchase-batch-reference");
    }
  }

  const returnsByBill = new Map<string, number>();
  const returnsByPurchase = new Map<string, number>();
  for (const record of returns) {
    const referenceId = id(record.referenceId);
    if (record.type === "sale") {
      if (!billIds.has(referenceId)) fail("sale-return-bill-reference");
      returnsByBill.set(referenceId, (returnsByBill.get(referenceId) ?? 0) + Number(record.amountPaise));
    } else if (record.type === "purchase") {
      if (!purchaseIds.has(referenceId)) fail("purchase-return-reference");
      returnsByPurchase.set(referenceId, (returnsByPurchase.get(referenceId) ?? 0) + Number(record.amountPaise));
    } else {
      fail("return-type");
    }
    for (const item of (Array.isArray(record.items) ? record.items : []) as Row[]) {
      if (!batchById.has(id(item.batchId))) fail("return-batch-reference");
    }
  }

  for (const purchase of purchases) {
    const items = Array.isArray(purchase.items) ? purchase.items as Row[] : [];
    const paid = sum((Array.isArray(purchase.payments) ? purchase.payments : []).map((payment: Row) => payment.amountPaise));
    const adjustedTotal = Math.max(0, Number(purchase.totalPaise) - (returnsByPurchase.get(id(purchase._id)) ?? 0));
    const expectedStatus = paid >= adjustedTotal ? "Paid" : paid > 0 ? "Partial" : "Unpaid";
    if (sum(items.map((item) => item.totalPaise)) !== Number(purchase.totalPaise)) fail("purchase-total-mismatch");
    if (purchase.status !== expectedStatus) fail("purchase-status-mismatch");
  }

  for (const bill of bills) {
    if (!patientIds.has(id(bill.patientId))) fail("bill-patient-reference");
    if (bill.prescriptionId) {
      const prescription = prescriptions.find((item) => id(item._id) === id(bill.prescriptionId));
      if (!prescription) fail("bill-prescription-reference");
      else if (id(prescription.patientId) !== id(bill.patientId)) fail("bill-prescription-patient-mismatch");
    }
    const lines = Array.isArray(bill.lines) ? bill.lines as Row[] : [];
    if (sum(lines.map((line) => line.totalPaise)) !== Number(bill.totalPaise)) fail("bill-line-total");
    if (sum(lines.map((line) => line.gstPaise)) !== Number(bill.gstPaise)) fail("bill-tax-total");
    const paid = sum((Array.isArray(bill.payments) ? bill.payments : []).map((payment: Row) => payment.amountPaise));
    if (paid !== Number(bill.paidPaise)) fail("bill-payment-total");
    const returned = returnsByBill.get(id(bill._id)) ?? 0;
    const due = Math.max(0, Number(bill.totalPaise) - paid - returned);
    if (due !== Number(bill.duePaise)) fail("bill-due-total");
    const expectedStatus = returned >= Number(bill.totalPaise)
      ? "Returned"
      : due === 0 ? "Paid" : paid > 0 ? "Partial" : "Due";
    if (bill.status !== expectedStatus) fail("bill-status-mismatch");
    for (const line of lines) {
      const amount = Math.max(0, Number(line.unitPricePaise) * Number(line.quantity) - Number(line.discountPaise ?? 0));
      const taxable = line.priceIncludesGst
        ? Number(line.gstPercent) > 0 ? Math.round(amount * 100 / (100 + Number(line.gstPercent))) : amount
        : amount;
      const expectedGst = line.priceIncludesGst
        ? amount - taxable
        : Math.round(taxable * Number(line.gstPercent) / 100);
      const expectedTotal = line.priceIncludesGst ? amount : taxable + expectedGst;
      if (Number(line.gstPaise) !== expectedGst || Number(line.totalPaise) !== expectedTotal) {
        fail("bill-line-calculation");
      }
      if (line.type !== "medicine") continue;
      if (!medicineIds.has(id(line.medicineId))) fail("bill-medicine-reference");
      const batch = batchById.get(id(line.batchId));
      if (!batch) fail("bill-batch-reference");
      else if (id(batch.medicineId) !== id(line.medicineId)) fail("bill-batch-medicine-mismatch");
    }
  }

  for (const movement of movements) {
    const batch = batchById.get(id(movement.batchId));
    if (!batch) fail("movement-batch-reference");
    else if (id(batch.medicineId) !== id(movement.medicineId)) fail("movement-medicine-mismatch");
    expectedStock.set(id(movement.batchId), (expectedStock.get(id(movement.batchId)) ?? 0) + Number(movement.quantityChange));
    if (movement.referenceId && !billIds.has(id(movement.referenceId)) && !purchaseIds.has(id(movement.referenceId))) {
      fail("movement-reference");
    }
  }
  for (const batch of batches) {
    if ((expectedStock.get(id(batch._id)) ?? 0) !== Number(batch.quantity)) fail("stock-ledger-mismatch");
  }

  const result = {
    environment: "development",
    counts,
    invoiceCategoryCounts,
    audit: problems.size === 0 ? "passed" : "failed",
    issues: Object.fromEntries(problems),
  };
  console.log(JSON.stringify(result, null, 2));
  if (problems.size > 0) process.exitCode = 1;
}

audit()
  .catch((error: unknown) => {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error(JSON.stringify({ audit: "failed", errorName: name }));
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });

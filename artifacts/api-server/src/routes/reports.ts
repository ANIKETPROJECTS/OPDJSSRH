import { Router, type IRouter } from "express";
import mongoose from "mongoose";
import { paymentsInRange, type TimedPayment } from "../lib/collection-period";
import {
  AppointmentModel,
  PatientModel,
  PrescriptionModel,
  TemplateModel,
} from "../modules/clinical/models";
import { BillModel, ReturnModel } from "../modules/billing/models";
import { BatchModel, MedicineModel, PurchaseModel, StockMovementModel, SupplierModel } from "../modules/pharmacy/models";
import { ClinicSettingsModel } from "../modules/settings/models";
import { addDays, clinicDate, serialize } from "../lib/clinic-utils";
import { isDateOnly } from "../lib/report-date";

const router: IRouter = Router();

function sumPayments(payments: Array<{ amountPaise: number }>): number {
  return payments.reduce((sum, payment) => sum + payment.amountPaise, 0);
}

router.get("/dashboard", async (req, res): Promise<void> => {
  const today = clinicDate();
  const in90Days = addDays(today, 90);
  const [appointments, bills, medicines, batches, followups] = await Promise.all([
    AppointmentModel.find({ date: today }).select("status").lean(),
    BillModel.find({ status: { $ne: "Cancelled" }, "payments.paidAt": { $gte: new Date(`${today}T00:00:00+05:30`), $lte: new Date(`${today}T23:59:59.999+05:30`) } }).select("payments").lean(),
    MedicineModel.find({ active: true }).select("name reorderLevel").lean(),
    BatchModel.find({ quantity: { $gt: 0 }, expiry: { $lte: in90Days } }).select("quantity expiry").lean(),
    req.admin?.role === "admin"
      ? PrescriptionModel.countDocuments({ followUpDate: { $gte: today, $lte: addDays(today, 30) } })
      : Promise.resolve(0),
  ]);
  const lowStock = await BatchModel.aggregate([
    { $match: { expiry: { $gte: today } } },
    { $group: { _id: "$medicineId", quantity: { $sum: "$quantity" } } },
  ]);
  const quantityByMedicine = new Map(lowStock.map((entry) => [String(entry._id), entry.quantity]));
  const lowStockCount = medicines.filter((medicine) => {
    const quantity = quantityByMedicine.get(String(medicine._id)) ?? 0;
    return quantity <= medicine.reorderLevel;
  }).length;
  const collectionPaise = bills.reduce(
    (total, bill) => total + sumPayments(paymentsInRange(bill.payments as TimedPayment[], today, today)),
    0,
  );
  const count = (status: string) => appointments.filter((item) => item.status === status).length;
  res.json({
    date: today,
    appointmentCount: appointments.length,
    waitingCount: count("Waiting"),
    bookedCount: count("Booked"),
    inConsultationCount: count("In consultation"),
    completedCount: count("Completed"),
    collectionPaise,
    lowStockCount,
    expiringCount: batches.filter((batch) => batch.expiry >= today).length,
    expiredCount: batches.filter((batch) => batch.expiry < today).length,
    followupsDue: followups,
  });
});

router.get("/reports", async (req, res): Promise<void> => {
  const type = typeof req.query.type === "string" ? req.query.type : "";
  const from = typeof req.query.from === "string" ? req.query.from : "";
  const to = typeof req.query.to === "string" ? req.query.to : "";
  if (!isDateOnly(from) || !isDateOnly(to) || from > to) {
    res.status(400).json({ error: "Choose a valid date range." });
    return;
  }

  if (type === "collections") {
    const bills = await BillModel.find({
      status: { $ne: "Cancelled" },
      "payments.paidAt": { $gte: new Date(`${from}T00:00:00+05:30`), $lte: new Date(`${to}T23:59:59.999+05:30`) },
    }).lean();
    const byMode = new Map<string, number>();
    let medicinesPaise = 0;
    let servicesPaise = 0;
    let collectedPaise = 0;
    for (const bill of bills) {
      const lines = bill.lines as Array<{ type: string; totalPaise: number }>;
      const medicineAmount = lines
        .filter((line) => line.type === "medicine")
        .reduce((sum, line) => sum + line.totalPaise, 0);
      const serviceAmount = lines
        .filter((line) => line.type === "service")
        .reduce((sum, line) => sum + line.totalPaise, 0);
      const billLinesTotal = medicineAmount + serviceAmount;
      const rangePayments = paymentsInRange(bill.payments as TimedPayment[], from, to);
      const paid = sumPayments(rangePayments);
      collectedPaise += paid;
      if (billLinesTotal > 0) {
        medicinesPaise += Math.round(paid * medicineAmount / billLinesTotal);
        servicesPaise += paid - Math.round(paid * medicineAmount / billLinesTotal);
      }
      for (const payment of rangePayments) {
        byMode.set(payment.mode, (byMode.get(payment.mode) ?? 0) + payment.amountPaise);
      }
    }
    const items = [...byMode.entries()].map(([mode, amountPaise]) => ({ mode, amountPaise }));
    items.push({ mode: "Medicines", amountPaise: medicinesPaise }, { mode: "Services", amountPaise: servicesPaise });
    res.json({ items, total: items.length, collectedPaise, medicinesPaise, servicesPaise });
    return;
  }

  if (type === "sales-purchases-gst") {
    const [bills, purchases, returns] = await Promise.all([
      BillModel.find({ date: { $gte: from, $lte: to }, status: { $ne: "Cancelled" } }).lean(),
      PurchaseModel.find({ date: { $gte: from, $lte: to } }).lean(),
      ReturnModel.find({ createdAt: { $gte: new Date(`${from}T00:00:00+05:30`), $lte: new Date(`${to}T23:59:59+05:30`) } }).lean(),
    ]);
    const salesPaise = bills.reduce((sum, bill) => sum + bill.totalPaise, 0);
    const salesGstPaise = bills.reduce((sum, bill) => sum + bill.gstPaise, 0);
    const purchasesPaise = purchases.reduce((sum, purchase) => sum + purchase.totalPaise, 0);
    const purchaseGstPaise = purchases.reduce((sum, purchase) => sum + purchase.gstPaise, 0);
    const salesReturnsPaise = returns.filter((entry) => entry.type === "sale").reduce((sum, entry) => sum + entry.amountPaise, 0);
    const purchaseReturnsPaise = returns.filter((entry) => entry.type === "purchase").reduce((sum, entry) => sum + entry.amountPaise, 0);
    const items = [
      { label: "Sales", amountPaise: salesPaise, gstPaise: salesGstPaise },
      { label: "Sales returns (GST not separated)", amountPaise: salesReturnsPaise, gstPaise: null },
      { label: "Purchases", amountPaise: purchasesPaise, gstPaise: purchaseGstPaise },
      { label: "Purchase returns (GST not separated)", amountPaise: purchaseReturnsPaise, gstPaise: null },
    ];
    res.json({ items, total: items.length });
    return;
  }

  if (type === "stock") {
    const [medicines, batches] = await Promise.all([
      MedicineModel.find({ active: true }).sort({ name: 1 }).lean(),
      BatchModel.find().sort({ expiry: 1 }).lean(),
    ]);
    const today = clinicDate();
    const items = medicines.map((medicine) => {
      const medicineBatches = batches.filter((batch) => String(batch.medicineId) === String(medicine._id));
      const physicalQuantity = medicineBatches.reduce((sum, batch) => sum + batch.quantity, 0);
      const quantity = medicineBatches.filter((batch) => batch.expiry >= today).reduce((sum, batch) => sum + batch.quantity, 0);
      const valuationPaise = medicineBatches.reduce((sum, batch) => sum + (batch.packRatePaise == null
        ? batch.quantity * batch.purchaseRatePaise
        : Math.round(batch.quantity * batch.packRatePaise / (batch.packSize || 1))), 0);
      return {
        medicineId: String(medicine._id),
        medicine: medicine.name,
        quantity,
        physicalQuantity,
        valuationPaise,
        reorderLevel: medicine.reorderLevel,
        lowStock: quantity <= medicine.reorderLevel,
        batches: medicineBatches,
      };
    });
    res.json({ items: serialize(items), total: items.length });
    return;
  }

  if (type === "schedule-sales") {
    const bills = await BillModel.find({ date: { $gte: from, $lte: to }, status: { $ne: "Cancelled" } }).lean();
    const medicines = await MedicineModel.find({ schedule: { $in: ["H", "H1"] } }).select("name schedule").lean();
    const scheduleById = new Map(medicines.map((medicine) => [String(medicine._id), { name: medicine.name, schedule: medicine.schedule }]));
    const sales = new Map<string, { date: string; schedule: string; medicine: string; quantity: number; amountPaise: number }>();
    for (const bill of bills) {
      for (const line of bill.lines) {
        if (line.type !== "medicine" || !line.medicineId) continue;
        const medicine = scheduleById.get(String(line.medicineId));
        if (!medicine) continue;
        const key = `${bill.date}:${medicine.schedule}:${medicine.name}`;
        const current = sales.get(key) ?? { date: bill.date, schedule: medicine.schedule, medicine: medicine.name, quantity: 0, amountPaise: 0 };
        current.quantity += line.quantity;
        current.amountPaise += line.totalPaise;
        sales.set(key, current);
      }
    }
    const items = [...sales.values()].sort((a, b) => a.date.localeCompare(b.date) || a.medicine.localeCompare(b.medicine));
    res.json({ items, total: items.length });
    return;
  }

  if (type === "dues") {
    const [bills, purchases, suppliers, purchaseReturns] = await Promise.all([
      BillModel.find({ duePaise: { $gt: 0 }, status: { $ne: "Cancelled" } }).populate("patientId", "patientId title name").lean(),
      PurchaseModel.find().populate("supplierId", "name").lean(),
      SupplierModel.find().select("_id name").lean(),
      ReturnModel.find({ type: "purchase" }).select("referenceId amountPaise").lean(),
    ]);
    const returnedByPurchase = new Map<string, number>();
    for (const entry of purchaseReturns) {
      const key = String(entry.referenceId);
      returnedByPurchase.set(key, (returnedByPurchase.get(key) ?? 0) + entry.amountPaise);
    }
    const supplierDue = new Map<string, number>();
    for (const purchase of purchases) {
      const id = String((purchase.supplierId as unknown as { _id: mongoose.Types.ObjectId })._id ?? purchase.supplierId);
      const returned = returnedByPurchase.get(String(purchase._id)) ?? 0;
      supplierDue.set(id, (supplierDue.get(id) ?? 0) + Math.max(0, purchase.totalPaise - sumPayments(purchase.payments) - returned));
    }
    const items = [
      ...bills.map((bill) => ({ kind: "patient", invoiceNo: bill.invoiceNo, party: (bill.patientId as unknown as { name: string } | null)?.name ?? bill.walkInName, duePaise: bill.duePaise })),
      ...suppliers.map((supplier) => ({ kind: "supplier", party: supplier.name, duePaise: supplierDue.get(String(supplier._id)) ?? 0 })),
    ].filter((entry) => entry.duePaise > 0);
    res.json({ items, total: items.length });
    return;
  }

  if (type === "appointments") {
    const appointments = await AppointmentModel.find({ date: { $gte: from, $lte: to } }).populate("patientId", "patientId title name").lean();
    const statusCounts = new Map<string, number>();
    const patientIds = [...new Set(appointments.map((appointment) =>
      String((appointment.patientId as unknown as { _id: mongoose.Types.ObjectId })._id ?? appointment.patientId),
    ))].map((id) => new mongoose.Types.ObjectId(id));
    const firstAppointmentRows = patientIds.length
      ? await AppointmentModel.aggregate([
          { $match: { patientId: { $in: patientIds } } },
          { $group: { _id: "$patientId", firstDate: { $min: "$date" } } },
        ])
      : [];
    const firstDateByPatient = new Map(firstAppointmentRows.map((entry) => [String(entry._id), entry.firstDate as string]));
    const firstVisits = new Set<string>();
    for (const appointment of appointments) {
      statusCounts.set(appointment.status, (statusCounts.get(appointment.status) ?? 0) + 1);
      const patientId = String((appointment.patientId as unknown as { _id: mongoose.Types.ObjectId })._id ?? appointment.patientId);
      if (firstDateByPatient.get(patientId) === appointment.date) firstVisits.add(patientId);
    }
    const items = [
      ...[...statusCounts.entries()].map(([status, count]) => ({ type: "status", label: status, count })),
      { type: "visit", label: "New patients", count: firstVisits.size },
      { type: "visit", label: "Repeat appointments", count: Math.max(0, appointments.length - firstVisits.size) },
    ];
    res.json({ items, total: items.length });
    return;
  }

  res.status(400).json({ error: "Choose a supported report type." });
});

router.get("/export", async (_req, res): Promise<void> => {
  const [
    settings,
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
    stockMovements,
  ] = await Promise.all([
    ClinicSettingsModel.findOne({ key: "primary" }).lean(),
    PatientModel.find().lean(),
    AppointmentModel.find().lean(),
    PrescriptionModel.find().lean(),
    TemplateModel.find().lean(),
    MedicineModel.find().lean(),
    BatchModel.find().lean(),
    SupplierModel.find().lean(),
    PurchaseModel.find().lean(),
    BillModel.find().lean(),
    ReturnModel.find().lean(),
    StockMovementModel.find().lean(),
  ]);
  res.json(serialize({
    exportedAt: new Date().toISOString(),
    timezone: "Asia/Kolkata",
    settings,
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
    stockMovements,
  }));
});

export default router;

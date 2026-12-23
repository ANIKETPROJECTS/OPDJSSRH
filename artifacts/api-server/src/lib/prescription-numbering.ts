import { clinicDate, nextPrescriptionNumber } from "./clinic-utils";
import { formatPrescriptionNumber } from "./prescription-number-format.mjs";
import { PrescriptionModel } from "../modules/clinical/models";

export async function backfillPrescriptionNumbers(): Promise<number> {
  const prescriptions = await PrescriptionModel.find({})
    .select("_id previousId createdAt createdLocalDate prescriptionNo")
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  const numberById = new Map<string, string>();
  let updated = 0;

  for (const prescription of prescriptions) {
    const id = String(prescription._id);
    const existingNumber = typeof prescription.prescriptionNo === "string" ? prescription.prescriptionNo.trim() : "";
    if (existingNumber) {
      numberById.set(id, existingNumber);
      continue;
    }

    const parentId = prescription.previousId ? String(prescription.previousId) : "";
    const timestamp = prescription.createdAt instanceof Date ? prescription.createdAt : new Date();
    const prescriptionNo = (parentId ? numberById.get(parentId) : undefined)
      ?? await nextPrescriptionNumber(prescription.createdLocalDate || clinicDate(timestamp), timestamp);

    await PrescriptionModel.updateOne(
      {
        _id: prescription._id,
        $or: [
          { prescriptionNo: { $exists: false } },
          { prescriptionNo: null },
          { prescriptionNo: "" },
        ],
      },
      { $set: { prescriptionNo } },
    );
    numberById.set(id, prescriptionNo);
    updated += 1;
  }

  return updated;
}

type PrescriptionNumberRow = {
  _id: unknown;
  previousId?: unknown;
  createdAt?: unknown;
  createdLocalDate?: string;
  prescriptionNo?: string;
};

function timestampFor(row: PrescriptionNumberRow): Date {
  if (row.createdAt instanceof Date && !Number.isNaN(row.createdAt.getTime())) return row.createdAt;
  const date = row.createdLocalDate && /^\d{4}-\d{2}-\d{2}$/.test(row.createdLocalDate)
    ? row.createdLocalDate
    : clinicDate();
  return new Date(`${date}T12:00:00+05:30`);
}

export async function migratePrescriptionNumbers(): Promise<number> {
  const prescriptions = await PrescriptionModel.find({})
    .select("_id previousId createdAt createdLocalDate prescriptionNo")
    .sort({ createdAt: 1, _id: 1 })
    .lean() as PrescriptionNumberRow[];
  const rootById = new Map<string, string>();
  const groups = new Map<string, PrescriptionNumberRow[]>();

  for (const prescription of prescriptions) {
    const id = String(prescription._id);
    const parentId = prescription.previousId ? String(prescription.previousId) : "";
    const rootId = parentId ? rootById.get(parentId) ?? parentId : id;
    rootById.set(id, rootId);
    const group = groups.get(rootId) ?? [];
    group.push(prescription);
    groups.set(rootId, group);
  }

  const newFormat = /^RX\d{12}$/;
  const reservedNumbers = new Set(
    prescriptions
      .map((prescription) => prescription.prescriptionNo?.trim() ?? "")
      .filter((value) => newFormat.test(value)),
  );
  const assignedNumbers = new Set<string>();
  const updates: { id: unknown; prescriptionNo: string }[] = [];

  for (const group of groups.values()) {
    const existingNumber = group.find((prescription) => newFormat.test(prescription.prescriptionNo?.trim() ?? ""))?.prescriptionNo?.trim();
    let nextNumber = existingNumber && !assignedNumbers.has(existingNumber) ? existingNumber : "";

    if (!nextNumber) {
      const first = group[0]!;
      const timestamp = timestampFor(first);
      const date = first.createdLocalDate && /^\d{4}-\d{2}-\d{2}$/.test(first.createdLocalDate)
        ? first.createdLocalDate
        : clinicDate(timestamp);
      let candidateTimestamp = timestamp;
      let candidate = formatPrescriptionNumber(date, candidateTimestamp);
      let offset = 0;
      while (reservedNumbers.has(candidate) || assignedNumbers.has(candidate)) {
        offset += 1;
        if (offset > 86_400) throw new Error("Unable to allocate a unique migrated prescription number.");
        candidateTimestamp = new Date(timestamp.getTime() + offset * 1000);
        candidate = formatPrescriptionNumber(date, candidateTimestamp);
      }
      nextNumber = candidate;
    }

    assignedNumbers.add(nextNumber);
    for (const prescription of group) {
      if (prescription.prescriptionNo?.trim() !== nextNumber) {
        updates.push({ id: prescription._id, prescriptionNo: nextNumber });
      }
    }
  }

  if (updates.length) {
    await PrescriptionModel.bulkWrite(updates.map(({ id, prescriptionNo }) => ({
      updateOne: { filter: { _id: id }, update: { $set: { prescriptionNo } } },
    })));
  }
  return updates.length;
}

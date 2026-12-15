import { clinicDate, nextPrescriptionNumber } from "./clinic-utils";
import { PrescriptionModel } from "../modules/clinical/models";

export async function backfillPrescriptionNumbers(): Promise<number> {
  const prescriptions = await PrescriptionModel.find({})
    .select("_id previousId createdLocalDate prescriptionNo")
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
    const prescriptionNo = (parentId ? numberById.get(parentId) : undefined)
      ?? await nextPrescriptionNumber(prescription.createdLocalDate || clinicDate());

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

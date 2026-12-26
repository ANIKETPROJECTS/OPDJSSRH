import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useListMedicines, useUpdatePrescription, type PrescriptionInput } from "@workspace/api-client-react";
import { ClinicServiceSelector } from "./clinic-service-selector";
import { Button, ErrorNotice, Field, LoadingBlock, Notice, errorMessage, number, record, rows, text, type ApiRow } from "./clinic-ui";
import { emptyRxItem, PrescriptionMedicineEditor, type RxItemDraft } from "./prescription-medicine-editor";

function prescriptionItems(prescription: ApiRow): RxItemDraft[] {
  const items = Array.isArray(prescription.items) ? prescription.items.map(record) : [];
  if (!items.length) return [emptyRxItem()];
  return items.map((item) => ({
    medicineId: text(item.medicineId) || null,
    medicineName: text(item.medicineName),
    dose: text(item.dose),
    frequency: text(item.frequency, "1-0-0"),
    timing: text(item.timing),
    duration: text(item.duration, "7 days"),
    quantity: number(item.quantity, 1),
    instructions: text(item.instructions),
    purchaseSource: text(item.purchaseSource) === "outside" ? "outside" : "clinic",
  }));
}

function prescriptionPatientId(prescription: ApiRow): string {
  const patient = record(prescription.patientId);
  return text(patient._id, text(prescription.patientId));
}

function prescriptionAppointmentId(prescription: ApiRow): string | null {
  const appointment = record(prescription.appointmentId);
  return text(appointment._id, text(prescription.appointmentId)) || null;
}

export function ReceptionPrescriptionForm({
  prescription,
  services,
  onCancel,
  onSaved,
}: {
  prescription: ApiRow;
  services: ApiRow[];
  onCancel: () => void;
  onSaved: (saved: ApiRow) => void;
}) {
  const queryClient = useQueryClient();
  const prescriptionId = text(prescription._id);
  const [complaints, setComplaints] = useState(text(prescription.complaints));
  const [findings, setFindings] = useState(text(prescription.findings));
  const [diagnosis, setDiagnosis] = useState(text(prescription.diagnosis));
  const [advice, setAdvice] = useState(text(prescription.advice));
  const [followUpDate, setFollowUpDate] = useState(text(prescription.followUpDate));
  const [serviceIds, setServiceIds] = useState<string[]>(Array.isArray(prescription.serviceIds) ? prescription.serviceIds.map(String) : []);
  const [items, setItems] = useState<RxItemDraft[]>(() => prescriptionItems(prescription));
  const [formError, setFormError] = useState("");
  const medicinesQuery = useListMedicines({});
  const updatePrescription = useUpdatePrescription();
  const medicines = rows(medicinesQuery.data).filter((medicine) => medicine.active !== false);
  const activeServices = services.filter((service) => service.active !== false);
  const inactiveSelectedServices = serviceIds
    .filter((id) => !activeServices.some((service) => text(service.id) === id))
    .map((id) => ({ id, name: text(services.find((service) => text(service.id) === id)?.name, id) }));

  function toggleService(id: string, selected: boolean) {
    setServiceIds((current) => selected
      ? current.includes(id) ? current : [...current, id]
      : current.filter((value) => value !== id));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const completedItems = items.filter((item) => item.medicineName.trim());
    const incomplete = completedItems.find((item) =>
      !item.dose.trim() ||
      !item.frequency.trim() ||
      !item.duration.trim() ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 10000,
    );
    if (incomplete) {
      setFormError("Complete the dose, frequency, duration, and quantity for each medicine.");
      return;
    }
    if (items.some((item) => !item.medicineName.trim() && (
      item.dose.trim() ||
      item.timing.trim() ||
      item.instructions.trim() ||
      item.quantity !== 7 ||
      item.frequency !== "1-0-0" ||
      item.duration !== "7 days"
    ))) {
      setFormError("Choose a medicine for each started medicine row.");
      return;
    }
    if (inactiveSelectedServices.length) {
      setFormError("Remove inactive clinic services before saving this prescription.");
      return;
    }

    const data: PrescriptionInput = {
      patientId: prescriptionPatientId(prescription),
      appointmentId: prescriptionAppointmentId(prescription),
      complaints: complaints.trim(),
      findings: findings.trim(),
      diagnosis: diagnosis.trim(),
      advice: advice.trim(),
      followUpDate: followUpDate || null,
      serviceIds,
      items: completedItems.map((item) => ({
        medicineId: item.medicineId,
        medicineName: item.medicineName.trim(),
        dose: item.dose.trim(),
        frequency: item.frequency.trim(),
        timing: item.timing.trim(),
        duration: item.duration.trim(),
        quantity: item.quantity,
        instructions: item.instructions.trim(),
        purchaseSource: item.purchaseSource ?? "clinic",
      })),
    };
    updatePrescription.mutate({ id: prescriptionId, data }, {
      onSuccess: (result) => {
        void queryClient.invalidateQueries();
        onSaved(record(result));
      },
      onError: (error) => setFormError(errorMessage(error, "Prescription could not be saved.")),
    });
  }

  return <section className="prescription-reception-edit-panel" aria-labelledby="reception-prescription-edit-title" data-testid="panel-reception-prescription-edit">
    <div className="mb-4">
      <h2 id="reception-prescription-edit-title" className="text-lg font-semibold">Edit prescription</h2>
      <p className="mt-1 text-sm text-muted-foreground">Reception changes are available before invoices are created. The doctor’s handwritten page stays unchanged.</p>
    </div>
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Complaints"><textarea className="input-control min-h-24 resize-y" maxLength={4000} value={complaints} onChange={(event) => setComplaints(event.target.value)} /></Field>
        <Field label="Findings"><textarea className="input-control min-h-24 resize-y" maxLength={4000} value={findings} onChange={(event) => setFindings(event.target.value)} /></Field>
        <Field label="Diagnosis"><textarea className="input-control min-h-24 resize-y" maxLength={4000} value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} /></Field>
        <Field label="Advice"><textarea className="input-control min-h-24 resize-y" maxLength={4000} value={advice} onChange={(event) => setAdvice(event.target.value)} /></Field>
        <Field label="Follow-up date"><input className="input-control" type="date" value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} /></Field>
      </div>

      <section className="space-y-3" aria-labelledby="reception-prescription-services-title">
        <div>
          <h3 id="reception-prescription-services-title" className="text-base font-semibold">Consultation and procedures</h3>
          <p className="text-sm text-muted-foreground">Select the clinic services to add to this prescription.</p>
        </div>
        <ClinicServiceSelector
          services={activeServices}
          selectedIds={serviceIds}
          onToggle={toggleService}
          showPrices={false}
          testId="reception-prescription-service"
        />
        {inactiveSelectedServices.map((service) => <Notice key={service.id} type="warning">
          {service.name} is inactive. Remove it before saving.
          <Button type="button" className="ml-2" onClick={() => setServiceIds((current) => current.filter((id) => id !== service.id))}>Remove service</Button>
        </Notice>)}
      </section>

      {medicinesQuery.isError
        ? <div><ErrorNotice error={medicinesQuery.error} fallback="Pharmacy medicines could not be loaded." /><Button type="button" className="mt-2" onClick={() => void medicinesQuery.refetch()}>Retry medicines</Button></div>
        : medicinesQuery.isLoading
          ? <LoadingBlock label="Loading medicine catalog" />
          : <PrescriptionMedicineEditor
              items={items}
              medicines={medicines}
              onChange={setItems}
              medicinesLoading={medicinesQuery.isLoading}
              medicinesError={medicinesQuery.isError}
              onRetry={() => void medicinesQuery.refetch()}
            />}

      {formError && <ErrorNotice error={formError} fallback="Prescription could not be saved." />}
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button type="submit" variant="primary" disabled={updatePrescription.isPending}>
          {updatePrescription.isPending ? "Saving prescription…" : "Save prescription"}
        </Button>
        <Button type="button" onClick={onCancel} disabled={updatePrescription.isPending}>Cancel</Button>
      </div>
    </form>
  </section>;
}

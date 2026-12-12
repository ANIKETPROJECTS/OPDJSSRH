import { useState } from "react";
import { CalendarDays, ChevronDown, FileText, ReceiptText } from "lucide-react";
import { Link } from "wouter";
import { type ApiRow, DemoTag, StatusPill, displayDate, money, number, record, text } from "./clinic-ui";

type HistoryKind = "appointment" | "prescription" | "bill";

function Detail({ label, value }: { label: string; value: unknown }) {
  const content = text(value);
  if (!content) return null;
  return <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="mt-1 whitespace-pre-wrap text-sm">{content}</dd></div>;
}

function ItemList({ items, billing = false }: { items: ApiRow[]; billing?: boolean }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">No items recorded.</p>;
  return <div className="overflow-x-auto"><table className="data-table w-full"><thead><tr><th>{billing ? "Item" : "Medicine"}</th><th>{billing ? "Quantity" : "Directions"}</th><th>{billing ? "Amount" : "Duration / quantity"}</th></tr></thead><tbody>
    {items.map((item, index) => <tr key={index}><td className="font-medium">{text(billing ? item.name : item.medicineName, "—")}</td><td>{billing ? number(item.quantity) : [text(item.dose), text(item.frequency), text(item.timing), text(item.instructions)].filter(Boolean).join(" · ") || "—"}</td><td>{billing ? money(number(item.totalPaise)) : [text(item.duration), item.quantity ? `Qty ${number(item.quantity)}` : ""].filter(Boolean).join(" · ") || "—"}</td></tr>)}
  </tbody></table></div>;
}

export function PatientHistory({ events, patientId }: { events: ApiRow[]; patientId: string }) {
  const [filter, setFilter] = useState<HistoryKind | "all">("all");
  const filters: { value: HistoryKind | "all"; label: string }[] = [
    { value: "all", label: "All records" }, { value: "appointment", label: "Appointments" },
    { value: "prescription", label: "Prescriptions" }, { value: "bill", label: "Invoices" },
  ];
  const visible = events.filter((event) => filter === "all" || event.kind === filter);
  return <div>
    <div className="mb-4 flex flex-wrap gap-2" aria-label="Filter patient history">
      {filters.map(({ value, label }) => <button key={value} type="button" data-testid={`filter-history-${value}`} aria-pressed={filter === value} onClick={() => setFilter(value)} className={filter === value ? "button-primary" : "button-secondary"}>{label} <span className="ml-1 opacity-75">{value === "all" ? events.length : events.filter((event) => event.kind === value).length}</span></button>)}
    </div>
    {!visible.length ? <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No {filter === "all" ? "history" : filter === "bill" ? "invoices" : `${filter}s`} recorded for this patient.</p> : <div className="space-y-3">
      {visible.map((event, index) => {
        const data = record(event.data);
        const kind = text(event.kind) as HistoryKind;
        const eventId = text(data._id, String(index));
        const Icon = kind === "appointment" ? CalendarDays : kind === "prescription" ? FileText : ReceiptText;
        const title = kind === "appointment" ? text(data.type, "Appointment") : kind === "prescription" ? "Prescription" : `Invoice ${text(data.invoiceNo)}`;
        const subtitle = kind === "appointment" ? text(data.slot) || text(data.scheduledSlot) || text(data.token, "Walk-in") : kind === "prescription" ? text(data.diagnosis, "No diagnosis recorded") : `Total ${money(number(data.totalPaise))} · Due ${money(number(data.duePaise))}`;
        const items = Array.isArray(kind === "bill" ? data.lines : data.items) ? (kind === "bill" ? data.lines : data.items) as ApiRow[] : [];
        return <details key={`${kind}-${eventId}`} className="group rounded-xl border border-border bg-white" data-testid={`history-${kind}-${eventId}`}>
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-primary"><Icon size={19} /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">{title} <DemoTag value={data.isDemo} /></span><span className="mt-1 block text-sm text-muted-foreground">{subtitle}</span></span>
            {kind !== "prescription" && !!text(data.status) && <StatusPill value={text(data.status)} />}
            <span className="text-sm text-muted-foreground">{displayDate(event.date)}</span><ChevronDown size={18} className="text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-5 border-t border-border px-4 py-5">
            {kind === "appointment" && <><dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Detail label="Visit type" value={data.type} /><Detail label="Status" value={data.status} /><Detail label="Token" value={data.token} /><Detail label="Time" value={text(data.slot) || text(data.scheduledSlot) || "Walk-in"} /><Detail label="Visit note" value={data.note} /><Detail label="Cancellation reason" value={data.cancelReason} /></dl>
              {Array.isArray(data.history) && data.history.length > 0 && <div><h4 className="mb-2 text-sm font-semibold">Appointment changes</h4><div className="space-y-2 border-l-2 border-border pl-3">{(data.history as ApiRow[]).map((change, i) => <p key={i} className="text-sm text-muted-foreground">{[text(change.action), text(change.status), text(change.date) ? displayDate(change.date) : "", text(change.slot), text(change.reason)].filter(Boolean).join(" · ")}</p>)}</div></div>}
            </>}
            {kind === "prescription" && <><dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Detail label="Diagnosis" value={data.diagnosis} /><Detail label="Complaints" value={data.complaints} /><Detail label="Findings" value={data.findings} /><Detail label="Procedures" value={data.procedures} /><Detail label="Investigations" value={data.investigations} /><Detail label="Advice" value={data.advice} /><Detail label="Follow-up" value={text(data.followUpDate) ? displayDate(data.followUpDate) : ""} /><Detail label="Version" value={data.version == null ? "" : String(data.version)} /></dl><div><h4 className="mb-2 text-sm font-semibold">Medicines</h4><ItemList items={items} /></div><Link href={`/prescriptions?patientId=${encodeURIComponent(patientId)}`} className="button-secondary">Open patient prescriptions</Link></>}
            {kind === "bill" && <><div><h4 className="mb-2 text-sm font-semibold">Invoice items</h4><ItemList items={items} billing /></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[["Total", data.totalPaise], ["Discount", data.discountPaise], ["Paid", data.paidPaise], ["Due", data.duePaise]].map(([label, amount]) => <div key={String(label)}><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label as string}</p><p className="mt-1 font-semibold">{money(number(amount))}</p></div>)}</div>
              {Array.isArray(data.payments) && data.payments.length > 0 && <div><h4 className="mb-2 text-sm font-semibold">Payments</h4><div className="space-y-1">{(data.payments as ApiRow[]).map((payment, i) => <p key={i} className="text-sm">{text(payment.mode)} · {money(number(payment.amountPaise))}{text(payment.paidAt) ? ` · ${new Date(text(payment.paidAt)).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""}</p>)}</div></div>}
              {Array.isArray(data.returns) && data.returns.length > 0 && <div><h4 className="mb-2 text-sm font-semibold">Returns</h4>{(data.returns as ApiRow[]).map((entry, i) => <p key={i} className="text-sm">{money(number(entry.amountPaise))} · {text(entry.reason, "Return")}</p>)}</div>}
              {number(data.refundDuePaise) > 0 && <p className="text-sm font-semibold text-destructive">Refund to handle: {money(number(data.refundDuePaise))}</p>}<Detail label="Cancellation reason" value={data.cancelReason} />
            </>}
          </div>
        </details>;
      })}
    </div>}
  </div>;
}

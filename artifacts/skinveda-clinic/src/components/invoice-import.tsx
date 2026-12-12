import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useListMedicines, useListSuppliers } from "@workspace/api-client-react";
import { AlertTriangle, ExternalLink, FileText, FileUp, LoaderCircle, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";
import { Button, Notice, Panel, Select, rows, text } from "./clinic-ui";

type Num = number | null;
type Str = string | null;

export type InvoiceItem = {
  hsn_code: Str; product_name: Str; quantity: Num; free_quantity: Num; unit: Str; pack_size: Str;
  batch_number: Str; manufacturing_date: Str; expiry_date: Str; discount_percentage: Num; discount_amount: Num;
  gst_percentage: Num; cgst_percentage: Num; sgst_percentage: Num; igst_percentage: Num;
  mrp: Num; ptr: Num; pts: Num; rate: Num; amount: Num;
};
export type TaxSlab = { gst_percentage: Num; taxable_value: Num; cgst_amount: Num; sgst_amount: Num; igst_amount: Num; total_tax: Num };
export type InvoiceData = {
  supplier_details: { supplier_name: Str; supplier_address: Str; gstin: Str; phone: Str; email: Str; drug_license_number: Str; fssai_license_number: Str };
  invoice_details: { invoice_type: Str; invoice_number: Str; invoice_date: Str; due_date: Str; sale_type: Str; invoice_copy_type: Str };
  items: InvoiceItem[];
  tax_summary: { taxable_value: Num; cgst_amount: Num; sgst_amount: Num; igst_amount: Num; total_gst: Num; other_tax: Num; total_discount: Num; tax_slabs: TaxSlab[] };
  invoice_totals: { subtotal: Num; discount: Num; taxable_amount: Num; total_gst: Num; round_off: Num; grand_total: Num; amount_in_words: Str };
};

const ITEM_TEXT = ["hsn_code", "product_name", "unit", "pack_size", "batch_number", "manufacturing_date", "expiry_date"] as const;
const ITEM_NUM = ["quantity", "free_quantity", "discount_percentage", "discount_amount", "gst_percentage", "cgst_percentage", "sgst_percentage", "igst_percentage", "mrp", "ptr", "pts", "rate", "amount"] as const;
const SLAB_NUM = ["gst_percentage", "taxable_value", "cgst_amount", "sgst_amount", "igst_amount", "total_tax"] as const;

const str = (v: unknown): Str => (typeof v === "string" && v.trim() !== "" ? v : typeof v === "number" ? String(v) : null);
const num = (v: unknown): Num => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") { const n = Number(v.replace(/,/g, "")); return Number.isFinite(n) ? n : null; }
  return null;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? v as Record<string, unknown> : {});

function emptyItem(): InvoiceItem {
  const item = {} as Record<string, unknown>;
  ITEM_TEXT.forEach((k) => { item[k] = null; });
  ITEM_NUM.forEach((k) => { item[k] = null; });
  return item as InvoiceItem;
}
function emptySlab(): TaxSlab { return { gst_percentage: null, taxable_value: null, cgst_amount: null, sgst_amount: null, igst_amount: null, total_tax: null }; }

function normalize(raw: unknown): InvoiceData {
  const r = obj(raw); const s = obj(r.supplier_details); const i = obj(r.invoice_details); const t = obj(r.tax_summary); const tt = obj(r.invoice_totals);
  return {
    supplier_details: { supplier_name: str(s.supplier_name), supplier_address: str(s.supplier_address), gstin: str(s.gstin), phone: str(s.phone), email: str(s.email), drug_license_number: str(s.drug_license_number), fssai_license_number: str(s.fssai_license_number) },
    invoice_details: { invoice_type: str(i.invoice_type), invoice_number: str(i.invoice_number), invoice_date: str(i.invoice_date), due_date: str(i.due_date), sale_type: str(i.sale_type), invoice_copy_type: str(i.invoice_copy_type) },
    items: (Array.isArray(r.items) ? r.items : []).map((raw) => {
      const o = obj(raw); const item = emptyItem() as unknown as Record<string, unknown>;
      ITEM_TEXT.forEach((k) => { item[k] = str(o[k]); });
      ITEM_NUM.forEach((k) => { item[k] = num(o[k]); });
      return item as unknown as InvoiceItem;
    }),
    tax_summary: {
      taxable_value: num(t.taxable_value), cgst_amount: num(t.cgst_amount), sgst_amount: num(t.sgst_amount), igst_amount: num(t.igst_amount),
      total_gst: num(t.total_gst), other_tax: num(t.other_tax), total_discount: num(t.total_discount),
      tax_slabs: (Array.isArray(t.tax_slabs) ? t.tax_slabs : []).map((raw) => { const o = obj(raw); const slab = emptySlab() as unknown as Record<string, unknown>; SLAB_NUM.forEach((k) => { slab[k] = num(o[k] ?? (k === "gst_percentage" ? o.rate : undefined)); }); return slab as unknown as TaxSlab; }),
    },
    invoice_totals: { subtotal: num(tt.subtotal), discount: num(tt.discount), taxable_amount: num(tt.taxable_amount), total_gst: num(tt.total_gst), round_off: num(tt.round_off), grand_total: num(tt.grand_total), amount_in_words: str(tt.amount_in_words) },
  };
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, credentials: "include" });
  const body = await res.text();
  let parsed: unknown = null;
  try { parsed = body ? JSON.parse(body) : null; } catch { parsed = body; }
  if (res.status === 401) window.dispatchEvent(new Event("skinveda:session-expired"));
  if (!res.ok) {
    const o = obj(parsed);
    throw Object.assign(new Error(text(o.error) || text(o.message) || (typeof parsed === "string" && parsed) || `Request failed (${res.status})`), {extractionId: text(o.id)});
  }
  return parsed as T;
}

/* ---------- compact inputs ---------- */
const cell = "w-full min-w-0 rounded-md border border-[#d1d5db] bg-white px-2 py-1 text-[13px] leading-5 text-foreground placeholder:text-[#b5bab8] hover:border-[#9ca3af] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/10";

function TextIn({ value, onChange, label, className = "", testId, placeholder }: { value: Str; onChange: (v: Str) => void; label: string; className?: string; testId?: string; placeholder?: string }) {
  return <input aria-label={label} data-testid={testId} className={`${cell} ${className}`} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)} />;
}

function NumIn({ value, onChange, label, className = "", testId }: { value: Num; onChange: (v: Num) => void; label: string; className?: string; testId?: string }) {
  const [draft, setDraft] = useState(value === null ? "" : String(value));
  const last = useRef<Num>(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setDraft(value === null ? "" : String(value)); } }, [value]);
  const invalid = draft.trim() !== "" && num(draft) === null;
  return <input aria-label={label} aria-invalid={invalid || undefined} data-testid={testId} inputMode="decimal" className={`${cell} text-right tabular-nums ${invalid ? "border-destructive" : ""} ${className}`} value={draft}
    onChange={(e) => { const v = e.target.value; setDraft(v); const n = num(v); last.current = n; onChange(n); }} />;
}

function Labeled({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}><span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-[.06em] text-muted-foreground">{label}</span>{children}</div>;
}

function Section({ n, title, aside, children }: { n: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-white" aria-label={title}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[#f8f7f3] px-4 py-2.5 rounded-t-xl">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><span className="font-mono text-[11px] text-primary">{n}</span>{title}</h3>
        {aside}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

const ITEM_COLS: Array<{ key: keyof InvoiceItem; label: string; w: string; num?: boolean }> = [
  { key: "product_name", label: "Product", w: "min-w-[200px]" },
  { key: "hsn_code", label: "HSN", w: "min-w-[86px]" },
  { key: "batch_number", label: "Batch", w: "min-w-[96px]" },
  { key: "manufacturing_date", label: "Mfg", w: "min-w-[86px]" },
  { key: "expiry_date", label: "Expiry", w: "min-w-[86px]" },
  { key: "pack_size", label: "Pack", w: "min-w-[70px]" },
  { key: "unit", label: "Unit", w: "min-w-[62px]" },
  { key: "quantity", label: "Qty", w: "min-w-[64px]", num: true },
  { key: "free_quantity", label: "Free", w: "min-w-[60px]", num: true },
  { key: "mrp", label: "MRP", w: "min-w-[78px]", num: true },
  { key: "ptr", label: "PTR", w: "min-w-[78px]", num: true },
  { key: "pts", label: "PTS", w: "min-w-[78px]", num: true },
  { key: "rate", label: "Rate", w: "min-w-[78px]", num: true },
  { key: "discount_percentage", label: "Disc %", w: "min-w-[64px]", num: true },
  { key: "discount_amount", label: "Disc amt", w: "min-w-[78px]", num: true },
  { key: "gst_percentage", label: "GST %", w: "min-w-[60px]", num: true },
  { key: "cgst_percentage", label: "CGST %", w: "min-w-[60px]", num: true },
  { key: "sgst_percentage", label: "SGST %", w: "min-w-[60px]", num: true },
  { key: "igst_percentage", label: "IGST %", w: "min-w-[60px]", num: true },
  { key: "amount", label: "Amount", w: "min-w-[92px]", num: true },
];

const inr = (v: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(v);

export function InvoiceImport({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const suppliersQuery = useListSuppliers();
  const medicinesQuery = useListMedicines({ includeInactive: true });
  const suppliers = rows(suppliersQuery.data);
  const medicines = rows(medicinesQuery.data);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [extractionId, setExtractionId] = useState("");
  const [data, setData] = useState<InvoiceData | null>(null);
  const [phase, setPhase] = useState<"idle" | "extracting" | "review" | "saving">("idle");
  const [error, setError] = useState("");
  const [confirmRetry, setConfirmRetry] = useState(false);
  const [supplierChoice, setSupplierChoice] = useState("");
  const [medicineChoices, setMedicineChoices] = useState<string[]>([]);
  const [showPreview, setShowPreview] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  function accept(result: { id: string; data: unknown }) {
    const normalized = normalize(result.data);
    setExtractionId(result.id);
    setData(normalized);
    setMedicineChoices(normalized.items.map(() => ""));
    setSupplierChoice("");
    setPhase("review");
  }

  async function upload(selected?: File) {
    if (!selected) return;
    if (!["application/pdf", "image/jpeg", "image/png"].includes(selected.type)) { setError("Choose a PDF, JPEG or PNG invoice."); return; }
    setError(""); setFile(selected); setData(null); setExtractionId("");
    setPreviewUrl(URL.createObjectURL(selected));
    setPhase("extracting");
    const form = new FormData(); form.append("file", selected);
    try { accept(await request<{ id: string; data: unknown }>("/api/pharmacy/invoice-extraction", { method: "POST", body: form })); }
    catch (e) { if (e && typeof e === "object" && "extractionId" in e && typeof e.extractionId === "string") setExtractionId(e.extractionId); setError(e instanceof Error ? e.message : "Extraction failed."); setPhase("idle"); }
  }

  async function retry() {
    if (!extractionId) { if (file) void upload(file); return; }
    if (data && !confirmRetry) { setConfirmRetry(true); return; }
    setConfirmRetry(false);
    setError(""); setPhase("extracting");
    try { accept(await request<{ id: string; data: unknown }>(`/api/pharmacy/invoice-extraction/${encodeURIComponent(extractionId)}/retry`, { method: "POST" })); }
    catch (e) { setError(e instanceof Error ? e.message : "Extraction failed."); setPhase(data ? "review" : "idle"); }
  }

  async function save() {
    if (!data) return;
    setError("");
    if (!supplierChoice) return setError("Choose an existing supplier or create one from the invoice details.");
    if (supplierChoice === "new" && !data.supplier_details.supplier_name) return setError("Enter the supplier name to create a new supplier.");
    if (!data.invoice_details.invoice_number) return setError("Enter the invoice number.");
    if (data.items.length === 0) return setError("Add at least one item.");
    const unmapped = medicineChoices.findIndex((c) => !c);
    if (unmapped >= 0) return setError(`Choose a medicine (or create new) for item ${unmapped + 1}.`);
    const nameless = data.items.findIndex((it, i) => medicineChoices[i] === "new" && !it.product_name);
    if (nameless >= 0) return setError(`Enter a product name for item ${nameless + 1} to create it as a new medicine.`);
    setPhase("saving");
    try {
      await request(`/api/pharmacy/invoice-extraction/${encodeURIComponent(extractionId)}/commit`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data, supplierId: supplierChoice === "new" ? null : supplierChoice, medicineIds: medicineChoices.map((c) => (c === "new" ? null : c)) }),
      });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "Purchase could not be saved."); setPhase("review"); }
  }

  const patch = <K extends "supplier_details" | "invoice_details" | "invoice_totals">(group: K, key: keyof InvoiceData[K], value: unknown) =>
    setData((d) => d ? { ...d, [group]: { ...d[group], [key]: value } } : d);
  const patchTax = (key: keyof Omit<InvoiceData["tax_summary"], "tax_slabs">, value: Num) => setData((d) => d ? { ...d, tax_summary: { ...d.tax_summary, [key]: value } } : d);
  const patchItem = (index: number, key: keyof InvoiceItem, value: unknown) => setData((d) => d ? { ...d, items: d.items.map((it, i) => i === index ? { ...it, [key]: value } : it) } : d);
  const patchSlab = (index: number, key: keyof TaxSlab, value: Num) => setData((d) => d ? { ...d, tax_summary: { ...d.tax_summary, tax_slabs: d.tax_summary.tax_slabs.map((s, i) => i === index ? { ...s, [key]: value } : s) } } : d);

  const itemSum = useMemo(() => (data ? data.items.reduce((t, it) => t + (it.amount ?? 0), 0) : 0), [data]);
  const isPdf = file?.type === "application/pdf";
  const busy = phase === "extracting" || phase === "saving";

  return (
    <Panel title="Import supplier invoice" detail="Upload a GST invoice, review every extracted value, then save. Stock is not changed until you save." action={<Button type="button" onClick={onClose} data-testid="button-close-import"><X size={15} />Close</Button>}>
      {error && <div className="mb-3"><Notice type="error">{error}</Notice></div>}
      {confirmRetry && <div role="alert" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm"><p>Re-running extraction replaces your edits. Continue?</p><div className="mt-2 flex gap-2"><Button type="button" onClick={() => void retry()}>Replace edits</Button><Button type="button" onClick={() => setConfirmRetry(false)}>Keep edits</Button></div></div>}

      {phase === "idle" && !data && (
        <div className="rounded-xl border border-dashed border-[#b9cfc5] bg-[#f6faf7] px-6 py-10 text-center"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void upload(e.dataTransfer.files[0]); }}>
          <FileUp className="mx-auto text-primary" size={28} />
          <p className="mt-3 text-base font-semibold">Drop the invoice here</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">PDF, JPEG or PNG. Multi-page PDFs and phone photos are fine. Fields the reader cannot see clearly are left blank.</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button type="button" variant="primary" onClick={() => fileInput.current?.click()} data-testid="button-choose-invoice"><FileUp size={15} />Choose file</Button>
            {file && <Button type="button" onClick={() => void retry()} data-testid="button-retry-upload"><RotateCcw size={15} />Retry extraction</Button>}
          </div>
        </div>
      )}
      <input ref={fileInput} className="sr-only" type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" aria-label="Invoice file" data-testid="input-invoice-file" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />

      {(phase !== "idle" || data) && (
        <div className={`grid gap-4 ${showPreview ? "xl:grid-cols-[minmax(320px,38%)_minmax(0,1fr)]" : ""}`}>
          {showPreview && (
            <aside className="min-w-0 xl:sticky xl:top-[72px] xl:self-start" aria-label="Original invoice">
              <div className="flex items-center justify-between gap-2 rounded-t-xl border border-b-0 border-border bg-[#f8f7f3] px-3 py-2 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 font-semibold"><FileText size={14} className="shrink-0 text-primary" /><span className="truncate">{file?.name ?? "Original invoice"}</span></span>
                <span className="flex shrink-0 gap-2">
                  {extractionId && <a className="flex items-center gap-1 text-primary hover:underline" href={`/api/pharmacy/invoice-extraction/${encodeURIComponent(extractionId)}/file`} target="_blank" rel="noreferrer" data-testid="link-original-file">Open <ExternalLink size={12} /></a>}
                  <button type="button" className="text-muted-foreground hover:text-primary" onClick={() => setShowPreview(false)} data-testid="button-hide-preview">Hide</button>
                </span>
              </div>
              <div className="h-[46vh] overflow-auto rounded-b-xl border border-border bg-[#f1f0eb] xl:h-[calc(100dvh-150px)]">
                {previewUrl ? (isPdf ? <iframe title="Original invoice" src={previewUrl} className="h-full w-full" /> : <img src={previewUrl} alt="Original invoice" className="w-full" />)
                  : <p className="p-4 text-sm text-muted-foreground">Preview unavailable.</p>}
              </div>
            </aside>
          )}

          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {!showPreview && <Button type="button" onClick={() => setShowPreview(true)} data-testid="button-show-preview"><FileText size={15} />Show invoice</Button>}
              <Button type="button" onClick={() => void retry()} disabled={busy} data-testid="button-retry-extraction"><RotateCcw size={15} />Re-run extraction</Button>
              <Button type="button" onClick={() => fileInput.current?.click()} disabled={busy} data-testid="button-replace-file"><FileUp size={15} />Different file</Button>
            </div>

            {phase === "extracting" && (
              <div role="status" aria-live="polite" className="rounded-xl border border-border p-4">
                <p className="flex items-center gap-2 text-sm font-semibold"><LoaderCircle size={16} className="animate-spin text-primary" />Reading invoice: supplier, line items and tax slabs…</p>
                <p className="mt-1 text-xs text-muted-foreground">Dense multi-page invoices can take up to a minute.</p>
                <div className="mt-4 space-y-2">{[90, 70, 100, 100, 85].map((w, i) => <span key={i} className="skeleton h-7 rounded-md" style={{ width: `${w}%` }} />)}</div>
              </div>
            )}

            {data && phase !== "extracting" && (
              <>
                <Section n="01" title="Supplier">
                  <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                    <Labeled label="Save against supplier">
                      <Select value={supplierChoice} onChange={setSupplierChoice} aria-label="Supplier mapping" data-testid="select-supplier" className="!min-h-[38px] text-sm">
                        <option value="">Choose…</option>
                        <option value="new">Create new supplier from invoice details</option>
                        {suppliers.map((s) => <option key={text(s._id)} value={text(s._id)}>{text(s.name)}{text(s.gstin) ? ` · ${text(s.gstin)}` : ""}</option>)}
                      </Select>
                    </Labeled>
                    {(() => { const g = data.supplier_details.gstin?.toUpperCase(); const m = g ? suppliers.find((s) => text(s.gstin).toUpperCase() === g) : undefined;
                      return m && supplierChoice !== text(m._id) ? <Button type="button" className="!min-h-[38px] text-xs" onClick={() => setSupplierChoice(text(m._id))} data-testid="button-use-gstin-match">Use GSTIN match: {text(m.name)}</Button> : null; })()}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    <Labeled label="Name" wide><TextIn label="Supplier name" testId="input-supplier-name" value={data.supplier_details.supplier_name} onChange={(v) => patch("supplier_details", "supplier_name", v)} /></Labeled>
                    <Labeled label="GSTIN"><TextIn label="Supplier GSTIN" className="font-mono uppercase" testId="input-supplier-gstin" value={data.supplier_details.gstin} onChange={(v) => patch("supplier_details", "gstin", v?.toUpperCase() ?? null)} /></Labeled>
                    <Labeled label="Address" wide><TextIn label="Supplier address" testId="input-supplier-address" value={data.supplier_details.supplier_address} onChange={(v) => patch("supplier_details", "supplier_address", v)} /></Labeled>
                    <Labeled label="Phone"><TextIn label="Supplier phone" testId="input-supplier-phone" value={data.supplier_details.phone} onChange={(v) => patch("supplier_details", "phone", v)} /></Labeled>
                    <Labeled label="Email"><TextIn label="Supplier email" testId="input-supplier-email" value={data.supplier_details.email} onChange={(v) => patch("supplier_details", "email", v)} /></Labeled>
                    <Labeled label="Drug licence"><TextIn label="Drug licence number" testId="input-supplier-dl" value={data.supplier_details.drug_license_number} onChange={(v) => patch("supplier_details", "drug_license_number", v)} /></Labeled>
                    <Labeled label="FSSAI licence"><TextIn label="FSSAI licence number" testId="input-supplier-fssai" value={data.supplier_details.fssai_license_number} onChange={(v) => patch("supplier_details", "fssai_license_number", v)} /></Labeled>
                  </div>
                </Section>

                <Section n="02" title="Invoice">
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    <Labeled label="Invoice no."><TextIn label="Invoice number" className="font-mono" testId="input-invoice-number" value={data.invoice_details.invoice_number} onChange={(v) => patch("invoice_details", "invoice_number", v)} /></Labeled>
                    <Labeled label="Invoice date"><TextIn label="Invoice date" placeholder="as printed" testId="input-invoice-date" value={data.invoice_details.invoice_date} onChange={(v) => patch("invoice_details", "invoice_date", v)} /></Labeled>
                    <Labeled label="Due date"><TextIn label="Due date" placeholder="as printed" testId="input-due-date" value={data.invoice_details.due_date} onChange={(v) => patch("invoice_details", "due_date", v)} /></Labeled>
                    <Labeled label="Invoice type"><TextIn label="Invoice type" testId="input-invoice-type" value={data.invoice_details.invoice_type} onChange={(v) => patch("invoice_details", "invoice_type", v)} /></Labeled>
                    <Labeled label="Sale type"><TextIn label="Sale type" placeholder="CASH / CREDIT" testId="input-sale-type" value={data.invoice_details.sale_type} onChange={(v) => patch("invoice_details", "sale_type", v)} /></Labeled>
                    <Labeled label="Copy"><TextIn label="Invoice copy type" testId="input-copy-type" value={data.invoice_details.invoice_copy_type} onChange={(v) => patch("invoice_details", "invoice_copy_type", v)} /></Labeled>
                  </div>
                </Section>

                <Section n="03" title={`Items (${data.items.length})`} aside={<Button type="button" className="!min-h-[34px] !px-3 text-xs" data-testid="button-add-item" onClick={() => { setData((d) => d ? { ...d, items: [...d.items, emptyItem()] } : d); setMedicineChoices((c) => [...c, ""]); }}><Plus size={14} />Add item</Button>}>
                  {data.items.length === 0 ? <p className="rounded-lg bg-[#fbfaf7] px-4 py-5 text-center text-sm text-muted-foreground">No items were read. Add them from the invoice.</p> : (
                    <div className="-mx-4 -mb-4 max-h-[60vh] overflow-auto">
                      <table className="w-full border-separate border-spacing-0 text-[13px]">
                        <thead className="sticky top-0 z-10 bg-white">
                          <tr>
                            <th scope="col" className="sticky left-0 z-20 border-b border-border bg-white px-2 py-2 text-left text-[10px] font-semibold uppercase tracking-[.08em] text-muted-foreground">#</th>
                            <th scope="col" className="min-w-[210px] border-b border-border px-1 py-2 text-left text-[10px] font-semibold uppercase tracking-[.08em] text-muted-foreground">Medicine mapping</th>
                            {ITEM_COLS.map((c) => <th key={c.key} scope="col" className={`${c.w} border-b border-border px-1 py-2 text-[10px] font-semibold uppercase tracking-[.08em] text-muted-foreground whitespace-nowrap ${c.num ? "text-right" : "text-left"}`}>{c.label}</th>)}
                            <th className="border-b border-border px-2" aria-label="Remove" />
                          </tr>
                        </thead>
                        <tbody>
                          {data.items.map((item, index) => (
                            <tr key={index} className={medicineChoices[index] ? "" : "bg-[#fffaf0]"} data-testid={`row-item-${index}`}>
                              <td className="sticky left-0 border-b border-[#f1f5f9] bg-inherit px-2 py-1 font-mono text-[11px] text-muted-foreground">{index + 1}</td>
                              <td className="border-b border-[#f1f5f9] px-1 py-1">
                                <select aria-label={`Medicine for item ${index + 1}`} data-testid={`select-medicine-${index}`} className={cell} value={medicineChoices[index] ?? ""} onChange={(e) => setMedicineChoices((c) => c.map((v, i) => i === index ? e.target.value : v))}>
                                  <option value="">Choose…</option>
                                  <option value="new">Create new: {item.product_name ?? "(name needed)"}</option>
                                  {medicines.map((m) => <option key={text(m._id)} value={text(m._id)}>{text(m.name)}</option>)}
                                </select>
                              </td>
                              {ITEM_COLS.map((c) => (
                                <td key={c.key} className="border-b border-[#f1f5f9] px-1 py-1">
                                  {c.num
                                    ? <NumIn label={`${c.label} item ${index + 1}`} testId={`input-item-${c.key}-${index}`} value={item[c.key] as Num} onChange={(v) => patchItem(index, c.key, v)} />
                                    : <TextIn label={`${c.label} item ${index + 1}`} testId={`input-item-${c.key}-${index}`} value={item[c.key] as Str} onChange={(v) => patchItem(index, c.key, v)} />}
                                </td>
                              ))}
                              <td className="border-b border-[#f1f5f9] px-1 py-1">
                                <button type="button" className="icon-button !h-8 !w-8 hover:!text-destructive" aria-label={`Remove item ${index + 1}`} data-testid={`button-remove-item-${index}`}
                                  onClick={() => { setData((d) => d ? { ...d, items: d.items.filter((_, i) => i !== index) } : d); setMedicineChoices((c) => c.filter((_, i) => i !== index)); }}><Trash2 size={15} /></button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Section>

                <Section n="04" title="Tax summary">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                    {([["taxable_value", "Taxable"], ["cgst_amount", "CGST"], ["sgst_amount", "SGST"], ["igst_amount", "IGST"], ["total_gst", "Total GST"], ["other_tax", "Other / cess"], ["total_discount", "Discount"]] as const).map(([k, l]) => (
                      <Labeled key={k} label={l}><NumIn label={`Tax summary ${l}`} testId={`input-tax-${k}`} value={data.tax_summary[k]} onChange={(v) => patchTax(k, v)} /></Labeled>
                    ))}
                  </div>
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between"><p className="text-xs font-semibold">GST slabs</p>
                      <button type="button" className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline" data-testid="button-add-slab" onClick={() => setData((d) => d ? { ...d, tax_summary: { ...d.tax_summary, tax_slabs: [...d.tax_summary.tax_slabs, emptySlab()] } } : d)}><Plus size={13} />Add slab</button></div>
                    {data.tax_summary.tax_slabs.length === 0 ? <p className="rounded-lg bg-[#fbfaf7] px-3 py-2 text-xs text-muted-foreground">No slab breakup read from the invoice.</p> : (
                      <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[13px]">
                        <thead><tr>{["GST %", "Taxable", "CGST", "SGST", "IGST", "Total tax"].map((h) => <th key={h} className="px-1 pb-1 text-right text-[10px] font-semibold uppercase tracking-[.08em] text-muted-foreground">{h}</th>)}<th aria-label="Remove" /></tr></thead>
                        <tbody>{data.tax_summary.tax_slabs.map((slab, i) => (
                          <tr key={i} data-testid={`row-slab-${i}`}>
                            {SLAB_NUM.map((k) => <td key={k} className="px-1 py-0.5"><NumIn label={`Slab ${i + 1} ${k.replace(/_/g, " ")}`} testId={`input-slab-${k}-${i}`} value={slab[k]} onChange={(v) => patchSlab(i, k, v)} /></td>)}
                            <td className="px-1"><button type="button" className="icon-button !h-8 !w-8 hover:!text-destructive" aria-label={`Remove slab ${i + 1}`} data-testid={`button-remove-slab-${i}`} onClick={() => setData((d) => d ? { ...d, tax_summary: { ...d.tax_summary, tax_slabs: d.tax_summary.tax_slabs.filter((_, j) => j !== i) } } : d)}><Trash2 size={14} /></button></td>
                          </tr>
                        ))}</tbody>
                      </table></div>
                    )}
                  </div>
                </Section>

                <Section n="05" title="Invoice totals" aside={<span className="text-xs text-muted-foreground">Item amounts add to <b className="tabular-nums text-foreground">{inr(itemSum)}</b></span>}>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {([["subtotal", "Subtotal"], ["discount", "Discount"], ["taxable_amount", "Taxable"], ["total_gst", "Total GST"], ["round_off", "Round off"], ["grand_total", "Grand total"]] as const).map(([k, l]) => (
                      <Labeled key={k} label={l}><NumIn label={`Invoice ${l}`} testId={`input-total-${k}`} className={k === "grand_total" ? "font-semibold" : ""} value={data.invoice_totals[k]} onChange={(v) => patch("invoice_totals", k, v)} /></Labeled>
                    ))}
                    <div className="col-span-2 sm:col-span-3 lg:col-span-6"><Labeled label="Amount in words"><TextIn label="Amount in words" testId="input-amount-words" value={data.invoice_totals.amount_in_words} onChange={(v) => patch("invoice_totals", "amount_in_words", v)} /></Labeled></div>
                  </div>
                  {data.invoice_totals.grand_total !== null && Math.abs(data.invoice_totals.grand_total - itemSum) > 1 && data.items.length > 0 && (
                    <p className="mt-3 flex items-center gap-1.5 text-xs text-[#775e19]"><AlertTriangle size={13} />Item amounts differ from the grand total by {inr(Math.abs(data.invoice_totals.grand_total - itemSum))}. Check against the invoice (item amounts may exclude tax).</p>
                  )}
                </Section>

                <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-white/95 px-1 py-3 backdrop-blur">
                  <p className="text-xs text-muted-foreground">{medicineChoices.filter(Boolean).length}/{data.items.length} items mapped · {supplierChoice ? "supplier chosen" : "supplier not chosen"}</p>
                  <div className="flex gap-2">
                    <Button type="button" onClick={onClose} disabled={phase === "saving"} data-testid="button-cancel-import">Discard</Button>
                    <Button type="button" variant="primary" onClick={() => void save()} disabled={busy} data-testid="button-save-import">
                      {phase === "saving" ? <><span className="mini-loader" />Saving…</> : <><Save size={15} />Save purchase</>}
                    </Button>
                  </div>
                </div>
              </>
            )}

            {!data && phase === "idle" && error && <Button type="button" onClick={() => void retry()} data-testid="button-retry-after-error"><RotateCcw size={15} />Retry</Button>}
          </div>
        </div>
      )}
    </Panel>
  );
}

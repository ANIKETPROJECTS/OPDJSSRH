import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { getActiveSessionRoleHeaders } from "@workspace/api-client-react";
import { Button, Notice, Panel } from "./clinic-ui";
import { BackButton } from "./back-button";

export type InvoiceItem = {
  hsn_code: string | null; product_name: string | null; quantity: number | null;
  free_quantity: number | null; pack_size: string | null; batch_number: string | null; expiry_date: string | null;
  discount_percentage: number | null; discount_amount: number | null;
  cgst_percentage: number | null; sgst_percentage: number | null;
  mrp: number | null; ptr: number | null; rate: number | null;
};
export type InvoiceData = {
  supplier_details: {supplier_name: string | null; supplier_address: string | null; gstin: string | null; phone: string | null; email: string | null; drug_license_number: string | null; fssai_license_number: string | null};
  invoice_details: {invoice_number: string | null; invoice_date: string | null; due_date: string | null};
  items: InvoiceItem[];
  tax_summary: {cgst_amount: number | null; sgst_amount: number | null; igst_amount: number | null; other_tax: number | null; total_discount: number | null};
  invoice_totals: {discount: number | null; round_off: number | null; grand_total: number | null};
  ocr_text?: string;
};

export type InvoiceImportHandle = { openFilePicker: () => void };

type InvoiceImportProps = {
  visible: boolean;
  onClose: () => void;
  onStart: () => void;
  onExtracted: (id: string, data: InvoiceData) => void;
};

export const InvoiceImport = forwardRef<InvoiceImportHandle, InvoiceImportProps>(function InvoiceImport(
  {visible, onClose, onStart, onExtracted},
  ref,
) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useImperativeHandle(ref, () => ({
    openFilePicker() {
      if (busy || !fileInputRef.current) return;
      setError("");
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    },
  }), [busy]);

  async function upload(file?: File) {
    if (!file) return;
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) { setError("Choose a PDF, JPEG or PNG invoice."); return; }
    setError("");
    onStart();
    setBusy(true);
    try {
      const form = new FormData(); form.append("file", file);
      const response = await fetch("/api/pharmacy/invoice-extraction", {method:"POST", credentials:"include", headers: getActiveSessionRoleHeaders(), body:form});
      const result = await response.json().catch(() => ({}));
      if (response.status === 401 && response.headers.get("x-skinveda-session-invalid") === "true") {
        window.dispatchEvent(new Event("skinveda:session-expired"));
      }
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : response.status === 413 ? "This invoice image is too large. Choose a smaller file or upload it from a phone using the QR option." : "Invoice could not be read.");
      onExtracted(result.id, result.data as InvoiceData);
    } catch (error) { setError(error instanceof Error ? error.message : "Invoice could not be read."); }
    finally { setBusy(false); }
  }

  return <>
    <input
      ref={fileInputRef}
      className="hidden"
      type="file"
      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
      disabled={busy}
      aria-label="Choose a supplier invoice file"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        void upload(file);
      }}
    />
    {visible && <Panel title="Upload supplier invoice" detail="The invoice will fill the purchase form for review before stock is updated." action={<BackButton fallback="/pharmacy" label="Back to purchases" onClick={onClose} disabled={busy} />}>
      {error && <Notice type="error">{error}</Notice>}
      <p role="note" className="mb-4 border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        Datalab reads the supplier invoice and fills the purchase form. Review all populated fields against the original before saving. Upload supplier invoices only, not patient records.
      </p>
      <Button type="button" onClick={() => {
        if (!fileInputRef.current || busy) return;
        fileInputRef.current.value = "";
        fileInputRef.current.click();
      }} disabled={busy}>
        <FileUp size={16} />{busy ? "Reading invoice…" : "Choose another file"}
      </Button>
      {busy && <p className="mt-3 text-sm text-muted-foreground">Reading the supplier and purchase details. This may take a minute.</p>}
    </Panel>}
  </>;
});

import { useEffect, useRef, useState } from "react";
import { Copy, FileUp, RefreshCw, Smartphone } from "lucide-react";
import {
  getActiveSessionRoleHeaders,
  useCreatePhoneInvoiceUploadSession,
  useGetPhoneInvoiceUploadSession,
  type PhoneInvoiceUploadSessionCreated,
} from "@workspace/api-client-react";
import { QRCodeSVG } from "qrcode.react";
import { Button, Notice, Panel } from "./clinic-ui";
import { BackButton } from "./back-button";

export type InvoiceItem = {
  hsn_code: string | null; product_name: string | null; quantity: number | null;
  free_quantity: number | null; pack_size: string | null; expiry_date: string | null;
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
};

export function InvoiceImport({onClose, onExtracted}: {onClose: () => void; onExtracted: (id: string, data: InvoiceData) => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phoneSession, setPhoneSession] = useState<PhoneInvoiceUploadSessionCreated | null>(null);
  const [phoneError, setPhoneError] = useState("");
  const [copied, setCopied] = useState(false);
  const completedSessionId = useRef<string | null>(null);
  const createPhoneSession = useCreatePhoneInvoiceUploadSession();
  const phoneSessionQuery = useGetPhoneInvoiceUploadSession(phoneSession?.id ?? "", {
    query: {
      enabled: Boolean(phoneSession?.id),
      retry: false,
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        return status === "waiting" || status === "processing" || !status ? 2000 : false;
      },
    },
  });
  const phoneUploadUrl = phoneSession
    ? `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/invoice-phone-upload#${phoneSession.uploadToken}`
    : "";

  useEffect(() => {
    const session = phoneSessionQuery.data;
    if (!session || session.status !== "ready" || !session.extractionId || !session.data) return;
    if (completedSessionId.current === phoneSession?.id) return;
    completedSessionId.current = phoneSession?.id ?? null;
    setPhoneSession(null);
    onExtracted(session.extractionId, session.data as InvoiceData);
  }, [onExtracted, phoneSession?.id, phoneSessionQuery.data]);

  useEffect(() => {
    if (phoneSessionQuery.data?.status === "failed") {
      setPhoneError(phoneSessionQuery.data.error || "The phone upload could not be read. Create a new link and try again.");
    } else if (phoneSessionQuery.data?.status === "expired") {
      setPhoneError("This phone link expired. Create a new one to try again.");
    }
  }, [phoneSessionQuery.data]);

  async function upload(file?: File) {
    if (!file) return;
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) { setError("Choose a PDF, JPEG or PNG invoice."); return; }
    setError(""); setBusy(true);
    try {
      const form = new FormData(); form.append("file", file);
      const response = await fetch("/api/pharmacy/invoice-extraction", {method:"POST", credentials:"include", headers: getActiveSessionRoleHeaders(), body:form});
      const result = await response.json();
      if (response.status === 401) window.dispatchEvent(new Event("skinveda:session-expired"));
      if (!response.ok) throw new Error(result.error || "Invoice could not be read.");
      onExtracted(result.id, result.data as InvoiceData);
    } catch (error) { setError(error instanceof Error ? error.message : "Invoice could not be read."); }
    finally { setBusy(false); }
  }

  function createPhoneLink() {
    setPhoneError("");
    setCopied(false);
    setPhoneSession(null);
    createPhoneSession.mutate(undefined, {
      onSuccess: (session) => {
        completedSessionId.current = null;
        setPhoneSession(session);
      },
      onError: (sessionError) => {
        setPhoneError(sessionError instanceof Error ? sessionError.message : "A phone upload link could not be created.");
      },
    });
  }

  async function copyPhoneLink() {
    try {
      await navigator.clipboard.writeText(phoneUploadUrl);
      setCopied(true);
    } catch {
      setPhoneError("Could not copy the link. Scan the QR code with the phone instead.");
    }
  }

  return <Panel title="Upload supplier invoice" detail="The invoice will fill the purchase form for review before stock is updated." action={<BackButton fallback="/pharmacy" label="Back to purchases" onClick={onClose} disabled={busy} />}>
    {error && <Notice type="error">{error}</Notice>}
    <p role="note" className="mb-4 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
      The invoice file is sent to OpenAI to extract supplier and purchase details. Upload supplier invoices only, not patient records.
    </p>
    <label className="button-secondary inline-flex cursor-pointer gap-2"><FileUp size={16} />{busy ? "Reading invoice…" : "Choose PDF or image"}<input className="sr-only" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={busy} onChange={(event) => void upload(event.target.files?.[0])} /></label>
    {busy && <p className="mt-3 text-sm text-muted-foreground">Reading the supplier and purchase details. This may take a minute.</p>}
    <div className="mt-6 border-t border-border pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <Smartphone size={20} className="mt-0.5 shrink-0 text-primary" />
          <div>
            <h3 className="font-semibold text-foreground">Upload from phone</h3>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">Scan a one-time QR code to take a photo of the supplier invoice. The photo will appear here for review.</p>
          </div>
        </div>
        <Button type="button" onClick={createPhoneLink} disabled={createPhoneSession.isPending || busy}>
          {createPhoneSession.isPending ? <><RefreshCw size={15} className="animate-spin" /> Creating link…</> : phoneSession ? "Create a new QR code" : "Show QR code"}
        </Button>
      </div>
      {phoneError && <div className="mt-4"><Notice type="error">{phoneError}</Notice></div>}
      {phoneSession && (
        <div className="mt-5 flex flex-col items-center gap-4 border border-border p-4 sm:flex-row sm:items-center">
          <div className="bg-white p-2">
            <QRCodeSVG value={phoneUploadUrl} size={192} level="M" includeMargin />
          </div>
          <div className="min-w-0 flex-1">
            {phoneSessionQuery.data?.status === "processing" ? (
              <Notice type="info">Photo received. Reading invoice details now; this can take a minute.</Notice>
            ) : phoneSessionQuery.data?.status === "failed" || phoneSessionQuery.data?.status === "expired" ? (
              <Notice type="warning">This link is no longer active. Create a new QR code to try again.</Notice>
            ) : phoneSessionQuery.isError ? (
              <Notice type="error">Could not check the phone upload. Refresh the page or create a new QR code.</Notice>
            ) : (
              <Notice type="info">Open your phone camera and scan this code. The link expires in 10 minutes and accepts one photo.</Notice>
            )}
            <Button type="button" className="mt-3" onClick={() => void copyPhoneLink()}>
              <Copy size={15} />{copied ? "Link copied" : "Copy phone link"}
            </Button>
          </div>
        </div>
      )}
    </div>
  </Panel>;
}

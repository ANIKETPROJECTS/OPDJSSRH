import { useEffect, useRef, useState } from "react";
import { Copy, RefreshCw, Smartphone } from "lucide-react";
import {
  useCreatePhoneInvoiceUploadSession,
  useGetPhoneInvoiceUploadSession,
  type PhoneInvoiceUploadSessionCreated,
} from "@workspace/api-client-react";
import { QRCodeSVG } from "qrcode.react";
import { Button, Notice } from "./clinic-ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import type { InvoiceData } from "./invoice-import";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExtracted: (id: string, data: InvoiceData) => void;
};

export function PhoneInvoiceUploadDialog({open, onOpenChange, onExtracted}: Props) {
  const [session, setSession] = useState<PhoneInvoiceUploadSessionCreated | null>(null);
  const [phoneError, setPhoneError] = useState("");
  const [copied, setCopied] = useState(false);
  const startedForOpen = useRef(false);
  const completedSessionId = useRef<string | null>(null);
  const createPhoneSession = useCreatePhoneInvoiceUploadSession();
  const phoneSessionQuery = useGetPhoneInvoiceUploadSession(session?.id ?? "", {
    query: {
      enabled: Boolean(session?.id),
      retry: false,
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        return status === "waiting" || status === "processing" || !status ? 2000 : false;
      },
    },
  });
  const phoneUploadUrl = session
    ? `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/invoice-phone-upload#${session.uploadToken}`
    : "";

  function createPhoneLink() {
    setPhoneError("");
    setCopied(false);
    setSession(null);
    createPhoneSession.mutate(undefined, {
      onSuccess: (createdSession) => {
        completedSessionId.current = null;
        setSession(createdSession);
      },
      onError: (error) => {
        setPhoneError(error instanceof Error ? error.message : "A phone upload link could not be created.");
      },
    });
  }

  useEffect(() => {
    if (!open) {
      startedForOpen.current = false;
      setSession(null);
      setPhoneError("");
      setCopied(false);
      return;
    }
    if (startedForOpen.current) return;
    startedForOpen.current = true;
    createPhoneLink();
  }, [open]);

  useEffect(() => {
    const current = phoneSessionQuery.data;
    if (!current || current.status !== "ready" || !current.extractionId || !current.data) return;
    if (completedSessionId.current === session?.id) return;
    completedSessionId.current = session?.id ?? null;
    onExtracted(current.extractionId, current.data as InvoiceData);
    onOpenChange(false);
  }, [onExtracted, onOpenChange, phoneSessionQuery.data, session?.id]);

  useEffect(() => {
    if (phoneSessionQuery.data?.status === "failed") {
      setPhoneError(phoneSessionQuery.data.error || "The phone upload could not be read. Create a new QR code and try again.");
    } else if (phoneSessionQuery.data?.status === "expired") {
      setPhoneError("This phone link expired. Create a new QR code to try again.");
    } else if (phoneSessionQuery.isError) {
      setPhoneError("Could not check the phone upload. Create a new QR code to try again.");
    }
  }, [phoneSessionQuery.data, phoneSessionQuery.isError]);

  async function copyPhoneLink() {
    try {
      await navigator.clipboard.writeText(phoneUploadUrl);
      setCopied(true);
    } catch {
      setPhoneError("Could not copy the link. Scan the QR code with the phone instead.");
    }
  }

  const processing = phoneSessionQuery.data?.status === "processing";

  return <Dialog
    open={open}
    onOpenChange={(nextOpen) => {
      if (!nextOpen && processing) return;
      onOpenChange(nextOpen);
    }}
  >
    <DialogContent className="sm:max-w-xl sm:rounded-none">
      <DialogHeader>
        <DialogTitle>Upload invoice from phone</DialogTitle>
        <DialogDescription>Scan this code with the phone camera, then take a photo of the supplier invoice.</DialogDescription>
      </DialogHeader>
      {phoneError && <Notice type="error">{phoneError}</Notice>}
      {session && <div className="flex flex-col items-center gap-4 border border-border p-4 sm:flex-row">
        <div className="shrink-0 bg-white p-2">
          <QRCodeSVG value={phoneUploadUrl} size={192} level="M" includeMargin />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          {processing ? (
            <Notice type="info">Photo received. Reading invoice details now; this can take a minute.</Notice>
          ) : phoneSessionQuery.data?.status === "failed" || phoneSessionQuery.data?.status === "expired" ? (
            <Notice type="warning">This link is no longer active. Create a new QR code to try again.</Notice>
          ) : (
            <Notice type="info">
              <span className="inline-flex items-start gap-2"><Smartphone size={16} className="mt-0.5 shrink-0" /> This one-time link expires in 10 minutes and accepts one photo.</span>
            </Notice>
          )}
          <Button type="button" onClick={() => void copyPhoneLink()} disabled={!phoneUploadUrl}>
            <Copy size={15} />{copied ? "Link copied" : "Copy phone link"}
          </Button>
        </div>
      </div>}
      {!session && createPhoneSession.isPending && <div className="flex items-center gap-2 text-sm text-muted-foreground"><RefreshCw size={16} className="animate-spin" /> Creating secure upload link…</div>}
      {(!session && !createPhoneSession.isPending || phoneError && (phoneSessionQuery.data?.status === "failed" || phoneSessionQuery.data?.status === "expired" || createPhoneSession.isError || phoneSessionQuery.isError)) && (
        <DialogFooter>
          <Button type="button" onClick={createPhoneLink} disabled={createPhoneSession.isPending || processing}>
            <RefreshCw size={15} />Create a new QR code
          </Button>
        </DialogFooter>
      )}
    </DialogContent>
  </Dialog>;
}

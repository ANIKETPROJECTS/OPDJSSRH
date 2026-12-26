import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, ImageUp, LoaderCircle } from "lucide-react";
import { uploadInvoiceFromPhone } from "@workspace/api-client-react";
import { Button, Notice, Panel, errorMessage } from "../components/clinic-ui";

type UploadState = "checking" | "ready" | "uploading" | "uploaded" | "error";

export default function PhoneInvoiceUploadPage() {
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [token, setToken] = useState("");
  const [state, setState] = useState<UploadState>("checking");
  const [error, setError] = useState("");

  useEffect(() => {
    const candidate = window.location.hash.slice(1);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    if (/^[a-f0-9]{64}$/.test(candidate)) {
      setToken(candidate);
      setState("ready");
    } else {
      setError("This upload link is missing or invalid. Ask the pharmacy desk to create a new QR code.");
      setState("error");
    }
  }, []);

  async function sendPhoto(file?: File) {
    if (!file || !token) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setError("Choose a JPG or PNG invoice photo.");
      setState("error");
      return;
    }
    setError("");
    setState("uploading");
    try {
      await uploadInvoiceFromPhone(
        { file },
        { headers: { "X-Phone-Upload-Token": token } },
      );
      setState("uploaded");
    } catch (uploadError) {
      setError(errorMessage(uploadError, "The photo could not be sent. Ask the pharmacy desk to create a new QR code."));
      setState("error");
    } finally {
      if (cameraInput.current) cameraInput.current.value = "";
      if (galleryInput.current) galleryInput.current.value = "";
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-lg">
        <Panel
          className="w-full p-6 sm:p-8"
          title="Send supplier invoice"
          detail="Take a clear photo or choose an invoice image."
        >
          {state === "error" && <Notice type="error">{error}</Notice>}
          {state === "uploaded" && (
            <Notice type="success">
              Invoice photo sent. You can close this page; the pharmacy screen will continue the review.
            </Notice>
          )}
          {state === "uploading" && (
            <Notice type="info">
              <LoaderCircle size={16} className="animate-spin" />
              Sending the photo and reading invoice details. Keep this page open for a moment.
            </Notice>
          )}
          {(state === "ready" || state === "checking") && (
            <>
              <p className="mb-5 text-sm leading-6 text-muted-foreground">
                This temporary link accepts one supplier invoice photo and expires after 10 minutes.
                The purchase will not be saved until staff review it at the pharmacy desk.
              </p>
              <div className="grid gap-3">
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-12 w-full justify-center"
                  disabled={state !== "ready"}
                  onClick={() => cameraInput.current?.click()}
                >
                  <Camera size={18} /> Take photo
                </Button>
                <Button
                  type="button"
                  className="min-h-12 w-full justify-center"
                  disabled={state !== "ready"}
                  onClick={() => galleryInput.current?.click()}
                >
                  <ImageUp size={18} /> Choose from photos
                </Button>
              </div>
              <input
                ref={cameraInput}
                className="sr-only"
                type="file"
                accept="image/jpeg,image/png"
                capture="environment"
                onChange={(event) => void sendPhoto(event.target.files?.[0])}
                aria-label="Take a supplier invoice photo"
              />
              <input
                ref={galleryInput}
                className="sr-only"
                type="file"
                accept="image/jpeg,image/png"
                onChange={(event) => void sendPhoto(event.target.files?.[0])}
                aria-label="Choose a supplier invoice photo"
              />
            </>
          )}
          {state === "uploaded" && (
            <div className="mt-5 flex items-center gap-2 text-sm font-medium text-primary">
              <CheckCircle2 size={17} /> Sent to the pharmacy workstation
            </div>
          )}
        </Panel>
      </div>
    </main>
  );
}

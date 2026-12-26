import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, LoaderCircle } from "lucide-react";
import { uploadInvoiceFromPhone } from "@workspace/api-client-react";
import { Button, Notice, Panel, errorMessage } from "../components/clinic-ui";

type UploadState = "checking" | "ready" | "uploading" | "uploaded" | "error";

export default function PhoneInvoiceUploadPage() {
  const cameraInput = useRef<HTMLInputElement>(null);
  const activeToken = useRef("");
  const consumedToken = useRef("");
  const currentState = useRef<UploadState>("checking");
  const [token, setToken] = useState("");
  const [state, setState] = useState<UploadState>("checking");
  const [error, setError] = useState("");

  useEffect(() => {
    function handleQrScan() {
      const candidate = window.location.hash.slice(1);
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);

      if (!/^[a-f0-9]{64}$/.test(candidate)) {
        setError("Invalid upload link. Ask the pharmacy desk for a new QR code.");
        currentState.current = "error";
        setState("error");
        return;
      }

      if (candidate === consumedToken.current) {
        if (currentState.current === "uploading") return;
        setError("This QR code was already used. Ask the pharmacy desk for a new one.");
        currentState.current = "error";
        setState("error");
        return;
      }

      activeToken.current = candidate;
      setToken(candidate);
      setError("");
      currentState.current = "ready";
      setState("ready");
    }

    handleQrScan();
    window.addEventListener("hashchange", handleQrScan);
    return () => window.removeEventListener("hashchange", handleQrScan);
  }, []);

  async function sendPhoto(file?: File) {
    if (!file || !token) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setError("Use the camera to take a JPG or PNG photo.");
      currentState.current = "error";
      setState("error");
      return;
    }
    setError("");
    consumedToken.current = token;
    currentState.current = "uploading";
    setState("uploading");
    try {
      await uploadInvoiceFromPhone(
        { file },
        { headers: { "X-Phone-Upload-Token": token } },
      );
      currentState.current = "uploaded";
      setState("uploaded");
    } catch (uploadError) {
      setError(errorMessage(uploadError, "Photo could not be sent. Ask the pharmacy desk for a new QR code."));
      currentState.current = "error";
      setState("error");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-lg">
        <Panel
          className="w-full p-6 sm:p-8"
          title="Supplier invoice"
          detail="Take a clear photo to send it for review."
        >
          {state === "error" && <Notice type="error">{error}</Notice>}
          {state === "uploading" && (
            <Notice type="info">
              <LoaderCircle size={16} className="animate-spin" />
              Sending photo…
            </Notice>
          )}
          {state === "ready" && (
            <>
              <Button
                type="button"
                variant="primary"
                className="min-h-12 w-full justify-center"
                onClick={() => cameraInput.current?.click()}
              >
                <Camera size={18} />Open camera
              </Button>
              <input
                ref={cameraInput}
                className="sr-only"
                type="file"
                accept="image/jpeg,image/png"
                capture="environment"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void sendPhoto(file);
                }}
                aria-label="Take a supplier invoice photo"
              />
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Staff review the photo before saving the purchase.
              </p>
            </>
          )}
          {state === "checking" && (
            <Notice type="info">
              <LoaderCircle size={16} className="animate-spin" />
              Preparing camera…
            </Notice>
          )}
          {state === "uploaded" && (
            <>
              <Notice type="success">Photo sent to the pharmacy desk.</Notice>
              <div className="mt-4 flex items-center gap-2 text-sm font-medium text-primary">
                <CheckCircle2 size={17} /> You can close this page.
              </div>
            </>
          )}
        </Panel>
      </div>
    </main>
  );
}

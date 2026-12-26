import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, LoaderCircle, RefreshCw } from "lucide-react";
import { uploadInvoiceFromPhone } from "@workspace/api-client-react";
import { Button, Notice, Panel, errorMessage } from "../components/clinic-ui";

type UploadState = "checking" | "ready" | "starting-camera" | "camera-ready" | "uploading" | "uploaded" | "error";

export default function PhoneInvoiceUploadPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [token, setToken] = useState("");
  const [state, setState] = useState<UploadState>("checking");
  const [error, setError] = useState("");
  const [cameraError, setCameraError] = useState(false);
  const [cameraAttempt, setCameraAttempt] = useState(0);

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

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setState("starting-camera");
    setCameraError(false);

    async function openCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("This browser cannot open the camera. Open the QR link in Safari or Chrome over HTTPS.");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        setState("camera-ready");
      } catch (cameraOpenError) {
        if (cancelled) return;
        const name = cameraOpenError instanceof DOMException ? cameraOpenError.name : "";
        setError(
          name === "NotAllowedError" || name === "SecurityError"
            ? "Camera access is blocked. Allow camera access for this site, then try again."
            : cameraOpenError instanceof Error
              ? cameraOpenError.message
              : "Could not open the camera. Check the browser camera permission and try again.",
        );
        setCameraError(true);
        setState("error");
      }
    }

    void openCamera();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [token, cameraAttempt]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [state]);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  async function sendPhoto(file?: File) {
    if (!file || !token) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setError("Choose a JPG or PNG invoice photo.");
      setState("error");
      return;
    }
    stopCamera();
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
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setError("The camera is still starting. Wait a moment and try again.");
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("The photo could not be prepared. Try opening the camera again.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setError("The photo could not be prepared. Try opening the camera again.");
        return;
      }
      void sendPhoto(new File([blob], "supplier-invoice.jpg", { type: "image/jpeg" }));
    }, "image/jpeg", 0.88);
  }

  function retryCamera() {
    setError("");
    setCameraError(false);
    setState("ready");
    setCameraAttempt((attempt) => attempt + 1);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-lg">
        <Panel
          className="w-full p-6 sm:p-8"
          title="Send supplier invoice"
          detail="The camera will open so you can photograph the supplier invoice."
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
          {(state === "checking" || state === "ready" || state === "starting-camera") && (
            <Notice type="info">
              <LoaderCircle size={16} className="animate-spin" />
              Opening the camera. Allow camera access if your browser asks.
            </Notice>
          )}
          {state === "camera-ready" && (
            <>
              <p className="mb-4 text-sm leading-6 text-muted-foreground">
                Center the supplier invoice in the camera. This one-time link accepts one photo and expires after 10 minutes. Staff will review it before saving the purchase.
              </p>
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                aria-label="Live camera view of supplier invoice"
                className="mb-4 aspect-[3/4] max-h-[58vh] w-full bg-black object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              <Button
                type="button"
                variant="primary"
                className="min-h-12 w-full justify-center"
                onClick={capturePhoto}
              >
                <Camera size={18} /> Capture and send invoice
              </Button>
            </>
          )}
          {state === "error" && cameraError && (
            <Button type="button" variant="primary" className="mt-4 min-h-12 w-full justify-center" onClick={retryCamera}>
              <RefreshCw size={17} />Try camera again
            </Button>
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

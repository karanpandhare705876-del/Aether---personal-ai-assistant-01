import React, { useEffect, useRef, useState } from "react";
import { Camera, X, RotateCcw, Check, ShieldAlert } from "lucide-react";

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (fileData: {
    name: string;
    mimeType: string;
    dataBase64: string;
    previewUrl: string;
    sizeBytes: number;
  }) => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  open,
  onClose,
  onCapture,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedBase64, setCapturedBase64] = useState<string | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    setError(null);
    setCapturedUrl(null);
    setCapturedBase64(null);
    stopStream();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera access is not supported in this browser environment.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError(
          "Camera permission was denied. Click the camera/lock icon in your address bar (or OS Camera Privacy settings) to allow access, then tap Retry Camera."
        );
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setError("No camera device was detected on this system.");
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to access camera. Check browser permissions."
        );
      }
    }
  };

  useEffect(() => {
    if (open) {
      void startCamera();
    } else {
      stopStream();
    }
    return () => stopStream();
  }, [open]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    const base64 = dataUrl.split(",")[1] ?? "";
    setCapturedUrl(dataUrl);
    setCapturedBase64(base64);
    stopStream();
  };

  const handleConfirm = () => {
    if (!capturedBase64 || !capturedUrl) return;
    const approxBytes = Math.round((capturedBase64.length * 3) / 4);
    onCapture({
      name: `camera-capture-${Date.now()}.jpg`,
      mimeType: "image/jpeg",
      dataBase64: capturedBase64,
      previewUrl: capturedUrl,
      sizeBytes: approxBytes,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Camera Capture"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-neutral-800 bg-[#0d0d0f] shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Camera className="h-4 w-4 text-sky-400" />
            <span>Capture Photo</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4">
          {error ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-500/40 bg-rose-950/20 p-6 text-center">
              <ShieldAlert className="h-7 w-7 text-rose-400" />
              <p className="text-xs leading-relaxed text-rose-200">{error}</p>
              <button
                type="button"
                onClick={() => void startCamera()}
                className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                Retry Camera
              </button>
            </div>
          ) : capturedUrl ? (
            <img
              src={capturedUrl}
              alt="Captured preview"
              className="max-h-[340px] w-full rounded-xl object-contain bg-black"
            />
          ) : (
            <video
              ref={videoRef}
              playsInline
              muted
              className="max-h-[340px] w-full rounded-xl bg-black object-cover"
            />
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-neutral-800 bg-black/40 px-5 py-3">
          {capturedUrl ? (
            <>
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-700 px-3.5 py-2 text-xs font-medium text-neutral-200 hover:bg-neutral-800 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retake</span>
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Attach Photo</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[38px] rounded-xl border border-neutral-700 px-3.5 py-2 text-xs font-medium text-neutral-300 hover:bg-neutral-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(error)}
                onClick={handleSnap}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-45 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Snap Photo</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

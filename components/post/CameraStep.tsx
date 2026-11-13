"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, EyeOff, ImageIcon, LoaderCircle, Undo2 } from "lucide-react";
import { processPhotoFile, processVideoFrame, type ProcessedPhoto } from "@/lib/photo/process";

type Mode = "starting" | "live" | "fallback";

const PHOTO_FAILED = "Couldn't read that photo. Try again or pick another one.";

/**
 * Step 1: the camera opens as soon as the page loads. If the camera is denied
 * or missing (old browser, plain http), big buttons open the phone's own
 * camera or gallery instead. Every photo is processed on the phone before it
 * goes anywhere (lib/photo/process.ts).
 */
export function CameraStep({
  idCard,
  canGoBack,
  onReady,
  onPhoto,
  onToggleIdCard,
  onBack,
}: {
  /** The item is an ID card: warn before the photo is taken (rule PO2). */
  idCard: boolean;
  /** A photo was already taken (this is a retake): offer to keep it. */
  canGoBack: boolean;
  /** The viewfinder or the fallback buttons are showing: the timer starts here. */
  onReady: () => void;
  onPhoto: (photo: ProcessedPhoto) => void;
  onToggleIdCard: () => void;
  onBack: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>("starting");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  }, [onReady]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMode("fallback");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        });
        if (cancelled || !video.current) {
          stop();
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
        if (!cancelled) setMode("live");
      } catch {
        // Denied, no camera, or busy: the phone's own camera app still works.
        if (!cancelled) setMode("fallback");
      }
    }
    void start();
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  useEffect(() => {
    if (mode !== "starting") ready.current();
  }, [mode]);

  async function take(process: () => Promise<ProcessedPhoto>) {
    setBusy(true);
    setError(null);
    try {
      onPhoto(await process());
    } catch {
      setError(PHOTO_FAILED);
      setBusy(false);
    }
  }

  function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void take(() => processPhotoFile(file));
  }

  const idWarning = idCard && (
    <div className="flex gap-2 rounded-card bg-white p-3 text-small text-ink">
      <EyeOff className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
      <p>
        <strong>Cover the name, photo and number first.</strong> Only the owner will see this photo.
      </p>
    </div>
  );

  return (
    <div className="mt-3">
      <div className="relative aspect-[4/5] overflow-hidden rounded-card bg-ink">
        {/* Always rendered so the stream has somewhere to go; hidden in fallback. */}
        <video
          ref={video}
          muted
          playsInline
          aria-label="Camera"
          className={`size-full object-cover ${mode === "live" ? "" : "hidden"}`}
        />
        {mode === "starting" && (
          <p className="absolute inset-0 flex items-center justify-center gap-2 text-white">
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} aria-hidden="true" />
            Opening the camera…
          </p>
        )}
        {mode === "fallback" && (
          <div className="absolute inset-0 flex flex-col items-stretch justify-center gap-3 p-6">
            <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-pill bg-lime px-5 font-bold text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-white">
              <Camera className="size-6" strokeWidth={1.75} aria-hidden="true" />
              Take a photo
              <input type="file" accept="image/*" capture="environment" onChange={onFile} className="sr-only" disabled={busy} />
            </label>
            <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-pill border-[1.5px] border-white px-5 font-bold text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-white">
              <ImageIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
              Choose from gallery
              <input type="file" accept="image/*" onChange={onFile} className="sr-only" disabled={busy} />
            </label>
            <p className="text-center text-small text-white">The camera didn&apos;t open here, so use your phone&apos;s camera.</p>
          </div>
        )}
        {idWarning && <div className="absolute inset-x-3 top-3">{idWarning}</div>}
        {busy && (
          <p className="absolute inset-0 flex items-center justify-center gap-2 bg-ink/60 text-white">
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} aria-hidden="true" />
            Getting the photo ready…
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-small text-alert">
          {error}
        </p>
      )}

      <div className={`mt-4 grid-cols-[1fr_auto_1fr] items-center gap-2 ${mode === "fallback" ? "hidden" : "grid"}`}>
        <label className="flex min-h-11 cursor-pointer items-center gap-1.5 justify-self-start rounded-pill px-2 font-bold text-teal has-focus-visible:outline-2 has-focus-visible:outline-teal">
          <ImageIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
          Use gallery
          <input type="file" accept="image/*" onChange={onFile} className="sr-only" disabled={busy} data-testid="gallery-input" />
        </label>

        <button
          type="button"
          onClick={() => video.current && void take(() => processVideoFrame(video.current!))}
          disabled={mode !== "live" || busy}
          aria-label="Take photo"
          className="flex size-[76px] items-center justify-center rounded-pill border-4 border-ink bg-white disabled:opacity-40"
        >
          <span className="size-[58px] rounded-pill bg-lime" />
        </button>

        {canGoBack ? (
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-11 items-center gap-1.5 justify-self-end rounded-pill px-2 font-bold text-teal"
          >
            <Undo2 className="size-5" strokeWidth={1.75} aria-hidden="true" />
            Keep last
          </button>
        ) : (
          <span />
        )}
      </div>

      <div className="mt-2 flex justify-center gap-4">
        {mode === "fallback" && canGoBack && (
          <button type="button" onClick={onBack} className="min-h-11 px-2 text-small text-teal underline underline-offset-4">
            Keep last photo
          </button>
        )}
        <button
          type="button"
          onClick={onToggleIdCard}
          className="min-h-11 px-2 text-small text-teal underline underline-offset-4"
        >
          {idCard ? "Not an ID card" : "It's an ID card"}
        </button>
      </div>
    </div>
  );
}

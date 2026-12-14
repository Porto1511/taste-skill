"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "@phosphor-icons/react";

/**
 * Camera scanner for net tags (Data Matrix and QR codes, plus barcodes).
 * Calls onCode for every new code it reads.  Close it with onClose.
 */
export function Scanner({ onCode, onClose, hint }: { onCode: (text: string) => void; onClose: () => void; hint?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const last = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const cb = useRef(onCode);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  useEffect(() => { cb.current = onCode; }, [onCode]);

  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    (async () => {
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.DATA_MATRIX, BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.EAN_13]);
        hints.set(DecodeHintType.TRY_HARDER, true);
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
        if (cancelled || !video.current) return;
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } }, video.current,
          (result) => {
            if (!result) return;
            const text = result.getText();
            const now = Date.now();
            if (text === last.current.text && now - last.current.at < 2500) return; // same tag still in view
            last.current = { text, at: now };
            navigator.vibrate?.(60);
            setFlash(true); setTimeout(() => setFlash(false), 250);
            cb.current(text);
          });
        if (cancelled) controls.stop(); else stop = () => controls.stop();
      } catch (e) {
        const name = (e as { name?: string }).name;
        setError(name === "NotAllowedError" ? "The camera is blocked. Allow the camera for this site in your phone's settings, or type the number instead."
          : name === "NotFoundError" ? "No camera found. Type the number on the tag instead." : "Couldn't start the camera. Type the number on the tag instead.");
      }
    })();
    return () => { cancelled = true; stop?.(); };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" role="dialog" aria-label="Scan a net tag">
      <div className="flex items-center justify-between px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <p className="text-[15px] font-semibold">{hint ?? "Point at the tag"}</p>
        <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-full bg-white/15" aria-label="Close the scanner"><X className="size-6" weight="bold" /></button>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <video ref={video} className="size-full object-cover" muted playsInline />
        <div aria-hidden className={`pointer-events-none absolute left-1/2 top-1/2 size-56 -translate-x-1/2 -translate-y-1/2 rounded-2xl border-4 transition-colors ${flash ? "border-[#3ecf6e]" : "border-white/80"}`} />
        {error && <p className="absolute inset-x-4 top-4 rounded-xl bg-white p-4 text-[15px] text-ink">{error}</p>}
      </div>
      <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <button type="button" onClick={onClose} className="h-14 w-full rounded-xl bg-white text-[17px] font-bold text-ink">Done</button>
      </div>
    </div>
  );
}

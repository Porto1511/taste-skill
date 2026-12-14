"use client";

import { useEffect, useState } from "react";
import { BellRinging, BellSlash } from "@phosphor-icons/react";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type State = "loading" | "unsupported" | "ios-install" | "blocked" | "off" | "on" | "busy";

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register("/sw.js");
}

/** Switch phone/computer notifications on or off for this device. */
export function PushToggle({ publicKey, compact = false }: { publicKey: string | null; compact?: boolean }) {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);
  const [tested, setTested] = useState<string | null>(null);

  async function sendTest() {
    setError(null); setTested("Sending…");
    const res = await fetch("/api/push/test", { method: "POST" }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) { setTested(null); return setError(body.error ?? "The test couldn't be sent."); }
    setTested(body.sent ? "Sent — it should pop up in a few seconds." : "The server couldn't reach this device. Turn notifications off and on again.");
  }

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
      if (!publicKey || !("serviceWorker" in navigator)) return setState("unsupported");
      if (!("PushManager" in window) || !("Notification" in window)) return setState(ios && !installed ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const sub = await (await registration()).pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [publicKey]);

  async function turnOn() {
    setError(null); setState("busy");
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) });
      const res = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't switch notifications on.");
      setState("on");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't switch notifications on."); setState("off");
    }
  }

  async function turnOff() {
    setError(null); setState("busy");
    const sub = await (await registration()).pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    setState("off");
  }

  if (state === "loading") return null;
  // The prompt on the dashboard/jobs page: shown until it's on, including why it can't be (iPhone not installed, blocked).
  if (compact && (state === "on" || state === "unsupported" || state === "busy")) return null;
  const msg: Partial<Record<State, string>> = {
    unsupported: "This browser can't show notifications. On a phone, use Chrome (Android) or Safari (iPhone).",
    "ios-install": "On iPhone, add Newby Site to your Home Screen first (Safari → Share → Add to Home Screen), open it from there, then come back here.",
    blocked: "Notifications are blocked for Newby Site. Allow them in your phone's or browser's settings, then come back here.",
  };
  return (
    <div className={cn("grid gap-2", compact && "rounded-[var(--radius-card)] bg-signal-soft p-4 ring-1 ring-signal/40")}>
      {compact && <p className="font-semibold">Get alerts on this device</p>}
      {state === "on" ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-2 font-semibold text-ok"><BellRinging className="size-5" weight="fill" /> Notifications are on for this device</span>
          <button type="button" onClick={sendTest} className={buttonClass("secondary", "sm")}>Send me a test</button>
          <button type="button" onClick={turnOff} className={buttonClass("ghost", "sm")}>Turn off</button>
        </div>
      ) : msg[state] ? (
        <p className="flex items-start gap-2 text-[14px] text-muted"><BellSlash className="mt-0.5 size-5 shrink-0" /> {msg[state]}</p>
      ) : (
        <button type="button" onClick={turnOn} disabled={state === "busy"} className={buttonClass("dark", "lg", "justify-self-start")}>
          <BellRinging className="size-5" weight="fill" /> {state === "busy" ? "Switching on…" : "Turn on notifications"}
        </button>
      )}
      {!compact && <p className="text-[13px] text-muted">A ping on this phone or computer whenever there&apos;s something for you: issues, sign-offs, replies, jobs and more. Do it on each device you use.</p>}
      {tested && <p className="text-[13px] font-medium text-ok" role="status">{tested}</p>}
      {error && <p className="text-[13px] font-medium text-danger" role="alert">{error}</p>}
    </div>
  );
}

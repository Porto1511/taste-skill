"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SignaturePad, type SignaturePadHandle } from "@/components/handover/signature-pad";
import { Alert } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";

/** Sign for PPE issued to you, on your own phone. */
export function SignPpe({ issueId }: { issueId: string }) {
  const pad = useRef<SignaturePadHandle>(null);
  const router = useRouter();
  const [ink, setInk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true); setError(null);
    try {
      const blob = await pad.current!.toBlob();
      const f = new FormData();
      f.set("issueId", issueId);
      if (blob) f.set("signature", blob, "signature.png");
      const res = await fetch("/api/ppe/sign", { method: "POST", body: f });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't save the signature. Try again.");
      router.refresh();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <div className="grid gap-3">
      <p className="text-[15px] font-semibold">Sign to say you&apos;ve received this PPE</p>
      <SignaturePad ref={pad} onChange={setInk} />
      {error && <Alert tone="danger">{error}</Alert>}
      <button type="button" onClick={save} disabled={!ink || busy} className={buttonClass("primary", "xl")}>{busy ? "Saving…" : "Sign"}</button>
    </div>
  );
}

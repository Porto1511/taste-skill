"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SignaturePad, type SignaturePadHandle } from "@/components/handover/signature-pad";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";

type Person = { user_id: string; full_name: string; company_name: string; signed: boolean };

async function send(form: FormData) {
  const res = await fetch("/api/toolbox/sign", { method: "POST", body: form });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't save the signature. Try again.");
}

/** Sign for yourself on your own phone. */
export function SignMyself({ sessionId }: { sessionId: string }) {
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
      f.set("sessionId", sessionId);
      if (blob) f.set("signature", blob, "signature.png");
      await send(f);
      router.refresh();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <div className="grid gap-3">
      <p className="text-[15px] font-semibold">Sign to say you&apos;ve had this talk and understood it</p>
      <SignaturePad ref={pad} onChange={setInk} />
      {error && <Alert tone="danger">{error}</Alert>}
      <button type="button" onClick={save} disabled={!ink || busy} className={buttonClass("primary", "xl")}>{busy ? "Saving…" : "Sign"}</button>
    </div>
  );
}

/** The giver's phone, passed round: pick a name (or type one), sign, next. */
export function PassRound({ sessionId, people }: { sessionId: string; people: Person[] }) {
  const pad = useRef<SignaturePadHandle>(null);
  const router = useRouter();
  const waiting = people.filter((p) => !p.signed);
  const [who, setWho] = useState<string>(waiting[0]?.user_id ?? "other");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [ink, setInk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const typed = who === "other";
  async function save() {
    setBusy(true); setError(null);
    try {
      const blob = await pad.current!.toBlob();
      const f = new FormData();
      f.set("sessionId", sessionId);
      if (typed) { f.set("name", name); f.set("companyName", company); } else f.set("userId", who);
      if (blob) f.set("signature", blob, "signature.png");
      await send(f);
      const signedName = typed ? name : people.find((p) => p.user_id === who)?.full_name ?? "";
      setDone(signedName);
      const next = waiting.find((p) => p.user_id !== who);
      setWho(next?.user_id ?? "other");
      setName(""); setCompany("");
      pad.current?.clear(); setInk(false);
      router.refresh();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="grid gap-3">
      <p className="text-[15px] font-semibold">Pass the phone round</p>
      <p className="-mt-2 text-[13.5px] text-muted">Each person picks their name and signs. Someone not on the list (no login)? Pick &quot;Someone else&quot; and type their name.</p>
      {done && <Alert tone="ok">{done} has signed. Next person.</Alert>}
      <Field label="Who's signing" htmlFor="tb-who">
        <Select id="tb-who" value={who} onChange={(e) => setWho(e.target.value)}>
          {waiting.map((p) => <option key={p.user_id} value={p.user_id}>{p.full_name} — {p.company_name}</option>)}
          <option value="other">Someone else (type their name)</option>
        </Select>
      </Field>
      {typed && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Their name" htmlFor="tb-name"><Input id="tb-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" /></Field>
          <Field label="Their company" htmlFor="tb-company" optional><Input id="tb-company" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={120} autoComplete="off" /></Field>
        </div>
      )}
      <SignaturePad ref={pad} onChange={setInk} />
      {error && <Alert tone="danger">{error}</Alert>}
      <button type="button" onClick={save} disabled={!ink || busy || (typed && name.trim().length < 2)} className={buttonClass("primary", "xl")}>{busy ? "Saving…" : "Save signature"}</button>
    </div>
  );
}

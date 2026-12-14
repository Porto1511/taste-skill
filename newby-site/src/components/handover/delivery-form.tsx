"use client";

import { useRouter } from "next/navigation";
import { useRef, useMemo, useState } from "react";
import { useWalkthrough } from "@/lib/walkthrough";
import { useFormDraft, useFormSteps } from "@/lib/form-draft";
import { DraftNotice } from "./draft-notice";
import { Check, Plus, Trash, PenNib, HandArrowDown, Camera, Images, X } from "@phosphor-icons/react";
import { compressImage } from "@/lib/compress-image";
import { cn } from "@/lib/cn";
import { Alert, Field, Input, Textarea } from "@/components/ui/form";
import { PrintName, SignaturePad, type SignaturePadHandle } from "./signature-pad";

type Item = { description: string; quantity: string };
type Photo = { key: string; blob: Blob; url: string; caption: string };
const MAX_PHOTOS = 8;
type Receiver = { name: string; position: string; company: string; email: string };
export const DELIVERY_DECLARATION = "I confirm the goods listed above have been received, subject to any notes recorded.";

type Job = { jobId: string | null; number: string; name: string; address: string };
export type KnownJob = { id: string; job_number: string; name: string; address: string; main_contractor: string | null; site_contact_name: string | null };

/** Delivery note. The job is typed in (it may not be set up yet); a known job number fills in the rest. */
export function DeliveryForm({ defaultJob, knownJobs, me, defaultReceiver }: {
  defaultJob: Job; knownJobs: KnownJob[]; me: { name: string }; defaultReceiver: Receiver;
}) {
  const router = useRouter();
  const walk = useWalkthrough(); // demo account: Next never blocks
  const [job, setJob] = useState<Job>(defaultJob);
  const onJobNumber = (number: string) => {
    const known = knownJobs.find((k) => k.job_number.toLowerCase() === number.trim().toLowerCase());
    if (!known) return setJob((j) => ({ ...j, number, jobId: null }));
    setJob({ jobId: known.id, number: known.job_number, name: known.name, address: known.address });
    setReceiver((r) => ({ ...r, name: r.name || known.site_contact_name || "", company: r.company || (known.main_contractor ?? "").replace(/ \(fictional\)$/, "") }));
  };
  const { step, go } = useFormSteps<1 | 2 | 3>(1);
  const [items, setItems] = useState<Item[]>([{ description: "", quantity: "" }]);
  const [deliveredBy, setDeliveredBy] = useState(me.name);
  const [vehicleReg, setVehicleReg] = useState("");
  const [notes, setNotes] = useState("");
  const [receiver, setReceiver] = useState<Receiver>(defaultReceiver);
  const [driverSig, setDriverSig] = useState<Blob | null>(null);
  const [driverInk, setDriverInk] = useState(false);
  const [receiverInk, setReceiverInk] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receiverSig, setReceiverSig] = useState<Blob | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const snapshot = useMemo(() => ({ step, job, items, deliveredBy, vehicleReg, notes, receiver, driverSig, receiverSig, confirmed, photos: photos.map((p) => ({ key: p.key, blob: p.blob, caption: p.caption })) }), [step, job, items, deliveredBy, vehicleReg, notes, receiver, driverSig, receiverSig, confirmed, photos]);
  const draft = useFormDraft(`delivery:${defaultJob.jobId ?? "new"}`, snapshot, (d) => {
    setJob(d.job); setItems(d.items); setDeliveredBy(d.deliveredBy); setVehicleReg(d.vehicleReg); setNotes(d.notes);
    setReceiver(d.receiver); setDriverSig(d.driverSig); setReceiverSig(d.receiverSig); setConfirmed(d.confirmed);
    setPhotos((d.photos ?? []).map((p) => ({ ...p, url: URL.createObjectURL(p.blob) })));
    if (d.step > 1) go(d.step);
  });
  const driverPad = useRef<SignaturePadHandle>(null);
  const receiverPad = useRef<SignaturePadHandle>(null);
  const filled = items.filter((i) => i.description.trim());
  const goTo = (n: 1 | 2 | 3) => { setError(null); go(n); };
  // Photos are shrunk on the phone before they're sent.
  async function addPhotos(list: FileList | null) {
    if (!list) return;
    const files = Array.from(list).slice(0, MAX_PHOTOS - photos.length);
    const added = await Promise.all(files.map(async (f, i) => {
      const blob = await compressImage(f);
      return { key: `${Date.now()}-${i}`, blob, url: URL.createObjectURL(blob), caption: "" };
    }));
    setPhotos((p) => [...p, ...added]);
  }
  const setItem = (i: number, patch: Partial<Item>) => setItems((all) => all.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function submit() {
    setError(null);
    if (receiver.name.trim().length < 2) return setError("The receiver needs to print their name.");
    if (receiver.company.trim().length < 2) return setError("Enter the receiver's company.");
    if (!receiverPad.current || receiverPad.current.isEmpty()) return setError("The receiver needs to sign in the box.");
    if (!confirmed) return setError("Tick the confirmation.");
    const sig = await receiverPad.current.toBlob();
    if (!driverSig) return setError("Go back a step and get the driver to sign first.");
    if (!sig) return setError("A signature could not be captured. Please try again.");
    const fd = new FormData();
    if (job.jobId) fd.set("jobId", job.jobId);
    fd.set("jobNumber", job.number);
    fd.set("jobName", job.name);
    fd.set("jobAddress", job.address);
    fd.set("items", JSON.stringify(filled));
    fd.set("deliveredBy", deliveredBy);
    fd.set("vehicleReg", vehicleReg);
    fd.set("notes", notes);
    fd.set("receiverName", receiver.name);
    fd.set("receiverCompany", receiver.company);
    fd.set("receiverPosition", receiver.position);
    fd.set("receiverEmail", receiver.email);
    fd.set("confirmed", "1");
    fd.set("signature", sig, "receiver.png");
    fd.set("driverSignature", driverSig, "driver.png");
    photos.forEach((p, i) => { fd.append("photos", p.blob, `photo-${i + 1}.jpg`); fd.append("captions", p.caption); });
    setBusy(true);
    try {
      const res = await fetch("/api/deliveries", { method: "POST", body: fd });
      const body = await res.json().catch(() => ({}));
      if (res.status === 201 && body.href) { await draft.discard(); router.push(`${body.href}?signed=1`); router.refresh(); return; }
      setError(res.status === 413 ? "Too much to send in one go — remove a photo or two and try again." : body.error ?? "The delivery note could not be saved.");
    } catch {
      setError("No connection — nothing has been saved yet. Move to better signal and tap Sign & submit again.");
    }
    setBusy(false);
  }

  const summary = (
    <div className="grid gap-2 rounded-2xl border border-line bg-card p-4 text-[14px]">
      <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted">Delivery note · {job.number}</p>
      {job.name && <p className="font-semibold">{job.name}</p>}
      <p className="text-[13px] text-muted">{job.address}</p>
      <ul className="grid gap-1 border-t border-line pt-2">
        {filled.map((it, i) => <li key={i} className="flex justify-between gap-3"><span>{it.description}</span><span className="tabular font-semibold">{it.quantity}</span></li>)}
      </ul>
      <p className="border-t border-line pt-2 text-[13px]">Delivered by <span className="font-semibold">{deliveredBy}</span>{vehicleReg ? ` · ${vehicleReg.toUpperCase()}` : ""}</p>
      {notes && <p className="rounded-lg bg-warn-soft p-2 text-[13px] text-[#6b3300]"><span className="font-semibold">Notes: </span>{notes}</p>}
    </div>
  );

  return (
    <div className="grid gap-5">
      <DraftNotice show={draft.restored} onStartAgain={async () => { await draft.discard(); location.reload(); }} />
      <ol className="grid grid-cols-3 gap-1.5 text-[12.5px] font-semibold">
        {["Delivery", "Driver signs", "Receiver signs"].map((s, i) => (
          <li key={s} className={cn("flex items-center gap-1.5 rounded-xl px-2.5 py-2", step === i + 1 ? "bg-ink text-white" : "bg-ink/[0.06] text-muted")}>
            <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[12px]", step > i + 1 ? "bg-ok text-white" : step === i + 1 ? "bg-brand text-white" : "bg-ink/10")}>
              {step > i + 1 ? <Check className="size-3" weight="bold" /> : i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <>
          <div className="grid gap-3 rounded-2xl bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-line">
            <Field label="Job number" htmlFor="jobNumber" hint={job.jobId ? "Matched to a job we already have — details filled in." : undefined}>
              <Input id="jobNumber" value={job.number} onChange={(e) => onJobNumber(e.target.value)} list="known-jobs" autoComplete="off" className="font-mono uppercase" maxLength={40} placeholder="e.g. Newby-2611" />
              <datalist id="known-jobs">{knownJobs.map((k) => <option key={k.id} value={k.job_number}>{k.name}</option>)}</datalist>
            </Field>
            <Field label="Site / job name" htmlFor="jobName" optional>
              <Input id="jobName" value={job.name} onChange={(e) => setJob({ ...job, name: e.target.value })} maxLength={160} />
            </Field>
            <Field label="Delivery address" htmlFor="jobAddress">
              <Textarea id="jobAddress" rows={2} className="min-h-0" value={job.address} onChange={(e) => setJob({ ...job, address: e.target.value })} maxLength={300} />
            </Field>
          </div>
          <div className="grid gap-2">
            <p className="text-sm font-semibold">What&apos;s been delivered?</p>
            {items.map((it, i) => (
              <div key={i} className="grid grid-cols-[1fr_6rem_auto] gap-2">
                <Input value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} placeholder="e.g. MD60 deck sheets, bundle 14" aria-label={`Item ${i + 1}`} maxLength={300} />
                <Input value={it.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} placeholder="Qty" aria-label={`Quantity ${i + 1}`} maxLength={40} />
                {items.length > 1
                  ? <button type="button" onClick={() => setItems((all) => all.filter((_, j) => j !== i))} className="grid w-11 place-items-center text-danger" aria-label={`Remove item ${i + 1}`}><Trash className="size-5" /></button>
                  : <span className="w-11" />}
              </div>
            ))}
            <button type="button" onClick={() => setItems((all) => [...all, { description: "", quantity: "" }])}
              className="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink/30 bg-card text-[15px] font-semibold">
              <Plus className="size-5" weight="bold" /> Add another item
            </button>
          </div>
          <div className="grid grid-cols-[1fr_8rem] gap-2">
            <Field label="Delivered by" htmlFor="by"><Input id="by" value={deliveredBy} onChange={(e) => setDeliveredBy(e.target.value)} maxLength={120} /></Field>
            <Field label="Vehicle reg" htmlFor="reg" optional><Input id="reg" value={vehicleReg} onChange={(e) => setVehicleReg(e.target.value)} className="font-mono uppercase" maxLength={12} /></Field>
          </div>
          <Field label="Notes (shortages / damage)" htmlFor="notes" optional>
            <Textarea id="notes" rows={2} className="min-h-0" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
          </Field>
          <div className="grid gap-2">
            <p className="text-sm font-semibold">Photos of the delivery <span className="font-normal text-muted">{photos.length}/{MAX_PHOTOS} · for proof</span></p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={photos.length >= MAX_PHOTOS} onClick={() => camera.current?.click()} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-ink text-[15px] font-semibold text-white disabled:opacity-40"><Camera className="size-5" weight="fill" /> Take photo</button>
              <button type="button" disabled={photos.length >= MAX_PHOTOS} onClick={() => gallery.current?.click()} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-card text-[15px] font-semibold disabled:opacity-40"><Images className="size-5" /> From gallery</button>
              <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Take a photo" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
              <input ref={gallery} type="file" accept="image/*" multiple className="sr-only" aria-label="Choose photos" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
            </div>
            {photos.map((p, i) => (
              <div key={p.key} className="grid grid-cols-[4rem_1fr_auto] items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="size-16 rounded-xl object-cover" />
                <Input aria-label={`Caption for photo ${i + 1}`} placeholder={`Caption for photo ${i + 1} (optional)`} value={p.caption} maxLength={300}
                  onChange={(e) => setPhotos((all) => all.map((x) => (x.key === p.key ? { ...x, caption: e.target.value } : x)))} />
                <button type="button" onClick={() => setPhotos((all) => all.filter((x) => x.key !== p.key))} className="grid size-11 place-items-center rounded-xl text-danger" aria-label={`Remove photo ${i + 1}`}><X className="size-5" /></button>
              </div>
            ))}
          </div>
          {error && <Alert>{error}</Alert>}
          <button type="button" onClick={() => {
            if (walk) return goTo(2);
            if (!job.number.trim()) return setError("Enter the job number.");
            if (job.address.trim().length < 3) return setError("Enter the delivery address.");
            if (!filled.length) return setError("Add what's been delivered.");
            if (deliveredBy.trim().length < 2) return setError("Who delivered it?");
            goTo(2);
          }} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-brand text-[17px] font-bold text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.18)]">
            <PenNib className="size-6" weight="bold" /> Next: driver signs
          </button>
        </>
      )}

      {step === 2 && (
        <>
          {summary}
          <div><PrintName id="dname" label="Driver — print name" value={deliveredBy} onChange={setDeliveredBy} /><p className="mb-2 mt-3 text-sm font-semibold">Signature</p><SignaturePad ref={driverPad} onChange={setDriverInk} initial={driverSig} onSigned={setDriverSig} /></div>
          {error && <Alert>{error}</Alert>}
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={() => goTo(1)} className="h-14 rounded-xl border border-line-strong bg-card px-5 font-semibold">Back</button>
            <button type="button" disabled={!walk && !driverInk} onClick={async () => {
              if (walk) return goTo(3);
              if (deliveredBy.trim().length < 2) return setError("Print the driver's name.");
              if (!driverPad.current || driverPad.current.isEmpty()) return setError("Sign in the box.");
              setDriverSig(await driverPad.current.toBlob()); goTo(3);
            }} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-brand text-[17px] font-bold text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.18)] disabled:opacity-40">
              <HandArrowDown className="size-6" weight="bold" /> Next: receiver signs
            </button>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <div className="rounded-2xl bg-ink p-4 text-white">
            <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-signal">Hand the phone to the person receiving the delivery</p>
            <p className="mt-1 text-[14px] text-white/70">Check the goods below, then print your name and sign.</p>
          </div>
          {summary}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Position" htmlFor="rpos" optional><Input id="rpos" value={receiver.position} onChange={(e) => setReceiver({ ...receiver, position: e.target.value })} /></Field>
            <Field label="Company" htmlFor="rcomp"><Input id="rcomp" value={receiver.company} onChange={(e) => setReceiver({ ...receiver, company: e.target.value })} /></Field>
            <Field label="Email for your copy" htmlFor="rmail" optional><Input id="rmail" type="email" value={receiver.email} onChange={(e) => setReceiver({ ...receiver, email: e.target.value })} /></Field>
          </div>
          <div><PrintName id="rname" label="Received by — print name" value={receiver.name} onChange={(v) => setReceiver({ ...receiver, name: v })} /><p className="mb-2 mt-3 text-sm font-semibold">Signature</p><SignaturePad ref={receiverPad} onChange={setReceiverInk} initial={receiverSig} onSigned={setReceiverSig} /></div>
          <label className="flex items-start gap-3 rounded-2xl border border-line bg-card p-4">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-6 shrink-0 accent-ink" />
            <span className="text-[14px] leading-snug">{DELIVERY_DECLARATION}</span>
          </label>
          {error && <Alert>{error}</Alert>}
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={() => goTo(2)} className="h-14 rounded-xl border border-line-strong bg-card px-5 font-semibold">Back</button>
            <button type="button" onClick={submit} disabled={busy || (!walk && (!receiverInk || !confirmed))} className="h-14 rounded-xl bg-ok text-[17px] font-bold text-white disabled:opacity-40">
              {busy ? "Saving…" : "Sign & submit"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

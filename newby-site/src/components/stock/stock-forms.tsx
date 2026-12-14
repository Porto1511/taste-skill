"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Table } from "@phosphor-icons/react";
import { officeStockAction, requestStockAction, saveStockItemAction, takeStockAction } from "@/server/actions/stock";
import { FormMessage, SubmitButton } from "@/components/ui/form-client";
import { Alert } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { ActionState } from "@/lib/action-state";
import type { StockItem } from "@/server/queries/stock";

type Job = { id: string; job_number: string; name: string };

/** Each item with a - / + stepper.  Posts qty_<id>. */
function Stepper({ items, showStock = true }: { items: StockItem[]; showStock?: boolean }) {
  const [qty, setQty] = useState<Record<string, number>>({});
  const set = (id: string, n: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(9999, n)) }));
  return (
    <ul className="divide-y divide-line rounded-xl bg-card ring-1 ring-line">
      {items.map((i) => {
        const n = qty[i.id] ?? 0;
        return (
          <li key={i.id} className={cn("flex items-center gap-3 px-3 py-2.5", n > 0 && "bg-brand-soft/60")}>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold leading-tight">{i.name}</p>
              {showStock && <p className={cn("text-[12px]", i.low ? "font-semibold text-danger" : "text-muted")}>{i.on_hand} {i.unit} in the yard{i.low ? " · low" : ""}</p>}
            </div>
            <button type="button" onClick={() => set(i.id, n - 1)} disabled={n === 0} className="grid size-11 place-items-center rounded-lg bg-paper ring-1 ring-line disabled:opacity-30" aria-label={`One less ${i.name}`}><Minus className="size-5" weight="bold" /></button>
            <input name={`qty_${i.id}`} value={n || ""} onChange={(e) => set(i.id, Number(e.target.value.replace(/\D/g, "")) || 0)} inputMode="numeric" placeholder="0"
              aria-label={`How many ${i.name}`} className="h-11 w-14 rounded-lg border border-line-strong bg-card text-center text-[17px] font-bold focus:border-brand focus:outline-none" />
            <button type="button" onClick={() => set(i.id, n + 1)} className="grid size-11 place-items-center rounded-lg bg-brand text-white" aria-label={`One more ${i.name}`}><Plus className="size-5" weight="bold" /></button>
          </li>
        );
      })}
    </ul>
  );
}

/** Phone: take from the yard / bring back / ask for an order. */
export function YardForm({ mode, items, jobs }: { mode: "take" | "return" | "order"; items: StockItem[]; jobs: Job[] }) {
  const [state, action] = useActionState<ActionState, FormData>(mode === "order" ? requestStockAction : takeStockAction, {});
  const reset = state.ok ? state.nonce : 0; // fresh form after each save
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state.ok) top.current?.scrollIntoView({ block: "center" }); }, [state]);
  if (!items.length) return <p className="text-[15px] text-muted">The office hasn&apos;t set up the yard stock list yet.</p>;
  return (
    <form action={action} className="grid gap-3">
      <div ref={top}><FormMessage state={state} /></div>
      <input type="hidden" name="mode" value={mode} />
      {mode !== "order" && (
        <label className="grid gap-1.5">
          <span className="text-[14px] font-semibold">{mode === "take" ? "Which job is it for?" : "Which job is it coming back from?"}</span>
          <select name="jobId" defaultValue={jobs.length === 1 ? jobs[0].id : ""} required={mode === "take"}
            className="h-12 rounded-xl border border-line-strong bg-card px-3 text-[16px] focus:border-brand focus:outline-none">
            <option value="">{mode === "take" ? "Pick a job…" : "Not from a job"}</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.job_number} · {j.name}</option>)}
          </select>
        </label>
      )}
      <Stepper key={reset} items={items} showStock={mode !== "order"} />
      <label className="grid gap-1.5">
        <span className="text-[14px] font-semibold">{mode === "order" ? "Anything else? (optional)" : "Note (optional)"}</span>
        <input name="note" maxLength={500} key={reset} placeholder={mode === "order" ? "e.g. need it by Thursday" : ""}
          className="h-12 rounded-xl border border-line-strong bg-card px-3 text-[16px] focus:border-brand focus:outline-none" />
      </label>
      <SubmitButton pendingText="Saving…" className="h-14 text-[17px]">{mode === "take" ? "Log what I'm taking" : mode === "return" ? "Book it back in" : "Send to the office"}</SubmitButton>
    </form>
  );
}

/** Office: stock-take (type the counts) or book a delivery in. */
export function OfficeStockForm({ kind, items }: { kind: "count" | "delivery"; items: StockItem[] }) {
  const [state, action] = useActionState<ActionState, FormData>(officeStockAction, {});
  const reset = state.ok ? state.nonce : 0;
  return (
    <form action={action} className="grid gap-3" key={reset}>
      <FormMessage state={state} />
      <input type="hidden" name="kind" value={kind} />
      <div className="grid gap-y-2">
        {items.map((i) => (
          <label key={i.id} className="flex items-center gap-2 text-[14px]">
            <span className="min-w-0 flex-1 truncate">{i.name} <span className="text-subtle">({kind === "count" ? `now ${i.on_hand}` : i.unit})</span></span>
            <input name={`${kind === "count" ? "count" : "qty"}_${i.id}`} inputMode="numeric" placeholder={kind === "count" ? String(i.on_hand) : "0"}
              aria-label={`${i.name} ${kind === "count" ? "count" : "delivered"}`}
              className="h-10 w-20 rounded-lg border border-line-strong bg-card px-2 text-right text-[15px] focus:border-brand focus:outline-none" />
          </label>
        ))}
      </div>
      <input name="note" maxLength={500} placeholder={kind === "count" ? "Note (optional)" : "Supplier / delivery note (optional)"} aria-label="Note"
        className="h-10 rounded-lg border border-line-strong bg-card px-3 text-[14px] focus:border-brand focus:outline-none" />
      <SubmitButton size="md" pendingText="Saving…">{kind === "count" ? "Save stock-take" : "Book delivery in"}</SubmitButton>
      {kind === "count" && <p className="text-[12px] text-muted">Only fill in the ones you&apos;ve counted. Blank ones stay as they are.</p>}
    </form>
  );
}

export function StockItemForm({ item }: { item?: StockItem }) {
  const [state, action] = useActionState<ActionState, FormData>(saveStockItemAction, {});
  const reset = state.ok && !item ? state.nonce : 0;
  return (
    <form action={action} key={reset} className="grid gap-2">
      <FormMessage state={state} />
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="grid grid-cols-[1fr_5.5rem] gap-2">
        <input name="name" defaultValue={item?.name} required minLength={2} maxLength={80} placeholder="Item, e.g. Ferrules 19mm" aria-label="Item name"
          className="h-10 rounded-lg border border-line-strong bg-card px-3 text-[14px] focus:border-brand focus:outline-none" />
        <input name="unit" defaultValue={item?.unit ?? "box"} maxLength={20} aria-label="Unit" placeholder="box"
          className="h-10 rounded-lg border border-line-strong bg-card px-3 text-[14px] focus:border-brand focus:outline-none" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {!item && <label className="grid gap-1 text-[12px] text-muted">In the yard now<input name="onHand" inputMode="numeric" defaultValue="0" className="h-10 rounded-lg border border-line-strong bg-card px-3 text-[14px] text-ink" /></label>}
        <label className="grid gap-1 text-[12px] text-muted">Warn me at<input name="lowAt" inputMode="numeric" defaultValue={item?.low_at ?? 0} className="h-10 rounded-lg border border-line-strong bg-card px-3 text-[14px] text-ink" /></label>
        {item && <label className="grid gap-1 text-[12px] text-muted">On the list<select name="active" defaultValue={item.active ? "on" : "off"} className="h-10 rounded-lg border border-line-strong bg-card px-2 text-[14px] text-ink"><option value="on">Yes</option><option value="off">No (hidden)</option></select></label>}
      </div>
      <SubmitButton size="sm" variant={item ? "secondary" : "primary"} pendingText="Saving…">{item ? "Save" : "Add to the list"}</SubmitButton>
    </form>
  );
}

export function StockTakeUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const send = async (file: File) => {
    setBusy(true); setMsg(null);
    const fd = new FormData(); fd.set("file", file);
    const res = await fetch("/api/stock/import", { method: "POST", body: fd }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { setMsg({ tone: "danger", text: body?.error ?? "Couldn't read that file." }); return; }
    setMsg({ tone: "ok", text: `${body.total} counts loaded${body.added ? `, ${body.added} new item${body.added === 1 ? "" : "s"} added to the list` : ""}.` });
    router.refresh();
  };
  return (
    <div className="grid gap-2">
      <input ref={input} type="file" accept=".xlsx,.csv" className="sr-only" aria-label="Choose the stock-take spreadsheet"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); e.target.value = ""; }} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={buttonClass("secondary", "md", "w-full")}>
        <Table className="size-5" /> {busy ? "Loading…" : "Upload a stock-take spreadsheet"}
      </button>
      <p className="text-[12px] text-muted">Item in one column, count in the next (headings like Item and Count are fine). Counts replace what&apos;s on here.</p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
}

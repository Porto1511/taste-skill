"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, QrCode, WarningCircle } from "@phosphor-icons/react";
import { Scanner } from "./scanner";
import { scanMoveAction, type ScanResult } from "@/server/actions/nets";

type Job = { id: string; job_number: string; name: string };

/** Pick where the nets are going, then scan tag after tag. Each one moves as it's read. */
export function ScanToJob({ jobs, defaultJobId }: { jobs: Job[]; defaultJobId?: string }) {
  const router = useRouter();
  const [to, setTo] = useState(defaultJobId ?? (jobs.length === 1 ? jobs[0].id : ""));
  const [scanning, setScanning] = useState(false);
  const [typed, setTyped] = useState("");
  const [results, setResults] = useState<ScanResult[]>([]);
  const [, start] = useTransition();
  const target = to === "yard" ? null : to;
  const where = to === "yard" ? "the yard" : jobs.find((j) => j.id === to)?.job_number ?? "";
  const send = (code: string) => start(async () => {
    const r = await scanMoveAction(code, target);
    setResults((x) => [r, ...x].slice(0, 100));
    router.refresh();
  });
  const moved = results.filter((r) => r.ok).length;
  return (
    <div className="grid gap-3">
      <label className="grid gap-1.5">
        <span className="text-[14px] font-semibold">Where are the nets going?</span>
        <select value={to} onChange={(e) => setTo(e.target.value)}
          className="h-12 rounded-xl border border-line-strong bg-card px-3 text-[16px] focus:border-brand focus:outline-none">
          <option value="">Pick a job…</option>
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.job_number} · {j.name}</option>)}
          <option value="yard">Back to the yard</option>
        </select>
      </label>
      <button type="button" disabled={!to} onClick={() => setScanning(true)}
        className="flex min-h-14 items-center justify-center gap-3 rounded-xl bg-navy px-4 text-[17px] font-bold text-white disabled:opacity-40">
        <QrCode className="size-7" weight="bold" /> Start scanning{where ? ` to ${where}` : ""}
      </button>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (to && typed.trim()) { send(typed); setTyped(""); } }}>
        <label className="sr-only" htmlFor="scan-typed">Tag number</label>
        <input id="scan-typed" value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="Or type tag numbers one by one"
          className="h-12 min-w-0 flex-1 rounded-xl border border-line-strong bg-card px-4 text-[16px] focus:border-brand focus:outline-none" />
        <button disabled={!to || !typed.trim()} className="h-12 rounded-xl bg-brand px-4 text-[15px] font-bold text-white disabled:opacity-40">Add</button>
      </form>
      {results.length > 0 && (
        <div className="rounded-xl bg-card ring-1 ring-line" aria-live="polite">
          <p className="border-b border-line px-4 py-2.5 text-[14px] font-semibold">{moved} net{moved === 1 ? "" : "s"} moved</p>
          <ul className="max-h-72 divide-y divide-line overflow-y-auto">
            {results.map((r) => (
              <li key={r.nonce} className="flex items-center gap-2.5 px-4 py-2.5 text-[14px]">
                {r.ok ? <CheckCircle className="size-5 shrink-0 text-ok" weight="fill" /> : <WarningCircle className="size-5 shrink-0 text-danger" weight="fill" />}
                <span className="min-w-0 flex-1">{r.ok ? r.text : <><b>{r.code}</b>: {r.text}</>}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {scanning && <Scanner hint={`Scanning to ${where}`} onClose={() => setScanning(false)} onCode={send} />}
    </div>
  );
}

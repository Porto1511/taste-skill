"use client";

import { useActionState, useState } from "react";
import { inspectNetAction, moveNetAction } from "@/server/actions/nets";
import { FormMessage, SubmitButton } from "@/components/ui/form-client";
import type { ActionState } from "@/lib/action-state";

type Job = { id: string; job_number: string; name: string };

/** Put on a job / back to the yard, and log an inspection. */
export function NetActions({ netId, status, jobId, jobs }: { netId: string; status: string; jobId: string | null; jobs: Job[] }) {
  const [moveState, move] = useActionState<ActionState, FormData>(moveNetAction, {});
  const [inspState, inspect] = useActionState<ActionState, FormData>(inspectNetAction, {});
  const [result, setResult] = useState<"pass" | "fail" | "">("");
  const usable = status === "yard" || status === "on_job";
  const others = jobs.filter((j) => j.id !== jobId);
  return (
    <div className="grid gap-4">
      {usable && (
        <div className="grid gap-2.5 rounded-xl bg-card p-4 ring-1 ring-line">
          <h2 className="text-[16px] font-bold">{status === "on_job" ? "Move it" : "Put it on a job"}</h2>
          <FormMessage state={moveState} />
          {others.length > 0 && (
            <form action={move} className="flex gap-2">
              <input type="hidden" name="netId" value={netId} />
              <label className="sr-only" htmlFor="move-job">Job</label>
              <select id="move-job" name="jobId" required defaultValue={others.length === 1 ? others[0].id : ""}
                className="h-12 min-w-0 flex-1 rounded-xl border border-line-strong bg-card px-3 text-[16px] focus:border-brand focus:outline-none">
                <option value="">Pick a job…</option>
                {others.map((j) => <option key={j.id} value={j.id}>{j.job_number} · {j.name}</option>)}
              </select>
              <SubmitButton size="md" pendingText="…">Put on job</SubmitButton>
            </form>
          )}
          {status === "on_job" && (
            <form action={move}>
              <input type="hidden" name="netId" value={netId} />
              <input type="hidden" name="jobId" value="" />
              <SubmitButton variant="secondary" className="w-full" pendingText="Moving…">Back to the yard</SubmitButton>
            </form>
          )}
        </div>
      )}
      {status !== "retired" && (
        <form action={inspect} className="grid gap-2.5 rounded-xl bg-card p-4 ring-1 ring-line">
          <h2 className="text-[16px] font-bold">Log an inspection</h2>
          <FormMessage state={inspState} />
          <input type="hidden" name="netId" value={netId} />
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Result">
            {(["pass", "fail"] as const).map((r) => (
              <label key={r} className={`flex h-14 cursor-pointer items-center justify-center rounded-xl text-[17px] font-bold ring-1 ${result === r ? (r === "pass" ? "bg-ok text-white ring-ok" : "bg-danger text-white ring-danger") : "bg-card ring-line-strong"}`}>
                <input type="radio" name="result" value={r} className="sr-only" checked={result === r} onChange={() => setResult(r)} required />
                {r === "pass" ? "Pass" : "Fail"}
              </label>
            ))}
          </div>
          <label className="grid gap-1.5">
            <span className="text-[14px] font-semibold">{result === "fail" ? "What's wrong with it?" : "Notes (optional)"}</span>
            <textarea name="note" rows={2} maxLength={1000} required={result === "fail"}
              className="rounded-xl border border-line-strong bg-card px-3 py-2 text-[16px] focus:border-brand focus:outline-none" />
          </label>
          {result === "fail" && <p className="text-[13px] text-muted">A failed net is taken out of use and the office gets an alert.</p>}
          <SubmitButton pendingText="Saving…" disabled={!result}>Save inspection</SubmitButton>
        </form>
      )}
    </div>
  );
}

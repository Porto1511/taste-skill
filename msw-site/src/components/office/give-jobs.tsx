"use client";

import { useActionState, useState } from "react";
import { giveJobsToPersonAction } from "@/server/actions/access";
import { idle } from "@/lib/action-state";
import { Checkbox } from "@/components/ui/form";
import { SubmitButton, FormMessage } from "@/components/ui/form-client";
import { labels } from "@/lib/format";

/** Tick jobs to give this person (whole job, all areas). */
export function GiveJobs({ userId, jobs }: { userId: string; jobs: { id: string; job_number: string; name: string; status: string }[] }) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [state, action] = useActionState(async (prev: typeof idle, form: FormData) => {
    const r = await giveJobsToPersonAction(prev, form);
    if (r.ok) setTicked(new Set());
    return r;
  }, idle);
  if (jobs.length === 0) return <p className="text-sm text-muted">They already have every job.</p>;
  const all = ticked.size === jobs.length;
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="userId" value={userId} />
      <Checkbox label="Tick all" checked={all} onChange={() => setTicked(all ? new Set() : new Set(jobs.map((j) => j.id)))} />
      <div className="grid gap-0.5 border-t border-line pt-2">
        {jobs.map((j) => (
          <Checkbox key={j.id} name="jobIds" value={j.id} checked={ticked.has(j.id)}
            onChange={() => setTicked((s) => { const n = new Set(s); if (n.has(j.id)) n.delete(j.id); else n.add(j.id); return n; })}
            label={<><span className="font-mono text-[13px] text-muted">{j.job_number}</span> {j.name}</>}
            description={labels.jobStatus[j.status] ?? j.status} />
        ))}
      </div>
      <FormMessage state={state} />
      <SubmitButton size="md" className="justify-self-start" disabled={ticked.size === 0} pendingText="Saving…">
        Give {ticked.size || ""} {ticked.size === 1 ? "job" : "jobs"} — whole job, all areas
      </SubmitButton>
    </form>
  );
}

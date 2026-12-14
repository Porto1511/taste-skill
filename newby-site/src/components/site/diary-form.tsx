"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { saveDiaryAction } from "@/server/actions/diary";
import { idle } from "@/lib/action-state";
import { Field, Input, Textarea } from "@/components/ui/form";
import { FormMessage, SubmitButton } from "@/components/ui/form-client";

export function DiaryForm({ jobId, date, today, entry }: {
  jobId: string; date: string; today: string;
  entry: { work_done: string; on_site: string | null; held_up: string | null; updated_by_name: string | null } | null;
}) {
  const router = useRouter();
  const [state, action] = useActionState(saveDiaryAction, idle);
  return (
    <form action={action} key={date} className="grid gap-4">
      <input type="hidden" name="jobId" value={jobId} />
      <Field label="Day" htmlFor="date">
        <Input id="date" name="date" type="date" defaultValue={date} max={today}
          onChange={(e) => e.target.value && router.replace(`/jobs/${jobId}/diary?date=${e.target.value}`)} />
      </Field>
      <Field label="What was done today" htmlFor="workDone">
        <Textarea id="workDone" name="workDone" rows={6} defaultValue={entry?.work_done ?? ""} maxLength={6000} required
          placeholder="e.g. Nets rigged Level 2 grids A–D. Started deck Level 3, 40 sheets down." />
      </Field>
      <Field label="Who was on site" htmlFor="onSite" optional>
        <Input id="onSite" name="onSite" defaultValue={entry?.on_site ?? ""} maxLength={1000} placeholder="e.g. John, Mark, Paul" />
      </Field>
      <Field label="Anything that held you up" htmlFor="heldUp" optional>
        <Textarea id="heldUp" name="heldUp" rows={3} className="min-h-0" defaultValue={entry?.held_up ?? ""} maxLength={3000}
          placeholder="e.g. Crane down 9–11, waiting on steel sign-off for Level 4" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton pendingText="Saving…">{entry ? "Save changes" : "Save diary"}</SubmitButton>
      {entry?.updated_by_name && <p className="text-[13px] text-muted">Last saved by {entry.updated_by_name}. You can come back and change it.</p>}
    </form>
  );
}

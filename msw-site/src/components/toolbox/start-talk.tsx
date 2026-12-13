"use client";

import { useActionState, useState } from "react";
import { startToolboxTalkAction } from "@/server/actions/toolbox";
import { idle } from "@/lib/action-state";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormMessage, SubmitButton } from "@/components/ui/form-client";
import { TalkBody } from "./talk-body";
import { cn } from "@/lib/cn";

type Talk = { id: string; number: number | null; title: string; category: string; body: string };

/**
 * Start a toolbox talk on a job: pick one from the list, or write your own.
 * In person (pass the phone round) or, for the office and managers, send it out.
 */
export function StartTalk({ jobId, talks, canSend, companies, back = "site", defaultMode = "in_person" }: {
  jobId: string; talks: Talk[]; canSend: boolean; companies?: { id: string; name: string }[];
  back?: "site" | "office"; defaultMode?: "in_person" | "sent";
}) {
  const [state, action] = useActionState(startToolboxTalkAction, idle);
  const [source, setSource] = useState<"list" | "own">("list");
  const [talkId, setTalkId] = useState<string>("");
  const [mode, setMode] = useState<"in_person" | "sent">(canSend ? defaultMode : "in_person");
  const [open, setOpen] = useState<string | null>(null);
  const cats = [...new Set(talks.map((t) => t.category))];
  const chosen = talks.find((t) => t.id === talkId);
  const tab = (on: boolean) => cn("h-12 rounded-xl border text-[15px] font-semibold", on ? "border-ink bg-ink text-white" : "border-line-strong bg-card");
  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="mode" value={mode} />
      {source === "list" && <input type="hidden" name="talkId" value={talkId} />}

      <div className="grid grid-cols-2 gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={source === "list"} className={tab(source === "list")} onClick={() => setSource("list")}>Pick from the list</button>
        <button type="button" role="tab" aria-selected={source === "own"} className={tab(source === "own")} onClick={() => setSource("own")}>Write your own</button>
      </div>

      {source === "list" ? (
        <div className="grid gap-4">
          {cats.map((c) => (
            <section key={c}>
              <h2 className="mb-2 text-[12px] font-bold uppercase tracking-[0.08em] text-muted">{c}</h2>
              <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
                {talks.filter((t) => t.category === c).map((t) => (
                  <div key={t.id}>
                    <label className={cn("flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2", talkId === t.id && "bg-brand/5")}>
                      <input type="radio" name="pick" value={t.id} checked={talkId === t.id} onChange={() => { setTalkId(t.id); setOpen(t.id); }} className="size-5 accent-[#d31112]" />
                      <span className="min-w-0 flex-1 text-[15px] font-semibold">{t.number ? `${t.number}. ` : ""}{t.title}</span>
                      <button type="button" onClick={(e) => { e.preventDefault(); setOpen(open === t.id ? null : t.id); }} className="shrink-0 text-[13px] font-semibold text-muted underline">{open === t.id ? "Hide" : "Read"}</button>
                    </label>
                    {open === t.id && <div className="border-t border-line bg-paper px-4 py-3"><TalkBody body={t.body} /></div>}
                  </div>
                ))}
              </div>
            </section>
          ))}
          {chosen && <p className="text-[14px]"><span className="text-muted">Chosen:</span> <b>{chosen.title}</b></p>}
        </div>
      ) : (
        <div className="grid gap-4">
          <Field label="Title" htmlFor="tb-title" error={state.fieldErrors?.title}>
            <Input id="tb-title" name="title" maxLength={150} placeholder="e.g. Crane lifts over the car park this week" />
          </Field>
          <Field label="The talk" htmlFor="tb-body" error={state.fieldErrors?.body}
            hint={'Write the points to read out. Start a line with "- " for a bullet point, or "## " for a heading.'}>
            <Textarea id="tb-body" name="body" rows={10} maxLength={20000}
              placeholder={"## Why it matters\nThe crane is lifting over the car park Tuesday to Thursday.\n\n## Key points\n- Keep out of the car park while it's lifting\n- Use the side gate\n\n## Ask the gang\n- Which gate are we using this week?"} />
          </Field>
        </div>
      )}

      <Field label="Site note" htmlFor="tb-note" optional hint="Anything specific to this site today, added to the talk (e.g. which bays the nets aren't signed off on).">
        <Textarea id="tb-note" name="siteNote" rows={3} maxLength={2000} className="min-h-0" />
      </Field>

      {canSend && (
        <div className="grid gap-2">
          <p className="text-sm font-semibold">How are they signing?</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className={tab(mode === "in_person")} onClick={() => setMode("in_person")}>In person: pass the phone round</button>
            <button type="button" className={tab(mode === "sent")} onClick={() => setMode("sent")}>Send to their phones</button>
          </div>
        </div>
      )}
      {canSend && mode === "sent" && companies && (
        <Field label="Who is it for" htmlFor="tb-company">
          <Select id="tb-company" name="companyId" defaultValue="">
            <option value="">Everyone on the job</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}
          </Select>
        </Field>
      )}

      <FormMessage state={state} />
      <SubmitButton size="xl" pendingText="Starting…" disabled={source === "list" && !talkId}>
        {mode === "sent" ? "Send it out" : "Start the talk"}
      </SubmitButton>
    </form>
  );
}

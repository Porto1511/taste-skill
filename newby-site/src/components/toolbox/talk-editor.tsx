"use client";

import { useActionState } from "react";
import { saveToolboxTalkAction } from "@/server/actions/toolbox";
import { idle } from "@/lib/action-state";
import { Field, Input, Textarea } from "@/components/ui/form";
import { FormMessage, SubmitButton } from "@/components/ui/form-client";

/** Add or change a talk in the library. */
export function TalkEditor({ talk, categories }: { talk?: { id: string; title: string; category: string; body: string }; categories: string[] }) {
  const [state, action] = useActionState(saveToolboxTalkAction, idle);
  return (
    <form action={action} className="grid gap-4">
      {talk && <input type="hidden" name="id" value={talk.id} />}
      <Field label="Title" htmlFor="t-title" error={state.fieldErrors?.title}><Input id="t-title" name="title" defaultValue={talk?.title} maxLength={150} /></Field>
      <Field label="Category" htmlFor="t-cat" error={state.fieldErrors?.category} hint="Pick one or type a new one.">
        <Input id="t-cat" name="category" list="t-cats" defaultValue={talk?.category ?? "General site"} maxLength={60} />
        <datalist id="t-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <Field label="The talk" htmlFor="t-body" error={state.fieldErrors?.body} hint={'Start a line with "## " for a heading and "- " for a bullet point.'}>
        <Textarea id="t-body" name="body" rows={18} defaultValue={talk?.body} maxLength={20000} className="font-mono text-[14px]" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start">{talk ? "Save changes" : "Add to the list"}</SubmitButton>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { addNetAction } from "@/server/actions/nets";
import { FormMessage, SubmitButton } from "@/components/ui/form-client";
import type { ActionState } from "@/lib/action-state";

const box = "h-10 rounded-lg border border-line-strong bg-card px-3 text-[14px] text-ink focus:border-brand focus:outline-none";

/** A new net, or one that isn't on ON!Track: no spreadsheet needed. */
export function AddNetForm({ tag }: { tag?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(addNetAction, {});
  return (
    <form action={action} className="grid gap-2">
      <FormMessage state={state} />
      <label className="grid gap-1 text-[12px] text-muted">Tag number (what gets scanned)
        <input name="tag" defaultValue={tag} maxLength={60} inputMode="numeric" className={box} placeholder="Leave blank if it has no tag yet" /></label>
      <label className="grid gap-1 text-[12px] text-muted">Serial number (on the label and the cert)
        <input name="serial" maxLength={60} className={box} placeholder="e.g. 519438" /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-[12px] text-muted">Size<input name="size" maxLength={30} className={box} placeholder="6x15" /></label>
        <label className="grid gap-1 text-[12px] text-muted">Make<input name="make" maxLength={80} className={box} placeholder="Optional" /></label>
      </div>
      <SubmitButton size="sm" pendingText="Adding…">Add the net</SubmitButton>
      <p className="text-[12px] text-muted">No tag yet? It goes on with its serial number, and its cert matches by serial too.</p>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import { Plus, X } from "@phosphor-icons/react";
import { issuePpeAction } from "@/server/actions/ppe";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormMessage, SubmitButton } from "@/components/ui/form-client";
import { PPE_ITEMS } from "@/lib/ppe";
import type { ActionState } from "@/lib/action-state";

type Person = { id: string; full_name: string; company_name: string };
type Row = { key: number; item: string; size: string; quantity: string };

/** Pick a person, add the items, send. They sign on their phone when they get them. */
export function IssuePpeForm({ people, defaultUserId }: { people: Person[]; defaultUserId?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(issuePpeAction, {});
  const [rows, setRows] = useState<Row[]>([{ key: 0, item: "", size: "", quantity: "1" }]);
  const set = (key: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const add = (item = "") => setRows((r) => {
    const blank = r.find((x) => !x.item);
    if (item && blank) return r.map((x) => (x.key === blank.key ? { ...x, item } : x));
    return [...r, { key: Math.max(...r.map((x) => x.key)) + 1, item, size: "", quantity: "1" }];
  });
  const companies = [...new Set(people.map((p) => p.company_name))];
  return (
    <form action={action} className="grid gap-4">
      <Field label="Who's it for?" htmlFor="userId" error={state.fieldErrors?.userId}>
        <Select id="userId" name="userId" defaultValue={defaultUserId ?? ""} required>
          <option value="">Pick a person</option>
          {companies.map((c) => (
            <optgroup key={c} label={c}>
              {people.filter((p) => p.company_name === c).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </optgroup>
          ))}
        </Select>
      </Field>

      <div>
        <p className="mb-2 text-[14px] font-semibold">Items</p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {PPE_ITEMS.map((i) => (
            <button key={i} type="button" onClick={() => add(i)} className="rounded-full bg-ink/[0.05] px-3 py-1.5 text-[13px] font-medium ring-1 ring-line hover:bg-ink/[0.09]">+ {i}</button>
          ))}
        </div>
        <div className="grid gap-2">
          {rows.map((r, n) => (
            <div key={r.key} className="grid grid-cols-[4.5rem_1fr_6rem_auto] items-end gap-2">
              <Field label={n === 0 ? "How many" : ""} htmlFor={`q${r.key}`}><Input id={`q${r.key}`} name="quantity" type="number" min={1} max={999} inputMode="numeric" value={r.quantity} onChange={(e) => set(r.key, { quantity: e.target.value })} /></Field>
              <Field label={n === 0 ? "Item" : ""} htmlFor={`i${r.key}`}><Input id={`i${r.key}`} name="item" list="ppe-items" placeholder="e.g. Gloves" value={r.item} onChange={(e) => set(r.key, { item: e.target.value })} /></Field>
              <Field label={n === 0 ? "Size" : ""} htmlFor={`s${r.key}`} optional={n === 0}><Input id={`s${r.key}`} name="size" placeholder="e.g. L, 9" value={r.size} onChange={(e) => set(r.key, { size: e.target.value })} /></Field>
              <button type="button" aria-label="Remove this item" onClick={() => setRows((x) => (x.length > 1 ? x.filter((y) => y.key !== r.key) : [{ ...x[0], item: "", size: "", quantity: "1" }]))}
                className="mb-1 grid size-11 place-items-center rounded-full text-muted hover:bg-paper"><X className="size-5" /></button>
            </div>
          ))}
        </div>
        <datalist id="ppe-items">{PPE_ITEMS.map((i) => <option key={i} value={i} />)}</datalist>
        <button type="button" onClick={() => add()} className="mt-2 inline-flex items-center gap-1.5 text-[14px] font-semibold text-brand"><Plus className="size-4" /> Add another item</button>
      </div>

      <Field label="Note" htmlFor="note" optional hint="e.g. Left in the van, or Collect from the yard."><Textarea id="note" name="note" rows={2} maxLength={1000} /></Field>
      <FormMessage state={state} />
      <SubmitButton pendingText="Sending…">Issue and ask them to sign</SubmitButton>
    </form>
  );
}

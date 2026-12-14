"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { requireStaff } from "../auth/viewer";
import { withUser } from "../db";
import { attempt, str } from "./helpers";
import type { ActionState } from "@/lib/action-state";

const uuid = z.string().uuid();
const line = z.object({
  item: z.string().trim().min(2, "Name each item").max(80),
  size: z.string().trim().max(20).transform((v) => v || null),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(999),
});

/** Issue PPE to one person. They get an alert and sign once they have it. */
export async function issuePpeAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireStaff();
  const userId = uuid.safeParse(str(f, "userId"));
  if (!userId.success) return { error: "Pick who it's for.", fieldErrors: { userId: "Pick who it's for" }, nonce: Date.now() };
  const items = f.getAll("item").map(String), sizes = f.getAll("size").map(String), qtys = f.getAll("quantity").map(String);
  const lines: z.infer<typeof line>[] = [];
  for (let i = 0; i < items.length; i++) {
    if (!items[i].trim()) continue; // blank row
    const r = line.safeParse({ item: items[i], size: sizes[i] ?? "", quantity: qtys[i] || "1" });
    if (!r.success) return { error: r.error.issues[0].message, nonce: Date.now() };
    lines.push(r.data);
  }
  if (!lines.length) return { error: "Add at least one item.", nonce: Date.now() };
  const note = (str(f, "note") ?? "").trim().slice(0, 1000) || null;
  let id = "";
  const res = await attempt("ppe.issue", async () => {
    id = await withUser(viewer.id, async (tx) => {
      const newId = crypto.randomUUID();
      await tx.query("insert into ppe_issues (id, user_id, note) values ($1, $2, $3)", [newId, userId.data, note]);
      for (const [k, l] of lines.entries()) {
        await tx.query("insert into ppe_issue_items (issue_id, item, size, quantity, sort_order) values ($1, $2, $3, $4, $5)",
          [newId, l.item, l.size, l.quantity, k]);
      }
      return newId;
    });
    return { ok: true };
  });
  if (res.error) return res;
  redirect(`/office/ppe?issued=${id}`);
}

export async function cancelPpeAction(f: FormData) {
  const viewer = await requireStaff();
  const id = uuid.parse(str(f, "id"));
  await withUser(viewer.id, (tx) => tx.query("select public.cancel_ppe_issue($1)", [id]));
  refresh();
}

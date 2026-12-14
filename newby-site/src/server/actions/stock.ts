"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireStaff, requireViewer } from "../auth/viewer";
import { withUser } from "../db";
import { attempt, str } from "./helpers";
import type { ActionState } from "@/lib/action-state";

const uuid = z.string().uuid();

/** qty_<itemId> fields with a number above 0. */
function linesFrom(f: FormData) {
  const lines: { item: string; qty: number }[] = [];
  for (const [k, v] of f.entries()) {
    if (!k.startsWith("qty_") || typeof v !== "string") continue;
    const id = k.slice(4), qty = Number(v);
    if (uuid.safeParse(id).success && Number.isInteger(qty) && qty > 0 && qty <= 9999) lines.push({ item: id, qty });
  }
  return lines;
}

/** A lad takes stock out of the yard (or brings it back), booked to a job. */
export async function takeStockAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const lines = linesFrom(f);
  if (!lines.length) return { error: "Put in how many of each you're taking.", nonce: Date.now() };
  const job = str(f, "jobId") || null;
  if (job && !uuid.safeParse(job).success) return { error: "Pick a job.", nonce: Date.now() };
  const back = str(f, "mode") === "return";
  const res = await attempt("stock.take", async () => {
    await withUser(viewer.id, (tx) => tx.query("select public.take_stock($1::jsonb, $2, $3, $4)", [JSON.stringify(lines), job, (str(f, "note") ?? "").slice(0, 500), back]));
    const n = lines.reduce((a, l) => a + l.qty, 0);
    return { ok: true, message: back ? `Booked ${n} back into the yard. Cheers.` : `Logged: ${n} item${n === 1 ? "" : "s"} taken. It's off the yard count.`, nonce: Date.now() };
  });
  if (!res.error) refresh();
  return res;
}

/** A lad asks the office to order stock. */
export async function requestStockAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const lines = linesFrom(f);
  if (!lines.length) return { error: "Put in how many of each you need.", nonce: Date.now() };
  const res = await attempt("stock.request", async () => {
    await withUser(viewer.id, (tx) => tx.query("select public.request_stock($1::jsonb, $2)", [JSON.stringify(lines), (str(f, "note") ?? "").slice(0, 500)]));
    return { ok: true, message: "Sent to the office.", nonce: Date.now() };
  });
  if (!res.error) refresh();
  return res;
}

/** Office: stock-take counts (count_<id>) or a delivery booked in (qty_<id>). */
export async function officeStockAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireStaff();
  const kind = str(f, "kind") === "count" ? "count" : "delivery";
  const changes: { item: string; qty: number }[] = [];
  for (const [k, v] of f.entries()) {
    const prefix = kind === "count" ? "count_" : "qty_";
    if (!k.startsWith(prefix) || typeof v !== "string" || v.trim() === "") continue;
    const id = k.slice(prefix.length), qty = Number(v);
    if (!uuid.safeParse(id).success || !Number.isInteger(qty) || qty < 0 || qty > 999999) return { error: "Whole numbers only.", nonce: Date.now() };
    if (kind === "delivery" && qty === 0) continue;
    changes.push({ item: id, qty });
  }
  if (!changes.length) return { error: kind === "count" ? "Put in at least one count." : "Put in what came in.", nonce: Date.now() };
  const note = (str(f, "note") ?? "").slice(0, 500) || (kind === "count" ? "Stock-take" : null);
  const res = await attempt("stock.office", async () => {
    await withUser(viewer.id, async (tx) => {
      for (const c of changes) {
        if (kind === "count") {
          const cur = (await tx.query<{ on_hand: number }>("select on_hand from stock_items where id = $1", [c.item])).rows[0];
          if (cur && cur.on_hand === c.qty) continue; // unchanged
        }
        await tx.query("select public.office_stock($1, $2, $3, $4)", [c.item, kind, c.qty, note]);
      }
    });
    return { ok: true, message: kind === "count" ? "Stock-take saved." : "Delivery booked in.", nonce: Date.now() };
  });
  if (!res.error) refresh();
  return res;
}

const item = z.object({
  name: z.string().trim().min(2, "Name it").max(80),
  unit: z.string().trim().min(1).max(20).default("box"),
  lowAt: z.coerce.number().int().min(0).max(999999).default(0),
});

/** Office: add an item to the list, or change its name / unit / low level / on-off. */
export async function saveStockItemAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireStaff();
  const parsed = item.safeParse({ name: str(f, "name"), unit: str(f, "unit") || "box", lowAt: str(f, "lowAt") || "0" });
  if (!parsed.success) return { error: parsed.error.issues[0].message, nonce: Date.now() };
  const id = str(f, "id");
  const res = await attempt("stock.item", async () => {
    await withUser(viewer.id, async (tx) => {
      if (id && uuid.safeParse(id).success) {
        await tx.query("update stock_items set name = $2, unit = $3, low_at = $4, active = $5 where id = $1",
          [id, parsed.data.name, parsed.data.unit, parsed.data.lowAt, str(f, "active") !== "off"]);
      } else {
        const start = Number(str(f, "onHand") || "0");
        const { rows: [r] } = await tx.query<{ id: string }>(
          "insert into stock_items (name, unit, low_at, sort_order) values ($1, $2, $3, (select coalesce(max(sort_order), 0) + 1 from stock_items)) returning id",
          [parsed.data.name, parsed.data.unit, parsed.data.lowAt]);
        if (Number.isInteger(start) && start > 0) await tx.query("select public.office_stock($1, 'count', $2, 'Starting count')", [r.id, start]);
      }
    });
    return { ok: true, message: id ? "Saved." : `${parsed.data.name} added to the list.`, nonce: Date.now() };
  });
  if (!res.error) refresh();
  return res;
}

export async function handleOrderAction(f: FormData) {
  const viewer = await requireStaff();
  const id = uuid.parse(str(f, "id"));
  const status = z.enum(["ordered", "received", "cancelled"]).parse(str(f, "status"));
  await withUser(viewer.id, (tx) => tx.query("select public.handle_stock_order($1, $2)", [id, status]));
  refresh();
}

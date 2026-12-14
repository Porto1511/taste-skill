import "server-only";
import type { Viewer } from "../auth/viewer";
import { withUser } from "../db";

export type StockItem = { id: string; name: string; unit: string; on_hand: number; low_at: number; active: boolean; low: boolean; taken_30: number };
export type StockMove = { id: string; item_name: string; unit: string; kind: "take" | "delivery" | "count" | "return"; change: number; balance: number; job_label: string | null; note: string | null; by_name: string | null; at: string };
export type StockOrder = { id: string; by_name: string | null; note: string | null; status: "open" | "ordered" | "received" | "cancelled"; created_at: string; handled_at: string | null; lines: { item_name: string; quantity: number }[] };

export async function listStock(viewer: Viewer, includeOff = false) {
  return withUser(viewer.id, async (tx) => (await tx.query<StockItem>(
    `select id, name, unit, on_hand, low_at, active, (low_at > 0 and on_hand <= low_at) as low,
            coalesce((select -sum(m.change) from stock_moves m where m.item_id = stock_items.id and m.kind = 'take' and m.at > now() - interval '30 days'), 0)::int as taken_30
     from stock_items ${includeOff ? "" : "where active"} order by active desc, sort_order, name`)).rows);
}

export async function stockMoves(viewer: Viewer, o: { limit?: number; userId?: string } = {}) {
  return withUser(viewer.id, async (tx) => (await tx.query<StockMove>(
    `select m.id, s.name as item_name, s.unit, m.kind, m.change, m.balance, m.job_label, m.note, m.by_name, m.at
     from stock_moves m join stock_items s on s.id = m.item_id
     ${o.userId ? "where m.by_user = $2" : ""} order by m.at desc limit $1`, o.userId ? [o.limit ?? 100, o.userId] : [o.limit ?? 100])).rows);
}

export async function stockOrders(viewer: Viewer, o: { openOnly?: boolean; mine?: boolean; limit?: number } = {}) {
  return withUser(viewer.id, async (tx) => (await tx.query<StockOrder>(
    `select o.id, o.by_name, o.note, o.status, o.created_at, o.handled_at,
            coalesce((select json_agg(json_build_object('item_name', l.item_name, 'quantity', l.quantity) order by l.sort_order)
                      from stock_order_lines l where l.order_id = o.id), '[]'::json) as lines
     from stock_orders o
     where ($1::boolean is not true or o.status in ('open', 'ordered')) and ($2::boolean is not true or o.requested_by = auth.uid())
     order by (o.status in ('open', 'ordered')) desc, o.created_at desc limit $3`, [o.openOnly ?? false, o.mine ?? false, o.limit ?? 50])).rows);
}

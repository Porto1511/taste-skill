import "server-only";
import type { Viewer } from "../auth/viewer";
import { withUser } from "../db";
import type { PpeLine } from "@/lib/ppe";

export type PpeIssue = {
  id: string; user_id: string; full_name: string; company_name: string; note: string | null;
  status: "awaiting" | "signed" | "cancelled"; issued_by_name: string | null; issued_at: string; signed_at: string | null;
  items: PpeLine[];
};

const select = `
  select x.id, x.user_id, p.full_name, c.name as company_name, x.note, x.status, x.issued_by_name, x.issued_at, x.signed_at,
         coalesce((select json_agg(json_build_object('item', i.item, 'size', i.size, 'quantity', i.quantity) order by i.sort_order)
                   from ppe_issue_items i where i.issue_id = x.id), '[]'::json) as items
  from ppe_issues x join profiles p on p.id = x.user_id join companies c on c.id = p.company_id`;

/** PPE issues the viewer can see; RLS limits them. Optionally one person's, or only those not yet signed. */
export async function listPpe(viewer: Viewer, o: { userId?: string; awaitingOnly?: boolean; limit?: number } = {}) {
  return withUser(viewer.id, async (tx) => {
    const where: string[] = [];
    const args: unknown[] = [];
    if (o.userId) { args.push(o.userId); where.push(`x.user_id = $${args.length}`); }
    if (o.awaitingOnly) where.push("x.status = 'awaiting'");
    args.push(o.limit ?? 200);
    return (await tx.query<PpeIssue>(
      `${select} ${where.length ? `where ${where.join(" and ")}` : ""}
       order by (x.status = 'awaiting') desc, x.issued_at desc limit $${args.length}`, args)).rows;
  });
}

export async function getPpeIssue(viewer: Viewer, id: string) {
  return withUser(viewer.id, async (tx) => (await tx.query<PpeIssue>(`${select} where x.id = $1`, [id])).rows[0] ?? null);
}

/** Active people the office can issue PPE to. */
export async function ppePeople(viewer: Viewer) {
  return withUser(viewer.id, async (tx) => (await tx.query<{ id: string; full_name: string; company_name: string }>(
    `select p.id, p.full_name, c.name as company_name from profiles p join companies c on c.id = p.company_id
     where p.active order by c.is_msw desc, c.name, p.full_name`)).rows);
}

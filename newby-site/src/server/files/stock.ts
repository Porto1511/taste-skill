import "server-only";
import type { Viewer } from "../auth/viewer";
import { withUser } from "../db";
import { UserError } from "../errors";
import { headerIndex, readTable } from "../xlsx";

/**
 * Stock-take from a spreadsheet: item name and count.  Counts replace what's
 * on the system; names not on the list yet are added.
 */
export async function importStockTake(viewer: Viewer, file: { name: string; bytes: Buffer }) {
  if (!viewer.runsYard) throw new UserError("Office or yard only.", 403);
  let rows: string[][];
  try { rows = readTable(file.name, file.bytes); } catch (e) { throw new UserError((e as Error).message, 422); }
  let nameCol = 0, qtyCol = 1, start = 0;
  const h = rows.findIndex((r) => headerIndex(r, "Item", "Name", "Description", "Product", "Stock") >= 0);
  if (h >= 0) {
    nameCol = headerIndex(rows[h], "Item", "Name", "Description", "Product", "Stock");
    qtyCol = headerIndex(rows[h], "Count", "Qty", "Quantity", "On hand", "In stock", "Stock count", "Total");
    if (qtyCol < 0) throw new UserError("Found the item column but not the count. Call it Count or Qty.", 422);
    start = h + 1;
  }
  const lines = rows.slice(start).map((r) => ({ name: (r[nameCol] ?? "").trim(), qty: Number(String(r[qtyCol] ?? "").replace(/,/g, "").trim()) }))
    .filter((l) => l.name.length >= 2 && l.name.length <= 80 && Number.isFinite(l.qty) && String(l.qty) !== "");
  if (!lines.length) throw new UserError("No items with a count found. Put the item in column A and the count in column B.", 422);
  return withUser(viewer.id, async (tx) => {
    let updated = 0, added = 0;
    for (const l of lines) {
      const qty = Math.max(0, Math.round(l.qty));
      let item = (await tx.query<{ id: string; on_hand: number }>("select id, on_hand from stock_items where lower(trim(name)) = lower(trim($1))", [l.name])).rows[0];
      if (!item) {
        item = (await tx.query<{ id: string; on_hand: number }>(
          "insert into stock_items (name, sort_order) values ($1, (select coalesce(max(sort_order), 0) + 1 from stock_items)) returning id, on_hand", [l.name])).rows[0];
        added++;
      } else updated++;
      await tx.query("update stock_items set active = true where id = $1", [item.id]);
      if (item.on_hand !== qty) await tx.query("select public.office_stock($1, 'count', $2, $3)", [item.id, qty, `Stock-take (${file.name})`.slice(0, 500)]);
    }
    return { updated, added, total: lines.length };
  });
}

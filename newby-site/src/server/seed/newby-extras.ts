import "server-only";
import { randomUUID } from "node:crypto";
import type { Driver } from "../db/types";
import { runAsSystem } from "../db/session";
import type { FileStore } from "../storage/types";
import { storagePaths } from "../storage/types";
import { makeSamplePhoto } from "./photos";
import { userId } from "./demo-data";

const DAY = 86_400_000;
const dayFromToday = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

/**
 * Newby sample data (fictional): cards and tickets for the training matrix,
 * and PPE issued (one signed, one waiting).  Only added once.
 */
export async function seedNewbyExtras(driver: Driver, store: FileStore, signaturePng: () => Promise<Buffer>) {
  const done = await driver.query<{ n: number }>("select (select count(*)::int from public.operative_cards) + (select count(*)::int from public.ppe_issues) as n");
  if (done.rows[0].n > 0) return;

  // [person, card, expires in N days (null = no expiry)]
  const cards: [string, string, number | null][] = [
    ["gareth", "CSCS card", 610], ["gareth", "FASET netting ticket", 40], ["gareth", "IPAF (MEWP)", 900], ["gareth", "First aid", -12],
    ["luke", "CSCS card", 365], ["luke", "FASET netting ticket", 700], ["luke", "Harness inspection", 150],
    ["chris", "CSCS card", 220], ["chris", "Stud welding", null], ["chris", "IPAF (MEWP)", 25],
    ["john", "CSCS card", 480], ["john", "FASET netting ticket", -30], ["mark", "CSCS card", 800], ["liam", "CSCS card", 300], ["liam", "SSSTS", 55],
  ];
  let n = 0;
  for (const [who, type, days] of cards) {
    const id = randomUUID();
    const img = await makeSamplePhoto("deck", `${type} (sample)`, 30 + n++);
    const company = (await driver.query<{ c: string }>("select company_id as c from public.profiles where id = $1", [userId(who)])).rows[0].c;
    const path = storagePaths.card(company, id, "jpg");
    await store.put(path, img, "image/jpeg");
    await runAsSystem(driver, (tx) => tx.query(
      `insert into public.operative_cards (id, user_id, company_id, card_type, card_number, expires_on, file_name, file_size, mime_type, storage_path, uploaded_by, uploaded_by_name)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'image/jpeg',$9,$10,'Billy Newby')`,
      [id, userId(who), company, type, `S${100000 + n * 7919}`, days === null ? null : dayFromToday(days), `${type}.jpg`, img.length, path, userId("claire")]));
  }

  // PPE: Gareth has signed for his; Luke's is waiting for him to sign.
  const ppe: { who: string; ago: number; signed: boolean; note: string | null; items: [string, string | null, number][] }[] = [
    { who: "gareth", ago: 9, signed: true, note: null, items: [["Gloves", "L", 2], ["Hi-vis vest", "XL", 1], ["Safety glasses", null, 1]] },
    { who: "chris", ago: 4, signed: true, note: null, items: [["Welding gauntlets", null, 1], ["Ear defenders", null, 1]] },
    { who: "luke", ago: 0.2, signed: false, note: "Left in the van", items: [["Gloves", "L", 2], ["Harness", null, 1]] },
  ];
  for (const p of ppe) {
    const id = randomUUID();
    const issued = new Date(Date.now() - p.ago * DAY).toISOString();
    let path: string | null = null;
    if (p.signed) { path = storagePaths.ppeSignature(id, randomUUID()); await store.put(path, await signaturePng(), "image/png"); }
    await runAsSystem(driver, async (tx) => {
      await tx.query(
        `insert into public.ppe_issues (id, user_id, note, status, issued_by, issued_at, signed_at, signature_path)
         values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, userId(p.who), p.note, p.signed ? "signed" : "awaiting", userId("claire"), issued,
          p.signed ? new Date(Date.parse(issued) + 0.3 * DAY).toISOString() : null, path]);
      for (const [k, [item, size, qty]] of p.items.entries()) {
        await tx.query("insert into public.ppe_issue_items (issue_id, item, size, quantity, sort_order) values ($1,$2,$3,$4,$5)", [id, item, size, qty, k]);
      }
    });
  }
}

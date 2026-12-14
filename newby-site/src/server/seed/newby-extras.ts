import { randomUUID } from "node:crypto";
import type { Driver } from "../db/types";
import { runAsSystem } from "../db/session";
import type { FileStore } from "../storage/types";
import { storagePaths } from "../storage/types";
import { makeSamplePhoto } from "./photos";
import { userId, jobId as jobIdOf } from "./demo-data";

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

/**
 * Showcase tidy (NEWBY_SHOWCASE=1 only): Newby works for main contractors and
 * has no subcontractors, so fold the sample people into Newby, drop the other
 * firms and their paperwork, and put MSW down as the client on the main jobs.
 * Safe to run again. Tests and the normal demo don't run it.
 */
export async function newbyShowcase(driver: Driver) {
  await driver.transaction(async (tx) => {
    const { rows } = await tx.query<{ id: string }>("select id from public.companies where is_msw");
    const newby = rows[0]?.id;
    if (!newby) return;
    const others = (await tx.query<{ n: number }>("select count(*)::int as n from public.companies where id <> $1", [newby])).rows[0].n;
    if (others > 0) {
      // Sample data only: skip the "never change who wrote it" triggers for this tidy.
      await tx.query("set local session_replication_role = replica");
      await tx.query("delete from public.subcontractor_invoices");
      await tx.query("delete from public.deliveries");
      await tx.query("delete from public.company_certificates where company_id <> $1", [newby]);
      await tx.query("delete from public.job_companies where company_id <> $1", [newby]);
      await tx.query("delete from public.site_diaries where company_id <> $1", [newby]);
      await tx.query("update public.profiles set role = 'operative' where role = 'manager'");
      // Every other column that points at a company now points at Newby.
      const fks = await tx.query<{ tbl: string; col: string }>(`
        select format('%I.%I', n.nspname, c.relname) as tbl, a.attname as col
        from pg_constraint k
        join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
        join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
        where k.contype = 'f' and k.confrelid = 'public.companies'::regclass`);
      for (const { tbl, col } of fks.rows) {
        await tx.query(`update ${tbl} set ${JSON.stringify(col)} = $1 where ${JSON.stringify(col)} is not null and ${JSON.stringify(col)} <> $1`, [newby]);
      }
      // Copies of the firm's name kept on old records.
      const named = await tx.query<{ tbl: string; col: string }>(`
        select format('%I.%I', table_schema, table_name) as tbl, column_name as col from information_schema.columns
        where table_schema = 'public' and column_name like '%company_name' and data_type = 'text'
          and table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')`);
      for (const { tbl, col } of named.rows) {
        await tx.query(`update ${tbl} set ${JSON.stringify(col)} = (select name from public.companies where id = $1) where ${JSON.stringify(col)} is not null`, [newby]);
      }
      // Old alerts and history that name the other firms or deliveries.
      await tx.query("delete from public.notifications where title ilike '%deliver%' or body ilike '%deliver%' or href ilike '%deliver%'");
      await tx.query("delete from public.activity_log where entity_type ilike '%deliver%' or entity_type ilike '%invoice%' or summary ilike '%deliver%' or summary ilike '%invoice%'");
      const names = (await tx.query<{ name: string }>("select name from public.companies where id <> $1", [newby])).rows.map((r) => r.name);
      for (const name of names) {
        for (const [from, to] of [[` (${name})`, ""], [name, "Newby"]]) {
          await tx.query("update public.notifications set title = replace(title, $1, $2), body = replace(body, $1, $2)", [from, to]);
          await tx.query("update public.activity_log set summary = replace(summary, $1, $2)", [from, to]);
        }
      }
      await tx.query("delete from public.companies where id <> $1", [newby]);
      await tx.query("set local session_replication_role = origin");
    }
    await tx.query("update public.jobs set main_contractor = 'MSW UK Ltd' where main_contractor <> 'MSW UK Ltd' and id = any($1)",
      [[jobIdOf("bm"), jobIdOf("riverside")]]);
  });
}

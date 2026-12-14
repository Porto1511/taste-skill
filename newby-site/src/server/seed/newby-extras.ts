import { randomUUID } from "node:crypto";
import type { Driver } from "../db/types";
import { runAsSystem } from "../db/session";
import type { FileStore } from "../storage/types";
import { storagePaths } from "../storage/types";
import { makeSamplePhoto } from "./photos";
import { userId, jobId as jobIdOf } from "./demo-data";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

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

/** A made-up test certificate, clearly marked as a sample. */
async function sampleCert(serial: string, size: string, tested: string) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold), reg = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("SAFETY NET TEST - SAMPLE", { x: 50, y: 770, size: 20, font: bold });
  page.drawText("Made-up certificate for the demo. Not a real test.", { x: 50, y: 745, size: 11, font: reg, color: rgb(0.7, 0.1, 0.1) });
  const rows: [string, string][] = [["Customer", "Newby Decking Services Ltd"], ["Serial number", serial], ["Net size", size], ["Test date", tested], ["Test", "Tensile, mesh sample"], ["Result", "PASS"]];
  rows.forEach(([k, v], i) => { page.drawText(k, { x: 50, y: 690 - i * 26, size: 12, font: bold }); page.drawText(v, { x: 200, y: 690 - i * 26, size: 12, font: reg }); });
  return Buffer.from(await pdf.save());
}

/**
 * Sample nets (made-up tag numbers) and yard stock, with a bit of history:
 * nets on the two live jobs, one failed and out of use, some lads' takings,
 * one item running low and an order waiting.  Only added once.
 */
export async function seedNetsAndStock(driver: Driver, store: FileStore) {
  const done = await driver.query<{ n: number }>("select (select count(*)::int from public.nets) + (select count(*)::int from public.stock_items) as n");
  if (done.rows[0].n > 0) return;
  const sizes = ["3x15", "6x15", "6x8", "3x10", "5x10", "6x20", "4x20", "7x15", "10x15", "5x5"];
  const jobs = { bm: jobIdOf("bm"), riverside: jobIdOf("riverside") };
  const jobLabel = async (id: string) => (await driver.query<{ l: string }>("select job_number || ' ' || name as l from public.jobs where id = $1", [id])).rows[0].l;
  const labels = { bm: await jobLabel(jobs.bm), riverside: await jobLabel(jobs.riverside) };
  const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
  for (let i = 0; i < 28; i++) {
    const id = randomUUID();
    const scan = String(900100001 + i * 37);
    const serial = String(810200 + i * 13);
    const size = sizes[i % sizes.length];
    const maker = i % 5 === 4 ? "Visor" : "Leon de oro";
    const where = i < 8 ? "bm" : i < 12 ? "riverside" : null;
    const failed = i === 12;
    const withCert = i % 6 !== 5;
    let certPath: string | null = null;
    if (withCert) { certPath = storagePaths.netCert(id, randomUUID()); await store.put(certPath, await sampleCert(serial, size, `${(i % 27) + 1}/03/2026`), "application/pdf"); }
    await driver.query(
      `insert into public.nets (id, scan_code, serial, manufacturer, model, size, status, job_id, cert_path, cert_name, cert_uploaded_at, last_inspected_at, last_inspection, moved_at, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [id, scan, serial, maker, `${serial} ${size}`, size, failed ? "quarantine" : where ? "on_job" : "yard", where ? jobs[where] : null,
        certPath, withCert ? `${serial}.pdf` : null, withCert ? ago(60) : null,
        where || failed ? ago(failed ? 2 : 3 + (i % 4)) : null, failed ? "fail" : where ? "pass" : null, where ? ago(10 + i) : null, ago(90)]);
    const ev = (kind: string, at: string, o: { job?: "bm" | "riverside"; result?: string; note?: string; by?: [string, string] } = {}) => driver.query(
      "insert into public.net_events (net_id, kind, job_id, job_label, result, note, by_user, by_name, at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [id, kind, o.job ? jobs[o.job] : null, o.job ? labels[o.job] : null, o.result ?? null, o.note ?? null, o.by ? userId(o.by[0]) : null, o.by?.[1] ?? null, at]);
    await ev("added", ago(90), { note: "Loaded from ON!Track export", by: ["claire", "Billy Newby"] });
    if (withCert) await ev("cert", ago(60), { note: `Certificate ${serial}.pdf`, by: ["claire", "Billy Newby"] });
    if (where) {
      await ev("to_job", ago(10 + i), { job: where, by: where === "bm" ? ["gareth", "Gareth Evans"] : ["luke", "Luke Bennett"] });
      await ev("inspected", ago(3 + (i % 4)), { job: where, result: "pass", by: where === "bm" ? ["gareth", "Gareth Evans"] : ["luke", "Luke Bennett"] });
    }
    if (failed) {
      await ev("to_job", ago(30), { job: "bm", by: ["gareth", "Gareth Evans"] });
      await ev("to_yard", ago(5), { job: "bm", by: ["gareth", "Gareth Evans"] });
      await ev("inspected", ago(2), { result: "fail", note: "Cut through 3 meshes near the border rope", by: ["ian", "Ian Spencer"] });
    }
  }

  // Yard stock.  Units and levels are guesses for the demo.
  const items: [string, string, number, number][] = [
    ["Blades", "each", 14, 5], ["4.8x19 screws", "box", 22, 8], ["5.5x25 screws", "box", 9, 6], ["Gas & nails", "box", 3, 4],
    ["ENPs DX76", "box", 18, 6], ["Shot DX76", "box", 12, 5], ["ENPs DX9", "box", 7, 4], ["Shot DX9", "box", 10, 4],
    ["Shear studs 19x100", "box", 26, 10], ["Ferrules 19mm", "box", 24, 10],
  ];
  const ids: Record<string, string> = {};
  for (const [k, [name, unit, start, low]] of items.entries()) {
    const id = randomUUID(); ids[name] = id;
    await driver.query("insert into public.stock_items (id, name, unit, on_hand, low_at, sort_order) values ($1,$2,$3,$4,$5,$6)", [id, name, unit, start, low, k]);
    await driver.query("insert into public.stock_moves (item_id, kind, change, balance, note, by_user, by_name, at) values ($1,'count',$2,$2,'Stock-take',$3,'Billy Newby',$4)", [id, start, userId("claire"), ago(14)]);
  }
  const takes: [string, string, number, "bm" | "riverside", number][] = [
    ["gareth", "4.8x19 screws", 4, "bm", 9], ["gareth", "ENPs DX76", 3, "bm", 9], ["chris", "Shear studs 19x100", 6, "bm", 6],
    ["chris", "Ferrules 19mm", 6, "bm", 6], ["luke", "Gas & nails", 2, "riverside", 4], ["luke", "5.5x25 screws", 2, "riverside", 4],
    ["gareth", "Shot DX76", 2, "bm", 1],
  ];
  const names: Record<string, string> = { gareth: "Gareth Evans", chris: "Chris Dawson", luke: "Luke Bennett" };
  for (const [who, item, qty, job, days] of takes) {
    const { rows: [r] } = await driver.query<{ on_hand: number }>("update public.stock_items set on_hand = on_hand - $2 where id = $1 returning on_hand", [ids[item], qty]);
    await driver.query("insert into public.stock_moves (item_id, kind, change, balance, job_id, job_label, by_user, by_name, at) values ($1,'take',$2,$3,$4,$5,$6,$7,$8)",
      [ids[item], -qty, r.on_hand, jobs[job], labels[job], userId(who), names[who], ago(days)]);
  }
  const order = randomUUID();
  await driver.query("insert into public.stock_orders (id, requested_by, by_name, note, created_at) values ($1,$2,'Luke Bennett','Need them for Monday',$3)", [order, userId("luke"), ago(0.3)]);
  await driver.query("insert into public.stock_order_lines (order_id, item_id, item_name, quantity, sort_order) values ($1,$2,'Gas & nails',4,0), ($1,$3,'ENPs DX9',2,1)", [order, ids["Gas & nails"], ids["ENPs DX9"]]);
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

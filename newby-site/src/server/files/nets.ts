import "server-only";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import type { Viewer } from "../auth/viewer";
import { withUser } from "../db";
import { getFileStore } from "../storage";
import { storagePaths } from "../storage/types";
import { UserError } from "../errors";
import { log } from "../log";
import { headerIndex, readTable } from "../xlsx";
import { buildJobPackCover } from "./certificate";
import { sizeFromModel } from "@/lib/nets";

const MAX_CERT = 15 * 1024 * 1024;

/**
 * Load nets from a spreadsheet (the ON!Track export, or any sheet with a
 * "Scan Code" column).  New tag numbers are added; known ones are updated.
 */
export async function importNets(viewer: Viewer, file: { name: string; bytes: Buffer }) {
  if (!viewer.runsYard) throw new UserError("Office or yard only.", 403);
  let rows: string[][];
  try { rows = readTable(file.name, file.bytes); } catch (e) { throw new UserError((e as Error).message, 422); }
  const headerAt = rows.findIndex((r) => headerIndex(r, "Scan Code", "Scan code / Inventory number", "Tag", "Tag number") >= 0);
  if (headerAt < 0) throw new UserError("Couldn't find a \"Scan Code\" column in that sheet.", 422);
  const h = rows[headerAt];
  const col = {
    scan: headerIndex(h, "Scan Code", "Tag", "Tag number", "Scan code / Inventory number"),
    serial: headerIndex(h, "Serial Number", "Serial"),
    inv: headerIndex(h, "Inventory Number"),
    name: headerIndex(h, "Asset Name", "Name"),
    maker: headerIndex(h, "Manufacturer", "Make"),
    model: headerIndex(h, "Model"),
    size: headerIndex(h, "Size"),
  };
  const at = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() || null : null);
  const nets = rows.slice(headerAt + 1).map((r) => ({
    scan: at(r, col.scan), serial: at(r, col.serial), inv: at(r, col.inv), name: at(r, col.name),
    maker: at(r, col.maker), model: at(r, col.model), size: at(r, col.size) ?? sizeFromModel(at(r, col.model)),
  })).filter((n) => n.scan);
  if (!nets.length) throw new UserError("No nets found under the Scan Code column.", 422);
  if (nets.length > 5000) throw new UserError("That's over 5,000 rows. Split it up.", 422);
  return withUser(viewer.id, async (tx) => {
    let added = 0, updated = 0;
    for (const n of nets) {
      const { rows: [r] } = await tx.query<{ id: string; added: boolean }>(
        `insert into nets (scan_code, serial, inventory_no, name, manufacturer, model, size)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (lower(trim(scan_code))) do update set
           serial = coalesce(excluded.serial, nets.serial), inventory_no = coalesce(excluded.inventory_no, nets.inventory_no),
           name = coalesce(excluded.name, nets.name), manufacturer = coalesce(excluded.manufacturer, nets.manufacturer),
           model = coalesce(excluded.model, nets.model), size = coalesce(excluded.size, nets.size)
         returning id, (xmax = 0) as added`,
        [n.scan!.slice(0, 60), n.serial?.slice(0, 60) ?? null, n.inv?.slice(0, 60) ?? null, n.name?.slice(0, 120) ?? null,
         n.maker?.slice(0, 80) ?? null, n.model?.slice(0, 120) ?? null, n.size?.slice(0, 30) ?? null]);
      if (r.added) {
        added++;
        await tx.query("select app.net_event($1, 'added', null, null, $2)", [r.id, `Loaded from ${file.name}`.slice(0, 200)]);
      } else updated++;
    }
    log.info("nets.import", { added, updated, by: viewer.id });
    return { added, updated, total: nets.length };
  });
}

/** "926505 - Copy.pdf" or "926505 (1).pdf" -> "926505". */
export function certKey(fileName: string) {
  return fileName.replace(/\.pdf$/i, "").replace(/\s*(-\s*copy(\s*\(\d+\))?|\(\d+\))\s*$/i, "").trim();
}

/**
 * One certificate PDF.  Matched by its file name: "926519.pdf" goes on the net
 * with serial 926519 (or tag number 926519).  Returns which net(s) it went on.
 */
export async function attachNetCert(viewer: Viewer, file: { name: string; bytes: Buffer }, netId?: string) {
  if (!viewer.runsYard) throw new UserError("Office or yard only.", 403);
  if (file.bytes.length > MAX_CERT) throw new UserError("That PDF is over 15 MB.", 422);
  if (file.bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new UserError(`${file.name} isn't a PDF.`, 422);
  const key = certKey(file.name);
  const targets = await withUser(viewer.id, async (tx) => {
    const q = (sql: string) => tx.query<{ id: string; scan_code: string; cert_path: string | null }>(sql, [netId ?? key]);
    if (netId) return (await q("select id, scan_code, cert_path from nets where id = $1")).rows;
    const exact = (await q(`select id, scan_code, cert_path from nets
       where lower(serial) = lower($1) or replace(scan_code, ' ', '') = replace($1, ' ', '') or lower(inventory_no) = lower($1)`)).rows;
    if (exact.length) return exact;
    // Serials like "A000241" are often sent as "000241.pdf": match without the letters in front.
    return (await q(`select id, scan_code, cert_path from nets
       where $1 ~ '^[0-9]{4,}$' and regexp_replace(lower(serial), '^[a-z]+', '') = $1`)).rows;
  });
  if (!targets.length) return { matched: [] as string[], file: file.name };
  const store = getFileStore();
  const matched: string[] = [];
  for (const t of targets) {
    const path = storagePaths.netCert(t.id, randomUUID());
    await store.put(path, file.bytes, "application/pdf");
    await withUser(viewer.id, async (tx) => {
      await tx.query("update nets set cert_path = $2, cert_name = $3, cert_uploaded_at = now() where id = $1", [t.id, path, file.name.slice(0, 200)]);
      await tx.query("select app.net_event($1, 'cert', null, null, $2)", [t.id, `Certificate ${file.name}`.slice(0, 200)]);
    });
    if (t.cert_path) await store.remove([t.cert_path]).catch(() => {});
    matched.push(t.scan_code);
  }
  return { matched, file: file.name };
}

export async function netCertFile(viewer: Viewer, netId: string) {
  const row = await withUser(viewer.id, async (tx) => (await tx.query<{ cert_path: string | null; cert_name: string | null; scan_code: string }>(
    "select cert_path, cert_name, scan_code from nets where id = $1", [netId])).rows[0]);
  if (!row?.cert_path) return null;
  const data = await getFileStore().get(row.cert_path);
  return data ? { data, name: row.cert_name ?? `Net_${row.scan_code}.pdf` } : null;
}

type JobNet = { id: string; scan_code: string; serial: string | null; size: string | null; manufacturer: string | null; cert_path: string | null; on_now: boolean };

/** Every net that's been on a job (on it now first). */
export async function jobNets(viewer: Viewer, jobId: string) {
  return withUser(viewer.id, async (tx) => (await tx.query<JobNet>(
    `select n.id, n.scan_code, n.serial, n.size, n.manufacturer, n.cert_path, (n.job_id = $1) as on_now
     from nets n
     where n.job_id = $1 or exists (select 1 from net_events e where e.net_id = n.id and e.job_id = $1 and e.kind = 'to_job')
     order by (n.job_id = $1) desc, n.size, n.scan_code`, [jobId])).rows.map((n) => ({ ...n, on_now: !!n.on_now })));
}

/** Append a net's certificate pages; a PDF we can't open gets skipped (and listed as such). */
export async function appendCerts(pack: PDFDocument, nets: JobNet[]) {
  const store = getFileStore();
  const failed: string[] = [];
  for (const n of nets) {
    if (!n.cert_path) continue;
    const bytes = await store.get(n.cert_path);
    try {
      const doc = await PDFDocument.load(bytes!, { ignoreEncryption: true });
      for (const pg of await pack.copyPages(doc, doc.getPageIndices())) pack.addPage(pg);
    } catch {
      failed.push(n.scan_code);
    }
  }
  return failed;
}

export const netLine = (n: JobNet) =>
  `Tag ${n.scan_code}${n.size ? `, ${n.size}` : ""}${n.serial ? `, serial ${n.serial}` : ""}${n.manufacturer ? ` (${n.manufacturer})` : ""}${n.cert_path ? "" : " - no certificate on file"}${n.on_now ? "" : " - since returned to yard"}`;

/** All the net certificates for a job in one PDF, with a front page listing the nets. */
export async function buildNetCertPack(viewer: Viewer, jobId: string, onlyOnNow = true) {
  const job = await withUser(viewer.id, async (tx) => (await tx.query<{
    job_number: string; name: string; site_address: string | null; main_contractor: string | null; start_date: string | null; end_date: string | null; status: string;
  }>(`select job_number, name, site_address, main_contractor, to_char(start_date, 'YYYY-MM-DD') as start_date,
       to_char(end_date, 'YYYY-MM-DD') as end_date, status::text from jobs where id = $1`, [jobId])).rows[0]);
  if (!job) return null;
  const nets = (await jobNets(viewer, jobId)).filter((n) => !onlyOnNow || n.on_now);
  const today = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Europe/London" }).format(new Date());
  const pack = await buildJobPackCover(job, [
    { title: "Nets on this job", lines: nets.map(netLine) },
  ], today, "NET CERTIFICATES");
  await appendCerts(pack, nets);
  return { pdf: await pack.save(), jobNumber: job.job_number, count: nets.length };
}

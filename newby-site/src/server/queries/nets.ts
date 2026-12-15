import "server-only";
import type { Viewer } from "../auth/viewer";
import { withUser } from "../db";
import type { NetStatus } from "@/lib/nets";

export type Net = {
  id: string; scan_code: string; serial: string | null; inventory_no: string | null; manufacturer: string | null;
  model: string | null; size: string | null; name: string | null; status: NetStatus; job_id: string | null;
  job_number: string | null; job_name: string | null; has_cert: boolean; cert_name: string | null; cert_uploaded_at: string | null;
  last_inspected_at: string | null; last_inspection: "pass" | "fail" | null; moved_at: string | null;
};

export type NetEvent = {
  id: string; kind: string; job_label: string | null; result: "pass" | "fail" | null; note: string | null; by_name: string | null; at: string;
};

const select = `
  select n.id, n.scan_code, n.serial, n.inventory_no, n.manufacturer, n.model, n.size, n.name, n.status, n.job_id,
         j.job_number, j.name as job_name, (n.cert_path is not null) as has_cert, n.cert_name, n.cert_uploaded_at,
         n.last_inspected_at, n.last_inspection, n.moved_at
  from nets n left join public.yard_jobs() j on j.id = n.job_id`;

export async function listNets(viewer: Viewer, o: { status?: string; jobId?: string; q?: string; noCert?: boolean; limit?: number } = {}) {
  return withUser(viewer.id, async (tx) => {
    const where: string[] = [], args: unknown[] = [];
    if (o.status && ["yard", "on_job", "quarantine", "retired"].includes(o.status)) { args.push(o.status); where.push(`n.status = $${args.length}`); }
    else where.push("n.status <> 'retired'");
    if (o.jobId) { args.push(o.jobId); where.push(`n.job_id = $${args.length}`); }
    if (o.noCert) where.push("n.cert_path is null");
    if (o.q?.trim()) {
      args.push(`%${o.q.trim().replace(/\s+/g, "").toLowerCase()}%`);
      where.push(`(replace(lower(n.scan_code), ' ', '') like $${args.length} or lower(coalesce(n.serial, '')) like $${args.length}
        or lower(coalesce(n.size, '')) like $${args.length} or lower(coalesce(n.manufacturer, '')) like $${args.length})`);
    }
    args.push(o.limit ?? 1000);
    return (await tx.query<Net>(`${select} where ${where.join(" and ")}
      order by j.job_number nulls first, n.size, n.scan_code limit $${args.length}`, args)).rows;
  });
}

export async function netCounts(viewer: Viewer) {
  return withUser(viewer.id, async (tx) => (await tx.query<{ total: number; yard: number; on_job: number; quarantine: number; no_cert: number }>(
    `select count(*) filter (where status <> 'retired')::int as total, count(*) filter (where status = 'yard')::int as yard,
            count(*) filter (where status = 'on_job')::int as on_job, count(*) filter (where status = 'quarantine')::int as quarantine,
            count(*) filter (where status <> 'retired' and cert_path is null)::int as no_cert from nets`)).rows[0]);
}

export async function getNet(viewer: Viewer, id: string) {
  return withUser(viewer.id, async (tx) => (await tx.query<Net>(`${select} where n.id = $1`, [id])).rows[0] ?? null);
}

/** By tag number first, then serial or inventory number. */
export async function findNet(viewer: Viewer, code: string) {
  return withUser(viewer.id, async (tx) => (await tx.query<Net>(
    `${select} where lower(trim(n.scan_code)) = lower(trim($1)) or replace(n.scan_code, ' ', '') = $1
       or lower(n.serial) = lower($1) or lower(n.inventory_no) = lower($1)
     order by (lower(trim(n.scan_code)) = lower(trim($1))) desc limit 1`, [code])).rows[0] ?? null);
}

export async function netHistory(viewer: Viewer, netId: string) {
  return withUser(viewer.id, async (tx) => (await tx.query<NetEvent>(
    "select id, kind, job_label, result, note, by_name, at from net_events where net_id = $1 order by at desc limit 200", [netId])).rows);
}

/** Jobs this person can put nets (or book stock) on. */
export async function movableJobs(viewer: Viewer) {
  return withUser(viewer.id, async (tx) => (await tx.query<{ id: string; job_number: string; name: string }>(
    "select id, job_number, name from public.yard_jobs() where status in ('live', 'planned') order by status = 'live' desc, job_number")).rows);
}

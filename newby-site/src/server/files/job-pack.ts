import "server-only";
import { PDFDocument } from "pdf-lib";
import type { Viewer } from "../auth/viewer";
import { withUser } from "../db";
import { getFileStore } from "../storage";
import { getDaywork, getDelivery, getHandover, listDayworks, listDeliveries, listHandovers } from "../queries/handovers";
import { getVariation, listVariations } from "../queries/variations";
import { listDiary } from "../queries/diary";
import { getSession, listJobSessions } from "../queries/toolbox";
import { getSiteVisit, listSiteVisits } from "../queries/site-visits";
import { siteReportPdf } from "./report-pdfs";
import {
  buildDayworkSheet, buildDeliveryNote, buildDiaryPdf, buildHandoverCertificate, buildJobPackCover, buildSiteVisitReport,
  buildToolboxRegisterPdf, buildVariationSheet,
} from "./certificate";

const ukDate = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d.slice(0, 10)}T12:00:00Z`));
const ukWhen = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }).format(new Date(iso));
const ok = <T>(x: T | null | undefined): x is T => x !== null && x !== undefined;

type Part = { title: string; line: string; pdf: Uint8Array | PDFDocument };

/**
 * Everything on a job in one PDF: a front page listing what's inside, then the
 * site diary, handover certificates, daywork sheets, variations, delivery notes,
 * site reports, toolbox talk registers and site visits, oldest first.
 * Built with the viewer's own access, so it holds only what they could open one by one.
 */
export async function buildJobPack(viewer: Viewer, jobId: string): Promise<{ pdf: Uint8Array; jobNumber: string } | null> {
  const job = await withUser(viewer.id, async (tx) => (await tx.query<{
    job_number: string; name: string; site_address: string | null; main_contractor: string | null;
    start_date: string | null; end_date: string | null; status: string;
  }>(`select job_number, name, site_address, main_contractor, to_char(start_date, 'YYYY-MM-DD') as start_date,
       to_char(end_date, 'YYYY-MM-DD') as end_date, status::text from jobs where id = $1`, [jobId])).rows[0]);
  if (!job) return null;
  const store = getFileStore();
  const get = (p: string | null | undefined) => (p ? store.get(p) : Promise.resolve(null));
  const photosOf = async (table: string, col: string, id: string) => {
    const paths = await withUser(viewer.id, async (tx) => (await tx.query<{ storage_path: string }>(
      `select storage_path from ${table} where ${col} = $1 order by created_at`, [id])).rows.map((r) => r.storage_path));
    return (await Promise.all(paths.map((p) => store.get(p)))).filter(ok);
  };
  const byDate = <T extends { at: string }>(xs: T[]) => xs.sort((a, b) => a.at.localeCompare(b.at));

  const handovers: Part[] = [];
  for (const s of byDate((await listHandovers(viewer, jobId)).map((h) => ({ id: h.id, at: h.signed_at })))) {
    const h = await getHandover(viewer, s.id);
    const client = h && await get(h.signature_path);
    if (!h || !client) continue;
    const pdf = await buildHandoverCertificate(h, { client, msw: await get(h.msw_signature_path) }, (await Promise.all(h.photos.map((p) => store.get(p.storage_path)))).filter(ok));
    handovers.push({ title: "Handover certificates", line: `${h.title}: signed by ${h.signer_name} (${h.signer_company}), ${ukWhen(h.signed_at)}`, pdf });
  }
  const dayworks: Part[] = [];
  for (const s of byDate((await listDayworks(viewer, jobId)).map((d) => ({ id: d.id, at: d.signed_at })))) {
    const d = await getDaywork(viewer, s.id);
    const [client, msw] = d ? await Promise.all([get(d.client_signature_path), get(d.msw_signature_path)]) : [null, null];
    if (!d || !client || !msw) continue;
    dayworks.push({ title: "Daywork sheets", line: `Week commencing ${ukDate(d.week_commencing)}: signed by ${d.client_name} (${d.client_company})`, pdf: await buildDayworkSheet(d, { client, msw }) });
  }
  const variations: Part[] = [];
  for (const s of byDate((await listVariations(viewer, jobId)).map((v) => ({ id: v.id, at: v.signed_at })))) {
    const v = await getVariation(viewer, s.id);
    const [client, operative] = v ? await Promise.all([get(v.client_signature_path), get(v.operative_signature_path)]) : [null, null];
    if (!v || !client || !operative) continue;
    variations.push({ title: "Variations", line: `${ukWhen(v.signed_at)}: signed by ${v.client_name} (${v.client_company})`, pdf: await buildVariationSheet(v, { client, operative }, await photosOf("variation_photos", "variation_id", v.id)) });
  }
  const deliveries: Part[] = [];
  for (const s of byDate((await listDeliveries(viewer, jobId)).map((d) => ({ id: d.id, at: d.signed_at })))) {
    const d = await getDelivery(viewer, s.id);
    const [receiver, driver] = d ? await Promise.all([get(d.receiver_signature_path), get(d.driver_signature_path)]) : [null, null];
    if (!d || !receiver || !driver) continue;
    deliveries.push({ title: "Delivery notes", line: `${ukWhen(d.signed_at)}: received by ${d.receiver_name}`, pdf: await buildDeliveryNote(d, { receiver, driver }, await photosOf("delivery_photos", "delivery_id", d.id)) });
  }
  const reportIds = await withUser(viewer.id, async (tx) => (await tx.query<{ id: string }>(
    "select id from reports where job_id = $1 order by created_at, id", [jobId])).rows.map((r) => r.id));
  const reports: Part[] = [];
  for (const id of reportIds) {
    const r = await siteReportPdf(viewer, id);
    if (r) reports.push({ title: "Site reports", line: `${ukWhen(r.detail.report.created_at)}: ${r.detail.report.title} (${r.detail.report.author_name})`, pdf: r.pdf });
  }
  const talks: Part[] = [];
  for (const t of (await listJobSessions(viewer, jobId, 1000)).reverse()) {
    const data = await getSession(viewer, t.id);
    if (!data) continue;
    const sigs = await withUser(viewer.id, async (tx) => (await tx.query<{ id: string; signature_path: string }>(
      "select id, signature_path from toolbox_signatures where session_id = $1", [t.id])).rows);
    const images = new Map<string, Buffer>();
    for (const s of sigs) { const b = await store.get(s.signature_path); if (b) images.set(s.id, b); }
    talks.push({ title: "Toolbox talks", line: `${ukDate(t.given_on)}: ${t.title} (${t.signed} signed)`, pdf: await buildToolboxRegisterPdf(data, images) });
  }
  const visits: Part[] = [];
  if (viewer.canSiteVisit) {
    for (const s of byDate((await listSiteVisits(viewer, jobId)).map((v) => ({ id: v.id, at: v.visit_date })))) {
      const v = await getSiteVisit(viewer, s.id);
      if (!v) continue;
      visits.push({ title: "Site visits", line: `${ukDate(v.visit_date)}: by ${v.visited_by_name}`, pdf: await buildSiteVisitReport(v, (await Promise.all(v.photos.map((p) => store.get(p.storage_path)))).filter(ok)) });
    }
  }

  const diary = (await listDiary(viewer, jobId, 5000)).reverse(); // oldest first
  const parts = [...handovers, ...dayworks, ...variations, ...deliveries, ...reports, ...talks, ...visits];
  const titles = ["Handover certificates", "Daywork sheets", "Variations", "Delivery notes", "Site reports", "Toolbox talks", ...(viewer.canSiteVisit ? ["Site visits"] : [])];
  const today = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Europe/London" }).format(new Date());
  const pack = await buildJobPackCover(job, [
    { title: "Site diary", count: diary.length, lines: diary.length ? [`${diary.length} day${diary.length === 1 ? "" : "s"}, ${ukDate(diary[0].diary_date)} to ${ukDate(diary[diary.length - 1].diary_date)}`] : [] },
    ...titles.map((t) => ({ title: t, lines: parts.filter((p) => p.title === t).map((p) => p.line) })),
  ], today);
  const append = async (src: Uint8Array | PDFDocument) => {
    const doc = src instanceof PDFDocument ? src : await PDFDocument.load(src);
    for (const pg of await pack.copyPages(doc, doc.getPageIndices())) pack.addPage(pg);
  };
  if (diary.length) await append(await buildDiaryPdf(job, diary, `${ukDate(diary[0].diary_date)} to ${ukDate(diary[diary.length - 1].diary_date)}`, { heading: "SITE DIARY" }));
  for (const p of parts) await append(p.pdf);
  return { pdf: await pack.save(), jobNumber: job.job_number };
}

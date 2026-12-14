import { PDFDocument } from "pdf-lib";
import { getViewer } from "@/server/auth/viewer";
import { listDiary } from "@/server/queries/diary";
import { buildDiaryPdf } from "@/server/files/certificate";
import { notFound } from "@/server/files/serve";
import { pdfResponse, siteReportPdf } from "@/server/files/report-pdfs";
import { withUser } from "@/server/db";
import { londonToday, mondayOf } from "@/lib/week";
import { sessionsBetween } from "@/server/queries/toolbox";

const ukDate = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
const addDays = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/**
 * The weekly pack for a job: Monday to Sunday's diary, a list of that week's site
 * reports, then each report in full with its photos.  ?week=YYYY-MM-DD (any day in
 * the week; defaults to this week).  RLS decides what's in it, as everywhere else.
 */
export async function GET(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const viewer = await getViewer();
  const { jobId } = await params;
  if (!viewer || !/^[0-9a-f-]{36}$/i.test(jobId)) return notFound();
  const w = new URL(request.url).searchParams.get("week");
  const mon = mondayOf(w && /^\d{4}-\d{2}-\d{2}$/.test(w) ? w : londonToday());
  const sun = addDays(mon, 6);
  const { job, reportIds } = await withUser(viewer.id, async (tx) => ({
    job: (await tx.query<{ job_number: string; name: string; site_address: string | null; main_contractor: string | null }>(
      "select job_number, name, site_address, main_contractor from jobs where id = $1", [jobId])).rows[0],
    reportIds: (await tx.query<{ id: string }>(
      `select id from reports where job_id = $1 and (created_at at time zone 'Europe/London')::date between $2::date and $3::date
       order by created_at, id`, [jobId, mon, sun])).rows.map((r) => r.id),
  }));
  if (!job) return notFound();
  const entries = (await listDiary(viewer, jobId, 1000)).filter((e) => e.diary_date >= mon && e.diary_date <= sun).reverse(); // Monday first
  const reports = (await Promise.all(reportIds.map((id) => siteReportPdf(viewer, id)))).filter((r) => r !== null);
  const talks = await sessionsBetween(viewer, jobId, mon, sun);
  const talkDay = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" }).format(new Date(iso));
  const pack = await buildDiaryPdf(job, entries, `Week of ${ukDate(mon)} to ${ukDate(sun)}`, {
    heading: "WEEKLY SITE REPORT",
    talks: talks.map((t) => ({ title: t.title, when: talkDay(t.given_on), by: t.given_by_name ?? "-", signed: t.signed })),
    reports: reports.map((r) => ({ title: r.detail.report.title, when: when(r.detail.report.created_at), by: r.detail.report.author_name })),
  });
  for (const r of reports) {
    const doc = await PDFDocument.load(r.pdf);
    for (const pg of await pack.copyPages(doc, doc.getPageIndices())) pack.addPage(pg);
  }
  return pdfResponse(await pack.save(), `Newby_weekly_${job.job_number}_${mon}.pdf`, request);
}

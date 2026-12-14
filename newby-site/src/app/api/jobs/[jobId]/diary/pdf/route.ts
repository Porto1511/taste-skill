import { getViewer } from "@/server/auth/viewer";
import { listDiary } from "@/server/queries/diary";
import { buildDiaryPdf } from "@/server/files/certificate";
import { notFound } from "@/server/files/serve";
import { pdfResponse } from "@/server/files/report-pdfs";
import { withUser } from "@/server/db";

const ukDate = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/**
 * A job's site diary as a Newby-branded PDF (A4 portrait).  ?days=7 or ?days=30 for
 * just the recent part; otherwise the whole diary.  RLS decides whose entries appear:
 * the office gets every gang's, a company only its own.
 */
export async function GET(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const viewer = await getViewer();
  const { jobId } = await params;
  if (!viewer || !/^[0-9a-f-]{36}$/i.test(jobId)) return notFound();
  const job = await withUser(viewer.id, async (tx) => (await tx.query<{ job_number: string; name: string; site_address: string | null; main_contractor: string | null }>(
    "select job_number, name, site_address, main_contractor from jobs where id = $1", [jobId])).rows[0]);
  if (!job) return notFound();
  const days = Number(new URL(request.url).searchParams.get("days")) || 0;
  let entries = await listDiary(viewer, jobId, 1000);
  if (days > 0) {
    const from = new Date(Date.now() - (days - 1) * 86400_000).toISOString().slice(0, 10);
    entries = entries.filter((e) => e.diary_date >= from);
  }
  const period = !entries.length ? (days ? `Last ${days} days` : "Whole job")
    : `${ukDate(entries[entries.length - 1].diary_date)} to ${ukDate(entries[0].diary_date)}`;
  const pdf = await (await buildDiaryPdf(job, entries, period)).save();
  return pdfResponse(pdf, `Newby_diary_${job.job_number}${days ? `_last_${days}_days` : ""}.pdf`, request);
}

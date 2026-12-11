import { getViewer } from "@/server/auth/viewer";
import { getReportDetail } from "@/server/queries/site";
import { getFileStore } from "@/server/storage";
import { buildSiteReportPdf } from "@/server/files/certificate";
import { notFound } from "@/server/files/serve";
import { withUser } from "@/server/db";

/** A site report as an MSW-branded PDF with its photos, for sending to the client. Whoever can see the report can get it. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const { id } = await params;
  if (!viewer || !/^[0-9a-f-]{36}$/i.test(id)) return notFound();
  const d = await getReportDetail(viewer, id);
  if (!d) return notFound();
  const { job, paths } = await withUser(viewer.id, async (tx) => ({
    job: (await tx.query<{ site_address: string | null; main_contractor: string | null }>(
      "select site_address, main_contractor from jobs where id = $1", [d.report.job_id])).rows[0] ?? { site_address: null, main_contractor: null },
    paths: (await tx.query<{ storage_path: string }>(
      "select storage_path from report_photos where report_id = $1 order by created_at, id", [id])).rows.map((r) => r.storage_path),
  }));
  const store = getFileStore();
  const photos = (await Promise.all(paths.map((p) => store.get(p)))).filter((b): b is Buffer => Boolean(b));
  const pdf = await buildSiteReportPdf(d, job, photos);
  const download = new URL(request.url).searchParams.get("download") === "1";
  const name = `MSW_report_${d.job.job_number}_${d.report.created_at.slice(0, 10)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

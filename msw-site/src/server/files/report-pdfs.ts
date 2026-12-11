import "server-only";
import type { Viewer } from "../auth/viewer";
import { getReportDetail, type ReportDetail } from "../queries/site";
import { getFileStore } from "../storage";
import { withUser } from "../db";
import { buildSiteReportPdf } from "./certificate";

/** A site report's branded PDF, or null if the viewer can't see it (RLS). */
export async function siteReportPdf(viewer: Viewer, id: string): Promise<{ pdf: Buffer; detail: ReportDetail } | null> {
  const d = await getReportDetail(viewer, id);
  if (!d) return null;
  const { job, paths } = await withUser(viewer.id, async (tx) => ({
    job: (await tx.query<{ site_address: string | null; main_contractor: string | null }>(
      "select site_address, main_contractor from jobs where id = $1", [d.report.job_id])).rows[0] ?? { site_address: null, main_contractor: null },
    paths: (await tx.query<{ storage_path: string }>(
      "select storage_path from report_photos where report_id = $1 order by created_at, id", [id])).rows.map((r) => r.storage_path),
  }));
  const store = getFileStore();
  const photos = (await Promise.all(paths.map((p) => store.get(p)))).filter((b): b is Buffer => Boolean(b));
  return { pdf: await buildSiteReportPdf(d, job, photos), detail: d };
}

export function pdfResponse(pdf: Uint8Array, name: string, request: Request) {
  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

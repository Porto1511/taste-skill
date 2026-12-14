import { getViewer } from "@/server/auth/viewer";
import { notFound } from "@/server/files/serve";
import { pdfResponse, siteReportPdf } from "@/server/files/report-pdfs";

/** A site report as a Newby-branded PDF with its photos, for sending to the client. Whoever can see the report can get it. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const { id } = await params;
  if (!viewer || !/^[0-9a-f-]{36}$/i.test(id)) return notFound();
  const r = await siteReportPdf(viewer, id);
  if (!r) return notFound();
  return pdfResponse(r.pdf, `Newby_report_${r.detail.job.job_number}_${r.detail.report.created_at.slice(0, 10)}.pdf`, request);
}

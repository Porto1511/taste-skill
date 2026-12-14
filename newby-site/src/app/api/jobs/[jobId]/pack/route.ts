import { getViewer } from "@/server/auth/viewer";
import { notFound } from "@/server/files/serve";
import { pdfResponse } from "@/server/files/report-pdfs";
import { buildJobPack } from "@/server/files/job-pack";

/** The whole job in one PDF (office only). */
export async function GET(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const viewer = await getViewer();
  const { jobId } = await params;
  if (!viewer?.isStaff || !/^[0-9a-f-]{36}$/i.test(jobId)) return notFound();
  const res = await buildJobPack(viewer, jobId);
  if (!res) return notFound();
  return pdfResponse(res.pdf, `Newby_job_pack_${res.jobNumber}.pdf`, request);
}

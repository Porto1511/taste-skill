import { getViewer } from "@/server/auth/viewer";
import { notFound } from "@/server/files/serve";
import { pdfResponse } from "@/server/files/report-pdfs";
import { buildNetCertPack } from "@/server/files/nets";

/** Certificates for every net on the job now, in one PDF (?all=1 includes nets since returned). */
export async function GET(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const viewer = await getViewer();
  const { jobId } = await params;
  if (!viewer?.isStaff || !/^[0-9a-f-]{36}$/i.test(jobId)) return notFound();
  const res = await buildNetCertPack(viewer, jobId, new URL(request.url).searchParams.get("all") !== "1");
  if (!res) return notFound();
  return pdfResponse(res.pdf, `Newby_net_certificates_${res.jobNumber}.pdf`, request);
}

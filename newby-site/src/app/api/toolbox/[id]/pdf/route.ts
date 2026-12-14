import { getViewer } from "@/server/auth/viewer";
import { getSession } from "@/server/queries/toolbox";
import { withUser } from "@/server/db";
import { getFileStore } from "@/server/storage";
import { buildToolboxRegisterPdf } from "@/server/files/certificate";
import { notFound } from "@/server/files/serve";
import { pdfResponse } from "@/server/files/report-pdfs";

/** A toolbox talk and its signatures, as a branded register. Same people as can see the talk; non-office only their own company's names. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const { id } = await params;
  if (!viewer || !/^[0-9a-f-]{36}$/i.test(id)) return notFound();
  const data = await getSession(viewer, id);
  if (!data) return notFound();
  const paths = await withUser(viewer.id, async (tx) => (await tx.query<{ id: string; signature_path: string }>(
    "select id, signature_path from toolbox_signatures where session_id = $1", [id])).rows);
  const store = getFileStore();
  const images = new Map<string, Buffer>();
  for (const p of paths) { const b = await store.get(p.signature_path); if (b) images.set(p.id, b); }
  const pdf = await buildToolboxRegisterPdf(data, images);
  return pdfResponse(pdf, `Newby_toolbox_talk_${data.job.job_number}_${data.session.given_on}.pdf`, request);
}

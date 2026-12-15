import { getViewer } from "@/server/auth/viewer";
import { attachNetCert } from "@/server/files/nets";
import { fileFrom, jsonError, sameOrigin } from "@/server/http";

/** One certificate PDF, matched to a net by its file name (or to netId if given). */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Your session has expired. Sign in again." }, { status: 401 });
  if (!viewer.runsYard) return Response.json({ error: "Office or yard only." }, { status: 403 });
  const form = await request.formData();
  const netId = String(form.get("netId") ?? "");
  const file = await fileFrom(form.get("file"));
  if (!file) return Response.json({ error: "Choose the PDF." }, { status: 422 });
  try {
    return Response.json(await attachNetCert(viewer, file, /^[0-9a-f-]{36}$/i.test(netId) ? netId : undefined), { status: 201 });
  } catch (err) {
    return jsonError(err, "api.nets.certs");
  }
}

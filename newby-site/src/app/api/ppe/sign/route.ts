import { getViewer } from "@/server/auth/viewer";
import { signPpe } from "@/server/files/ppe";
import { fileFrom, jsonError, sameOrigin } from "@/server/http";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Your session has expired. Sign in again." }, { status: 401 });
  const form = await request.formData();
  const issueId = String(form.get("issueId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(issueId)) return Response.json({ error: "Something went wrong. Reload and try again." }, { status: 422 });
  const sig = await fileFrom(form.get("signature"));
  if (!sig) return Response.json({ error: "Sign in the box first." }, { status: 422 });
  try {
    await signPpe(viewer, issueId, sig.bytes);
    return Response.json({ ok: true }, { status: 201 });
  } catch (err) {
    return jsonError(err, "api.ppe.sign");
  }
}

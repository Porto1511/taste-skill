import { getViewer } from "@/server/auth/viewer";
import { signToolboxTalk } from "@/server/files/toolbox";
import { fileFrom, jsonError, sameOrigin } from "@/server/http";

const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Your session has expired. Sign in again." }, { status: 401 });
  const form = await request.formData();
  const sessionId = String(form.get("sessionId") ?? "");
  const userId = String(form.get("userId") ?? "") || null;
  if (!UUID.test(sessionId) || (userId && !UUID.test(userId))) return Response.json({ error: "Something went wrong. Reload and try again." }, { status: 422 });
  const sig = await fileFrom(form.get("signature"));
  if (!sig) return Response.json({ error: "Sign in the box first." }, { status: 422 });
  try {
    const res = await signToolboxTalk(viewer, {
      sessionId, userId, name: String(form.get("name") ?? "") || null, companyName: String(form.get("companyName") ?? "") || null, signature: sig.bytes,
    });
    return Response.json(res, { status: 201 });
  } catch (err) {
    return jsonError(err, "api.toolbox.sign");
  }
}

import { z } from "zod";
import { getViewer } from "@/server/auth/viewer";
import { withUser } from "@/server/db";
import { jsonError, sameOrigin } from "@/server/http";

const sub = z.object({
  endpoint: z.string().url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

/** Switch phone notifications on for this device. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Your session has expired. Sign in again." }, { status: 401 });
  const parsed = sub.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "That device couldn't be set up for notifications." }, { status: 422 });
  const { endpoint, keys } = parsed.data;
  try {
    await withUser(viewer.id, async (tx) => {
      // A device that was someone else's (shared phone) moves to whoever switched it on now.
      await tx.query("delete from push_subscriptions where endpoint = $1", [endpoint]);
      await tx.query("select public.claim_push_endpoint($1)", [endpoint]);
      await tx.query("insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) values (auth.uid(), $1, $2, $3, $4)",
        [endpoint, keys.p256dh, keys.auth, (request.headers.get("user-agent") ?? "").slice(0, 300)]);
    });
    return Response.json({ ok: true }, { status: 201 });
  } catch (err) {
    return jsonError(err, "api.push.subscribe");
  }
}

/** Switch phone notifications off for this device. */
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Not signed in" }, { status: 401 });
  const endpoint = String((await request.json().catch(() => ({})))?.endpoint ?? "");
  await withUser(viewer.id, (tx) => tx.query("delete from push_subscriptions where endpoint = $1", [endpoint]));
  return Response.json({ ok: true });
}

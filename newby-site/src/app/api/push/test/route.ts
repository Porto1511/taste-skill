import { getViewer } from "@/server/auth/viewer";
import { withSystem } from "@/server/db";
import { flushPush, pushEnabled } from "@/server/push";
import { sameOrigin } from "@/server/http";

/** Send yourself a test alert, straight away, to every device you've switched on. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Not signed in" }, { status: 401 });
  if (!pushEnabled()) return Response.json({ error: "Notifications aren't set up on the server." }, { status: 503 });
  const devices = await withSystem(async (tx) => {
    const n = (await tx.query<{ n: number }>("select count(*)::int n from public.push_subscriptions where user_id = $1", [viewer.id])).rows[0].n;
    if (n) {
      await tx.query("insert into public.notifications (user_id, kind, title, body, href) values ($1, 'test', 'Test from Newby Site', 'Notifications are working on this device.', '/notifications')", [viewer.id]);
    }
    return n;
  });
  if (!devices) return Response.json({ error: "No device is switched on yet. Press Turn on notifications first." }, { status: 409 });
  const sent = await flushPush();
  return Response.json({ devices, sent });
}

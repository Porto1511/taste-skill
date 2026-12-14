import "server-only";
import { config } from "./config";
import { log } from "./log";

/**
 * Phone notifications.  Every alert is a row in public.notifications; after a
 * request that may have created some, the app sends any not yet sent to the
 * person's devices that have notifications switched on, then marks them sent.
 */
export const pushEnabled = () => Boolean(config.vapid.publicKey && config.vapid.privateKey);

let scheduled = false;

/** Call after a database transaction: sends pending alerts without holding up the response. */
export function schedulePushFlush() {
  if (!pushEnabled() || scheduled) return;
  scheduled = true;
  const run = () => flushPush().catch((err) => log.warn("push.flush_failed", { err })).finally(() => { scheduled = false; });
  import("next/server")
    .then(({ after }) => { try { after(run); } catch { void run(); } })
    .catch(() => { void run(); });
}

export async function flushPush(): Promise<number> {
  if (!pushEnabled()) return 0;
  const { withSystem } = await import("./db");
  const webpush = (await import("web-push")).default;
  webpush.setVapidDetails(config.vapid.subject, config.vapid.publicKey!, config.vapid.privateKey!);

  // Claim a batch so two servers never send the same alert twice.
  const batch = await withSystem(async (tx) => {
    const { rows } = await tx.query<{ id: string; user_id: string; title: string; body: string | null; href: string | null }>(
      `update public.notifications set pushed_at = now()
        where id in (select id from public.notifications where pushed_at is null
                       and created_at > now() - interval '2 hours'
                     order by created_at limit 40 for update skip locked)
        returning id, user_id, title, body, href`,
    );
    if (!rows.length) return { rows, subs: [] as { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }[] };
    const subs = (await tx.query<{ id: string; user_id: string; endpoint: string; p256dh: string; auth: string }>(
      "select id, user_id, endpoint, p256dh, auth from public.push_subscriptions where user_id = any($1::uuid[])",
      [[...new Set(rows.map((r) => r.user_id))]],
    )).rows;
    return { rows, subs };
  });
  // Old unsent alerts (from before anyone switched notifications on) are simply skipped.
  await withSystem((tx) => tx.query("update public.notifications set pushed_at = now() where pushed_at is null and created_at <= now() - interval '2 hours'"));

  const gone: string[] = [];
  let sent = 0;
  for (const n of batch.rows) {
    const payload = JSON.stringify({ title: n.title, body: n.body ?? "", url: n.href ?? "/notifications", tag: n.id });
    for (const s of batch.subs.filter((x) => x.user_id === n.user_id)) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 });
        sent++;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.id); // phone unsubscribed or app removed
        else log.warn("push.send_failed", { code });
      }
    }
  }
  if (gone.length) await withSystem((tx) => tx.query("delete from public.push_subscriptions where id = any($1::uuid[])", [gone]));
  if (batch.rows.length) log.info("push.flush", { alerts: batch.rows.length, devices: batch.subs.length, sent, gone: gone.length });
  return sent;
}

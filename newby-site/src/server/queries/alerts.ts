import "server-only";
import { withUser } from "../db";
import type { Viewer } from "../auth/viewer";

/** What an office person gets alerts for, and how many of their devices have alerts on. */
export async function getAlertSettings(viewer: Viewer) {
  return withUser(viewer.id, async (tx) => {
    const { rows: [r] } = await tx.query<{ all_jobs: boolean; devices: number; last_week: number }>(
      `select coalesce(p.alerts_all_jobs, p.role = 'admin') as all_jobs,
              (select count(*)::int from push_subscriptions s where s.user_id = p.id) as devices,
              (select count(*)::int from notifications n where n.user_id = p.id and n.created_at > now() - interval '7 days') as last_week
         from profiles p where p.id = $1`, [viewer.id]);
    return r;
  });
}

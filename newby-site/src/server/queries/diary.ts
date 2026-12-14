import "server-only";
import { withUser } from "../db";
import type { Viewer } from "../auth/viewer";

export interface DiaryEntry {
  id: string; job_id: string; company_id: string; company_name: string; diary_date: string;
  work_done: string; on_site: string | null; held_up: string | null;
  created_by_name: string | null; updated_by_name: string | null; created_at: string; updated_at: string;
}

const cols = `d.id, d.job_id, d.company_id, c.name as company_name, d.diary_date::text, d.work_done, d.on_site, d.held_up,
  d.created_by_name, d.updated_by_name, d.created_at, d.updated_at
  from site_diaries d join companies c on c.id = d.company_id`;

/** A job's diary, newest first. RLS: the office sees every gang's; others only their own company's. */
export async function listDiary(viewer: Viewer, jobId: string, limit = 120): Promise<DiaryEntry[]> {
  return withUser(viewer.id, async (tx) =>
    (await tx.query<DiaryEntry>(`select ${cols} where d.job_id = $1 order by d.diary_date desc, c.name limit $2`, [jobId, limit])).rows,
  );
}

/** The viewer's own gang's entry for one day, if written. */
export async function myDiaryDay(viewer: Viewer, jobId: string, date: string): Promise<DiaryEntry | null> {
  return withUser(viewer.id, async (tx) =>
    (await tx.query<DiaryEntry>(`select ${cols} where d.job_id = $1 and d.diary_date = $2 and d.company_id = $3`, [jobId, date, viewer.companyId])).rows[0] ?? null,
  );
}

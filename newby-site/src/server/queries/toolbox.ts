import "server-only";
import { withUser } from "../db";
import type { Viewer } from "../auth/viewer";

export interface ToolboxTalk { id: string; number: number | null; title: string; category: string; body: string; active: boolean; updated_at: string }
export interface ToolboxSession {
  id: string; talk_id: string | null; job_id: string; company_id: string | null; company_name: string | null; mode: "in_person" | "sent";
  title: string; body: string; site_note: string | null; custom: boolean; given_by: string | null; given_by_name: string | null;
  given_on: string; created_at: string; signed: number;
}
export interface ToolboxSignature { id: string; user_id: string | null; name: string; company_name: string | null; signed_at: string; recorded_by: string | null }
export interface ToolboxPerson { user_id: string; full_name: string; company_name: string; signed: boolean }

/** The library, in order: category, then number, then title. Hidden talks only for the office. */
export async function listTalks(viewer: Viewer): Promise<ToolboxTalk[]> {
  return withUser(viewer.id, async (tx) => (await tx.query<ToolboxTalk>(
    "select id, number, title, category, body, active, updated_at from toolbox_talks order by active desc, category, number nulls last, title")).rows);
}

export async function getTalk(viewer: Viewer, id: string): Promise<ToolboxTalk | null> {
  return withUser(viewer.id, async (tx) => (await tx.query<ToolboxTalk>(
    "select id, number, title, category, body, active, updated_at from toolbox_talks where id = $1", [id])).rows[0] ?? null);
}

const sessionCols = `t.id, t.talk_id, t.job_id, t.company_id, c.name as company_name, t.mode, t.title, t.body, t.site_note, t.custom,
  t.given_by, t.given_by_name, t.given_on::text, t.created_at,
  (select count(*)::int from toolbox_signatures s where s.session_id = t.id) as signed
  from toolbox_sessions t left join companies c on c.id = t.company_id`;

/** Talks given on a job that the viewer can see, newest first. */
export async function listJobSessions(viewer: Viewer, jobId: string, limit = 100): Promise<ToolboxSession[]> {
  return withUser(viewer.id, async (tx) => (await tx.query<ToolboxSession>(
    `select ${sessionCols} where t.job_id = $1 order by t.given_on desc, t.created_at desc limit $2`, [jobId, limit])).rows);
}

/** Talks sent out to the viewer on this job (or every job) that they haven't signed yet. */
export async function talksToSign(viewer: Viewer, jobId?: string): Promise<ToolboxSession[]> {
  if (viewer.isStaff) return [];
  return withUser(viewer.id, async (tx) => (await tx.query<ToolboxSession>(
    `select ${sessionCols}
     where t.mode = 'sent' and ($1::uuid is null or t.job_id = $1) and t.given_on > current_date - 60
       and not exists (select 1 from toolbox_signatures s where s.session_id = t.id and s.user_id = auth.uid())
       and exists (select 1 from toolbox_people(t.id) p where p.user_id = auth.uid())
     order by t.created_at desc`, [jobId ?? null])).rows);
}

export async function getSession(viewer: Viewer, id: string): Promise<{
  session: ToolboxSession; job: { job_number: string; name: string; site_address: string | null };
  signatures: ToolboxSignature[]; people: ToolboxPerson[];
} | null> {
  return withUser(viewer.id, async (tx) => {
    const session = (await tx.query<ToolboxSession>(`select ${sessionCols} where t.id = $1`, [id])).rows[0];
    if (!session) return null;
    const job = (await tx.query<{ job_number: string; name: string; site_address: string | null }>(
      "select job_number, name, site_address from jobs where id = $1", [session.job_id])).rows[0];
    const signatures = (await tx.query<ToolboxSignature>(
      "select id, user_id, name, company_name, signed_at, recorded_by from toolbox_signatures where session_id = $1 order by signed_at, name", [id])).rows;
    const people = (await tx.query<ToolboxPerson>("select * from toolbox_people($1)", [id])).rows;
    return { session, job, signatures, people };
  });
}

export interface ToolboxJobWeek { job_id: string; job_number: string; name: string; this_week: number; last_given: string | null; last_title: string | null }

/** Each live job: how many talks this week (Monday on) and the last one given. Office only. */
export async function toolboxByJob(viewer: Viewer, monday: string): Promise<ToolboxJobWeek[]> {
  return withUser(viewer.id, async (tx) => (await tx.query<ToolboxJobWeek>(
    `select j.id as job_id, j.job_number, j.name,
            (select count(*)::int from toolbox_sessions t where t.job_id = j.id and t.given_on >= $1::date) as this_week,
            (select max(t.given_on)::text from toolbox_sessions t where t.job_id = j.id) as last_given,
            (select t.title from toolbox_sessions t where t.job_id = j.id order by t.given_on desc, t.created_at desc limit 1) as last_title
     from jobs j where j.status = 'live' order by j.job_number`, [monday])).rows);
}

/** Talks given on a job in a date range (for the weekly report). */
export async function sessionsBetween(viewer: Viewer, jobId: string, from: string, to: string): Promise<ToolboxSession[]> {
  return withUser(viewer.id, async (tx) => (await tx.query<ToolboxSession>(
    `select ${sessionCols} where t.job_id = $1 and t.given_on between $2::date and $3::date order by t.given_on, t.created_at`, [jobId, from, to])).rows);
}

/** Companies with people on a job (for "who is it for" when the office sends a talk). */
export async function jobCompanies(viewer: Viewer, jobId: string): Promise<{ id: string; name: string }[]> {
  return withUser(viewer.id, async (tx) => (await tx.query<{ id: string; name: string }>(
    `select distinct c.id, c.name from job_assignments a join profiles p on p.id = a.user_id join companies c on c.id = p.company_id
     where a.job_id = $1 and a.revoked_at is null and p.active and p.role in ('operative', 'manager')
     order by c.name`, [jobId])).rows);
}

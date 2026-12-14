import { randomUUID } from "node:crypto";
import type { Driver } from "../db/types";
import type { CreateAuthUser } from "./seed";

/**
 * Real use (MSW_LIVE=1).  The first start wipes everything the demo put in —
 * jobs, companies, people, files, alerts — and leaves just Newby Decking Services Ltd and one
 * administrator.  It runs once: after that, nothing is ever seeded or wiped.
 */
export async function setupLive(
  driver: Driver, createAuthUser: CreateAuthUser, admin: { email: string; name: string; password: string },
): Promise<"setup" | "current"> {
  await driver.query("create table if not exists local_auth.meta (key text primary key, value text not null)");
  const [done] = (await driver.query<{ value: string }>("select value from local_auth.meta where key = 'live_setup'")).rows;
  if (done) return "current";

  // Every app table, plus sign-ins and stored files. Migration history is kept.
  const tables = (await driver.query<{ t: string }>(
    "select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname = 'public'",
  )).rows.map((r) => r.t);
  const authTables = ["auth.users", "local_auth.credentials", "local_auth.sessions", "local_auth.files"];
  const existing = (await driver.query<{ t: string }>(
    "select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname in ('auth', 'local_auth') and tablename in ('users', 'credentials', 'sessions', 'files')",
  )).rows.map((r) => r.t);
  const wipe = [...tables, ...authTables.filter((t) => existing.includes(t))];
  if (wipe.length) await driver.query(`truncate ${wipe.join(", ")} cascade`);
  await driver.query("delete from local_auth.meta where key = 'demo_seed'");

  const companyId = randomUUID();
  await driver.query(
    `insert into public.companies (id, name, is_msw, trade, contact_name, contact_phone)
     values ($1, 'Newby Decking Services Ltd', true, 'Safety netting, metal decking, stud welding, net repairs', 'Newby Office', '07802 410829')`,
    [companyId],
  );
  const id = await createAuthUser({ id: randomUUID(), email: admin.email.toLowerCase(), password: admin.password });
  await driver.query(
    `insert into public.profiles (id, company_id, full_name, email, job_title, role, invited_at)
     values ($1, $2, $3, $4, 'Contracts Manager', 'admin', now())`,
    [id, companyId, admin.name, admin.email.toLowerCase()],
  );
  await driver.query("insert into local_auth.meta (key, value) values ('live_setup', $1)", [new Date().toISOString()]);
  return "setup";
}

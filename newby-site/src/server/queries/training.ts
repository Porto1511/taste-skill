import "server-only";
import type { Viewer } from "../auth/viewer";
import { withUser } from "../db";

export type MatrixPerson = { id: string; full_name: string; job_title: string | null; company_id: string; company_name: string };
export type MatrixCard = { user_id: string; card_type: string; expires_on: string | null; card_number: string | null };

/** Everyone on site (operatives and managers) and their cards, for the training matrix. RLS limits what's seen. */
export async function trainingMatrix(viewer: Viewer, companyId: string | null) {
  return withUser(viewer.id, async (tx) => {
    const people = (await tx.query<MatrixPerson>(
      `select p.id, p.full_name, p.job_title, p.company_id, c.name as company_name
       from profiles p join companies c on c.id = p.company_id
       where p.active and p.role in ('operative', 'manager') and ($1::uuid is null or p.company_id = $1)
       order by c.is_msw desc, c.name, p.full_name`, [companyId])).rows;
    // Latest card of each type per person (a renewed card replaces the old one).
    const cards = (await tx.query<MatrixCard>(
      `select distinct on (user_id, card_type) user_id, card_type, to_char(expires_on, 'YYYY-MM-DD') as expires_on, card_number
       from operative_cards where user_id = any($1::uuid[])
       order by user_id, card_type, expires_on desc nulls first, created_at desc`, [people.map((p) => p.id)])).rows;
    const companies = (await tx.query<{ id: string; name: string }>(
      `select c.id, c.name from companies c where exists (select 1 from profiles p where p.company_id = c.id and p.active and p.role in ('operative', 'manager'))
       order by c.is_msw desc, c.name`)).rows;
    return { people, cards, companies };
  });
}

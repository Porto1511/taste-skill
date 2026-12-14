/** Toolbox talks: the library, giving a talk in person, sending one out, and who sees which signatures. */
import { beforeAll, describe, expect, it } from "vitest";
import type { Driver } from "@/server/db/types";
import { asUser, createSeededDb, ids, system } from "./support/db";

let db: Driver;
beforeAll(async () => { ({ driver: db } = await createSeededDb()); });

const companyOf = async (key: string) =>
  (await system(db)<{ company_id: string }>("select company_id from profiles where id = $1", [ids.user(key)]))[0].company_id;
const sig = (s: string) => `toolbox/${s}/${crypto.randomUUID()}.png`;

describe("toolbox talks", () => {
  it("everyone can read the 25 starting talks; only the office can add or change them", async () => {
    expect(await asUser(db, "john").query("select id from toolbox_talks")).toHaveLength(25);
    await expect(asUser(db, "john").query("insert into toolbox_talks (title, category, body) values ('My talk', 'General site', 'Some words that are long enough')")).rejects.toBeTruthy();
    await asUser(db, "claire").query("insert into toolbox_talks (title, category, body) values ('Office talk', 'General site', 'Some words that are long enough')");
    expect(await asUser(db, "john").query("select id from toolbox_talks")).toHaveLength(26);
  });

  it("a lad gives a talk in person: it's for his own gang, he passes his phone round, and another company never sees it", async () => {
    await asUser(db, "john").query(
      "insert into toolbox_sessions (job_id, mode, title, body, custom) values ($1, 'in_person', 'Crane lifts over the car park', 'Keep out of the car park while the crane is lifting.', true)",
      [ids.job("bm")]);
    const [session] = await system(db)<{ id: string; company_id: string }>("select id, company_id from toolbox_sessions where title = 'Crane lifts over the car park'");
    expect(session.company_id).toBe(await companyOf("john"));
    // John signs, Mark signs on John's phone, and a typed name (no login).
    await asUser(db, "john").query("insert into toolbox_signatures (session_id, user_id, name, signature_path) values ($1, auth.uid(), '-', $2)", [session.id, sig(session.id)]);
    await asUser(db, "john").query("insert into toolbox_signatures (session_id, user_id, name, signature_path) values ($1, $2, '-', $3)", [session.id, ids.user("mark"), sig(session.id)]);
    await asUser(db, "john").query("insert into toolbox_signatures (session_id, user_id, name, signature_path) values ($1, null, 'Agency Lad', $2)", [session.id, sig(session.id)]);
    // He can't sign for a lad from another company, or one who isn't on the job.
    await expect(asUser(db, "john").query("insert into toolbox_signatures (session_id, user_id, name, signature_path) values ($1, $2, '-', $3)", [session.id, ids.user("paul"), sig(session.id)])).rejects.toBeTruthy();
    await expect(asUser(db, "john").query("insert into toolbox_signatures (session_id, user_id, name, signature_path) values ($1, $2, '-', $3)", [session.id, ids.user("liam"), sig(session.id)])).rejects.toBeTruthy();
    const names = (await asUser(db, "mark").query<{ name: string }>("select name from toolbox_signatures where session_id = $1 order by name", [session.id])).map((r) => r.name);
    expect(names).toEqual(["Agency Lad", "John Smith", "Mark Jones"]);
    // SOS (same job, other company) sees neither the talk nor the names.
    expect(await asUser(db, "liam").query("select id from toolbox_sessions where id = $1", [session.id])).toHaveLength(0);
    expect(await asUser(db, "liam").query("select id from toolbox_signatures where session_id = $1", [session.id])).toHaveLength(0);
    // The office sees it all.
    expect(await asUser(db, "claire").query("select id from toolbox_signatures where session_id = $1", [session.id])).toHaveLength(3);
  });

  it("only the office or a company's manager can send a talk out; everyone it's for gets an alert and signs on their own phone", async () => {
    await expect(asUser(db, "john").query("insert into toolbox_sessions (job_id, mode, title, body) values ($1, 'sent', 'Ladders', 'Ladders are for short jobs only.')", [ids.job("bm")])).rejects.toBeTruthy();
    await asUser(db, "claire").query("insert into toolbox_sessions (job_id, company_id, mode, title, body) values ($1, null, 'sent', 'Scaffolds', 'Only use a tagged scaffold.')", [ids.job("bm")]);
    const [session] = await system(db)<{ id: string }>("select id from toolbox_sessions where title = 'Scaffolds'");
    const alerts = await system(db)<{ user_id: string }>("select user_id from notifications where kind = 'toolbox.sent' and href like '%' || $1", [session.id]);
    const who = alerts.map((a) => a.user_id);
    expect(who).toContain(ids.user("john"));
    expect(who).toContain(ids.user("liam"));
    expect(who).not.toContain(ids.user("claire"));
    // Liam signs on his own phone; he can't sign for John; it isn't a pass-round talk.
    await asUser(db, "liam").query("insert into toolbox_signatures (session_id, user_id, name, signature_path) values ($1, auth.uid(), '-', $2)", [session.id, sig(session.id)]);
    await expect(asUser(db, "liam").query("insert into toolbox_signatures (session_id, user_id, name, signature_path) values ($1, $2, '-', $3)", [session.id, ids.user("john"), sig(session.id)])).rejects.toBeTruthy();
    // Who it's for: the office sees everyone; Liam only his own company.
    const office = await asUser(db, "claire").query<{ full_name: string; signed: boolean }>("select * from toolbox_people($1)", [session.id]);
    expect(office.find((p) => p.full_name === "Liam Turner")?.signed).toBe(true);
    expect(office.find((p) => p.full_name === "John Smith")?.signed).toBe(false);
    const liams = await asUser(db, "liam").query<{ company_name: string }>("select * from toolbox_people($1)", [session.id]);
    expect(new Set(liams.map((p) => p.company_name)).size).toBe(1);
    // John sees the talk but not Liam's signature.
    expect(await asUser(db, "john").query("select id from toolbox_signatures where session_id = $1", [session.id])).toHaveLength(0);
  });

  it("a company's manager can send a talk to their own gang only", async () => {
    await asUser(db, "dave").query("insert into toolbox_sessions (job_id, mode, title, body) values ($1, 'sent', 'Housekeeping', 'Clear as you go, every day.')", [ids.job("bm")]);
    const [s] = await system(db)<{ company_id: string }>("select company_id from toolbox_sessions where title = 'Housekeeping'");
    expect(s.company_id).toBe(await companyOf("dave"));
    expect(await asUser(db, "liam").query("select id from toolbox_sessions where title = 'Housekeeping'")).toHaveLength(0);
  });
});

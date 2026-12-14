/** Real use: the first start wipes the demo and leaves Newby Decking Services Ltd and one administrator, once only. */
import { beforeAll, describe, expect, it } from "vitest";
import type { Driver } from "@/server/db/types";
import { setupLive } from "@/server/seed/live";
import { localAuthUserFactory } from "@/server/seed/local-auth";
import { checkLocalPassword } from "@/server/auth/local";
import { setDriverForTesting } from "@/server/db";
import { createSeededDb, system } from "./support/db";

let db: Driver;
beforeAll(async () => { ({ driver: db } = await createSeededDb()); setDriverForTesting(db); });
const admin = { email: "Damian.Pendleton@mswukltd.com", name: "Billy Newby", password: "Clean-Start-2026!" };
const count = async (t: string) => (await system(db)<{ n: number }>(`select count(*)::int as n from ${t}`))[0].n;

describe("real-use clean start", () => {
  it("wipes every demo job, company, person, record and file", async () => {
    expect(await count("public.jobs")).toBeGreaterThan(0);
    expect(await setupLive(db, localAuthUserFactory(db), admin)).toBe("setup");
    for (const t of ["public.jobs", "public.documents", "public.reports", "public.handovers", "public.dayworks", "public.variations",
      "public.operative_cards", "public.subcontractor_invoices", "public.notifications", "public.job_companies", "local_auth.files"]) {
      expect(await count(t), t).toBe(0);
    }
    const companies = await system(db)<{ name: string; is_msw: boolean }>("select name, is_msw from companies");
    expect(companies).toEqual([{ name: "Newby Decking Services Ltd", is_msw: true }]);
    const people = await system(db)<{ email: string; role: string; full_name: string }>("select email, role::text, full_name from profiles");
    expect(people).toEqual([{ email: "damian.pendleton@mswukltd.com", role: "admin", full_name: "Billy Newby" }]);
    expect(await count("auth.users")).toBe(1);
    // Only the set-up itself is in the history (the company and the administrator being created).
    expect(await count("public.activity_log")).toBeLessThanOrEqual(2);
  });

  it("the administrator can sign in with the set password; the old demo password doesn't work", async () => {
    const [{ id }] = await system(db)<{ id: string }>("select id from profiles");
    expect(await checkLocalPassword(id, "Clean-Start-2026!")).toBe(true);
    expect(await checkLocalPassword(id, "SiteDemo!2026")).toBe(false);
  });

  it("runs once: anything added afterwards is never wiped", async () => {
    await system(db)("insert into companies (name) values ('Real Subcontractor Ltd')");
    expect(await setupLive(db, localAuthUserFactory(db), { ...admin, password: "Something-Else-99" })).toBe("current");
    expect(await count("public.companies")).toBe(2);
    const [{ id }] = await system(db)<{ id: string }>("select id from profiles");
    expect(await checkLocalPassword(id, "Clean-Start-2026!")).toBe(true);
  });
});

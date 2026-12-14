/** Phone alerts, the timesheet alert and the site diary. */
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Driver } from "@/server/db/types";
import { setDriverForTesting } from "@/server/db";
import { asUser, createSeededDb, ids, system } from "./support/db";

// Test-only keys (not used anywhere real). Set before the app reads its settings.
vi.hoisted(() => {
  process.env.MSW_VAPID_PUBLIC_KEY = "BGwARBB9-W91IFCCpISZlKrUR40W42kg5Trc6XBLqPLaS8GckMdIxXD0kyaMTdaPPfY7hrpVS91Ul-RnX_sTE48";
  process.env.MSW_VAPID_PRIVATE_KEY = "OsHO0bVir7xMUHOYqYx491N6C0rvKUP-ND7CcY5tX0M";
});

const sent: { endpoint: string; payload: string }[] = [];
vi.mock("web-push", async (orig) => {
  const real = (await orig()) as { default: typeof import("web-push") };
  return {
    default: {
      ...real.default,
      setVapidDetails: () => {},
      sendNotification: vi.fn(async (sub: { endpoint: string }, payload: string) => {
        if (sub.endpoint.includes("gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
        sent.push({ endpoint: sub.endpoint, payload });
        return { statusCode: 201 };
      }),
    },
  };
});

let db: Driver;
beforeAll(async () => {
  ({ driver: db } = await createSeededDb());
  setDriverForTesting(db);
});

describe("phone notifications", () => {
  it("only ever see and manage your own devices", async () => {
    await asUser(db, "claire").query("insert into push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), 'https://push.example/claire', 'BAAAAAAAAAAA', 'AAAAAAAAAA')");
    expect(await asUser(db, "john").query("select * from push_subscriptions")).toHaveLength(0);
    await expect(asUser(db, "john").query("insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.example/x', 'BAAAAAAAAAAA', 'AAAAAAAAAA')", [ids.user("claire")]))
      .rejects.toBeTruthy();
  });

  it("each new alert is sent once to that person's devices; dead devices are removed", async () => {
    // config reads env at import, so load push after keys are set
    const { flushPush } = await import("@/server/push");
    await system(db)("update notifications set pushed_at = now() where pushed_at is null");
    await asUser(db, "claire").query("insert into push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), 'https://push.example/gone', 'BAAAAAAAAAAA', 'AAAAAAAAAA')");
    // John reports an issue: the office is alerted.
    await asUser(db, "john").query(
      "insert into reports (job_id, area_id, kind, category, priority, title, status, author_id, author_name, author_company_id, author_company_name) values ($1, $2, 'issue', 'materials', 'normal', 'Bundle 12 dented', 'open', auth.uid(), '-', $3, '-')",
      [ids.job("bm"), ids.area("bm", "l1"), (await system(db)<{ company_id: string }>("select company_id from profiles where id = $1", [ids.user("john")]))[0].company_id]);
    const n = await flushPush();
    expect(n).toBeGreaterThan(0);
    const mine = sent.filter((s) => s.endpoint === "https://push.example/claire");
    expect(mine.map((s) => JSON.parse(s.payload).title).join(" ")).toMatch(/Bundle 12 dented|Newby-2611/);
    expect(JSON.parse(mine[0].payload).url).toMatch(/^\//);
    expect(await system(db)("select * from push_subscriptions where endpoint = 'https://push.example/gone'")).toHaveLength(0);
    // Sending again sends nothing new.
    const before = sent.length;
    await flushPush();
    expect(sent.length).toBe(before);
  });
});

describe("who gets office alerts", () => {
  const recipients = async (job: string) =>
    (await system(db)<{ id: string }>("select app.office_recipients($1, false) as id", [ids.job(job)])).map((r) => r.id);

  it("the administrator hears about every job, even one someone else manages; office staff only their own", async () => {
    const r = await recipients("northgate"); // Richard is the contracts manager here
    expect(r).toContain(ids.user("claire"));   // admin: every job
    expect(r).toContain(ids.user("richard"));  // the job's contracts manager
    expect(r).not.toContain(ids.user("sam"));  // office, not his job
  });

  it("each office person chooses: every job, or only the jobs they manage", async () => {
    await asUser(db, "sam").query("select public.set_my_alert_scope(true)");
    expect(await recipients("northgate")).toContain(ids.user("sam"));
    await asUser(db, "claire").query("select public.set_my_alert_scope(false)");
    expect(await recipients("northgate")).not.toContain(ids.user("claire"));
    // Nobody can change it for anyone else, and site people can't use it.
    await asUser(db, "john").query("select public.set_my_alert_scope(true)");
    expect((await system(db)<{ a: boolean | null }>("select alerts_all_jobs a from profiles where id = $1", [ids.user("john")]))[0].a).toBeNull();
    await asUser(db, "claire").query("select public.set_my_alert_scope(true)");
  });
});

describe("timesheet alert", () => {
  it("the administrator is told once when a lad's day comes in", async () => {
    const day = new Date().toISOString().slice(0, 10);
    const count = async () => (await system(db)<{ n: number }>("select count(*)::int n from notifications where kind = 'timesheet.in' and user_id = $1", [ids.user("claire")]))[0].n;
    const before = await count();
    const add = () => asUser(db, "gareth").query(
      "insert into timesheets (job_id, travel_mode, travel_out_start, travel_out_end, travel_back_start, travel_back_end, work_done, user_id, work_date) values ($1, 'driver', '06:00', '07:00', '15:00', '16:00', '{netting}', auth.uid(), $2)",
      [ids.job("bm"), day]);
    await add();
    expect(await count()).toBe(before + 1);
    await add(); // a second job the same day
    expect(await count()).toBe(before + 1);
  });
});

describe("site diary", () => {
  const today = new Date().toISOString().slice(0, 10);
  it("one entry per job per day for the gang; anyone in the gang on the job can change it", async () => {
    await asUser(db, "john").query(
      "insert into site_diaries (job_id, company_id, diary_date, work_done, on_site) values ($1, (select company_id from profiles where id = auth.uid()), $2, 'Nets Level 1 grids A-D', 'John, Mark')",
      [ids.job("bm"), today]);
    await expect(asUser(db, "john").query(
      "insert into site_diaries (job_id, company_id, diary_date, work_done) values ($1, (select company_id from profiles where id = auth.uid()), $2, 'again')",
      [ids.job("bm"), today])).rejects.toBeTruthy();
    await asUser(db, "mark").query("update site_diaries set work_done = 'Nets Level 1 grids A-F' where job_id = $1 and diary_date = $2", [ids.job("bm"), today]);
    const [row] = await system(db)<{ work_done: string; updated_by_name: string; created_by_name: string }>(
      "select work_done, updated_by_name, created_by_name from site_diaries where job_id = $1 and diary_date = $2", [ids.job("bm"), today]);
    expect(row).toEqual({ work_done: "Nets Level 1 grids A-F", updated_by_name: "Mark Jones", created_by_name: "John Smith" });
  });

  it("seen by the office and the same company — never by another company on the job", async () => {
    const sees = async (k: string) => (await asUser(db, k).query("select id from site_diaries where job_id = $1", [ids.job("bm")])).length;
    expect(await sees("claire")).toBe(1);
    expect(await sees("dave")).toBe(1);
    expect(await sees("mark")).toBe(1);
    expect(await sees("liam")).toBe(0);
    expect(await sees("sarah")).toBe(0);
    await asUser(db, "liam").query("update site_diaries set work_done = 'hacked' where job_id = $1", [ids.job("bm")]);
    const [row] = await system(db)<{ work_done: string }>("select work_done from site_diaries where job_id = $1", [ids.job("bm")]);
    expect(row.work_done).toBe("Nets Level 1 grids A-F");
  });

  it("someone not on the job can't write one; the office is told about each new day", async () => {
    await expect(asUser(db, "paul").query(
      "insert into site_diaries (job_id, company_id, diary_date, work_done) values ($1, (select company_id from profiles where id = auth.uid()), $2, 'x')",
      [ids.job("bm"), today])).rejects.toBeTruthy();
    const alerts = await system(db)<{ n: number }>("select count(*)::int n from notifications where kind = 'diary.written'");
    expect(alerts[0].n).toBeGreaterThan(0);
  });
});

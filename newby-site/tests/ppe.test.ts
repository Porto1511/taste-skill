/** PPE issue: the office issues, the person gets an alert and signs, and who sees what. */
import { beforeAll, describe, expect, it } from "vitest";
import type { Driver } from "@/server/db/types";
import { asUser, createSeededDb, ids, system } from "./support/db";
import { runAsUser } from "@/server/db/session";

let db: Driver;
beforeAll(async () => { ({ driver: db } = await createSeededDb()); });

const sig = (issue: string) => `ppe/${issue}/${crypto.randomUUID()}.png`;
/** Issue + items in one transaction, as the app does. */
const issue = (who: string, to: string, items: [string, string | null, number][]) =>
  runAsUser(db, ids.user(who), async (tx) => {
    const id = crypto.randomUUID();
    await tx.query("insert into ppe_issues (id, user_id, note) values ($1, $2, 'Left in the van')", [id, ids.user(to)]);
    for (const [n, [item, size, qty]] of items.entries()) {
      await tx.query("insert into ppe_issue_items (issue_id, item, size, quantity, sort_order) values ($1, $2, $3, $4, $5)", [id, item, size, qty, n]);
    }
    return [{ id }];
  });

describe("PPE issue", () => {
  it("only the office can issue PPE", async () => {
    await expect(issue("john", "mark", [["Gloves", "L", 2]])).rejects.toBeTruthy();
    await expect(issue("dave", "john", [["Gloves", "L", 2]])).rejects.toBeTruthy();
  });

  it("the person gets an alert listing the items, signs on their own phone, and the issuer hears about it", async () => {
    const [{ id }] = await issue("claire", "gareth", [["Gloves", "L", 2], ["Hard hat", null, 1]]);
    const [alert] = await system(db)<{ title: string; body: string; href: string }>(
      "select title, body, href from notifications where user_id = $1 and kind = 'ppe.issued' and href = $2", [ids.user("gareth"), `/ppe/${id}`]);
    expect(alert.title).toBe("PPE to sign for");
    expect(alert.body).toContain("2 x Gloves (L), 1 x Hard hat");
    expect(alert.href).toBe(`/ppe/${id}`);

    // Nobody else can sign for him, not even the office.
    await expect(asUser(db, "claire").query("select public.sign_ppe_issue($1, $2)", [id, sig(id)])).rejects.toThrow(/own PPE/);
    await expect(asUser(db, "luke").query("select public.sign_ppe_issue($1, $2)", [id, sig(id)])).rejects.toThrow(/own PPE/);

    await asUser(db, "gareth").query("select public.sign_ppe_issue($1, $2)", [id, sig(id)]);
    const [row] = await system(db)<{ status: string; signed_at: string | null }>("select status, signed_at from ppe_issues where id = $1", [id]);
    expect(row.status).toBe("signed");
    expect(row.signed_at).not.toBeNull();
    // Only once, and it can't be cancelled afterwards.
    await expect(asUser(db, "gareth").query("select public.sign_ppe_issue($1, $2)", [id, sig(id)])).rejects.toThrow(/Already/);
    await expect(asUser(db, "claire").query("select public.cancel_ppe_issue($1)", [id])).rejects.toThrow(/Already/);
    expect(await system(db)("select 1 from notifications where user_id = $1 and kind = 'ppe.signed'", [ids.user("claire")])).toHaveLength(1);
  });

  it("a person sees their own; a manager sees their own people's; other companies see nothing", async () => {
    const [{ id }] = await issue("claire", "john", [["Hi-vis vest", "XL", 1]]);
    expect(await asUser(db, "john").query("select id from ppe_issues where id = $1", [id])).toHaveLength(1);
    expect(await asUser(db, "john").query("select item from ppe_issue_items where issue_id = $1", [id])).toHaveLength(1);
    expect(await asUser(db, "dave").query("select id from ppe_issues where id = $1", [id])).toHaveLength(1);
    expect(await asUser(db, "mark").query("select id from ppe_issues where id = $1", [id])).toHaveLength(0);
    expect(await asUser(db, "liam").query("select id from ppe_issues where id = $1", [id])).toHaveLength(0);
    expect(await asUser(db, "sarah").query("select item from ppe_issue_items where issue_id = $1", [id])).toHaveLength(0);
  });

  it("the office can cancel one that hasn't been signed; a lad can't", async () => {
    const [{ id }] = await issue("claire", "luke", [["Harness", null, 1]]);
    await expect(asUser(db, "luke").query("select public.cancel_ppe_issue($1)", [id])).rejects.toBeTruthy();
    await asUser(db, "sam").query("select public.cancel_ppe_issue($1)", [id]);
    await expect(asUser(db, "luke").query("select public.sign_ppe_issue($1, $2)", [id, sig(id)])).rejects.toThrow(/Already/);
  });

  it("nobody can change or delete a record directly", async () => {
    const [{ id }] = await issue("claire", "gareth", [["Ear defenders", null, 1]]);
    await asUser(db, "claire").query("update ppe_issues set status = 'signed' where id = $1", [id]).catch(() => {});
    await asUser(db, "claire").query("delete from ppe_issues where id = $1", [id]).catch(() => {});
    const [row] = await system(db)<{ status: string }>("select status from ppe_issues where id = $1", [id]);
    expect(row.status).toBe("awaiting");
  });
});

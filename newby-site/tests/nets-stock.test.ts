/** Nets register and yard stock: who can do what, history, alerts and counts. */
import { beforeAll, describe, expect, it } from "vitest";
import type { Driver } from "@/server/db/types";
import { asUser, createSeededDb, ids, system } from "./support/db";
import { readTable } from "@/server/xlsx";
import { cleanScanCode, sizeFromModel } from "@/lib/nets";
import { zipSync, strToU8 } from "fflate";

let db: Driver;
beforeAll(async () => { ({ driver: db } = await createSeededDb()); });

const net = async (code: string) =>
  (await system(db)<{ id: string; status: string; job_id: string | null; last_inspection: string | null }>(
    "select id, status, job_id, last_inspection from nets where scan_code = $1", [code]))[0];
const newNet = async (code: string) => {
  await asUser(db, "claire").query("insert into nets (scan_code, serial, size) values ($1, $2, '6x15')", [code, `S${code}`]);
  return net(code);
};
const item = async (name: string) =>
  (await system(db)<{ id: string; on_hand: number }>("select id, on_hand from stock_items where name = $1", [name]))[0];

describe("nets", () => {
  it("only the office adds nets; everyone at Newby can see them, other firms can't", async () => {
    await expect(asUser(db, "gareth").query("insert into nets (scan_code) values ('111')")).rejects.toBeTruthy();
    const n = await newNet("700000001");
    expect(await asUser(db, "gareth").query("select id from nets where id = $1", [n.id])).toHaveLength(1);
    expect(await asUser(db, "john").query("select id from nets where id = $1", [n.id])).toHaveLength(0); // Derby Decking
    // Tag numbers are unique.
    await expect(asUser(db, "claire").query("insert into nets (scan_code) values (' 700000001 ')")).rejects.toBeTruthy();
  });

  it("a lad puts a net on his own job and back to the yard; not on a job he isn't on; it's all in the history", async () => {
    const n = await newNet("700000002");
    expect((await asUser(db, "gareth").query<{ r: string }>("select public.move_net($1, $2) as r", [n.id, ids.job("bm")]))[0].r).toBe("moved");
    expect((await net("700000002")).job_id).toBe(ids.job("bm"));
    expect((await asUser(db, "gareth").query<{ r: string }>("select public.move_net($1, $2) as r", [n.id, ids.job("bm")]))[0].r).toBe("already");
    await expect(asUser(db, "gareth").query("select public.move_net($1, $2)", [n.id, ids.job("riverside")])).rejects.toThrow(/jobs you're on/);
    await expect(asUser(db, "john").query("select public.move_net($1, $2)", [n.id, null])).rejects.toThrow(/Only Newby/);
    await asUser(db, "luke").query("select public.move_net($1, null)", [n.id]); // anyone at Newby can bring it back
    expect((await net("700000002")).status).toBe("yard");
    const events = await system(db)<{ kind: string; by_name: string; job_label: string | null }>(
      "select kind, by_name, job_label from net_events where net_id = $1 order by at", [n.id]);
    expect(events.map((e) => e.kind)).toEqual(["to_job", "to_yard"]);
    expect(events[0].by_name).toBe("Gareth Evans");
    expect(events[0].job_label).toContain("British Museum");
  });

  it("a failed inspection takes the net out of use and tells the office; it can't then go to a job", async () => {
    const n = await newNet("700000003");
    await asUser(db, "gareth").query("select public.move_net($1, $2)", [n.id, ids.job("bm")]);
    await expect(asUser(db, "gareth").query("select public.inspect_net($1, 'fail', '')", [n.id])).rejects.toThrow(/what's wrong/);
    await asUser(db, "gareth").query("select public.inspect_net($1, 'fail', 'Torn border rope')", [n.id]);
    const after = await net("700000003");
    expect(after.status).toBe("quarantine");
    expect(after.job_id).toBeNull();
    expect(after.last_inspection).toBe("fail");
    const alerts = await system(db)<{ body: string }>("select body from notifications where user_id = $1 and kind = 'net.failed' and href = $2",
      [ids.user("claire"), `/office/nets/${n.id}`]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].body).toContain("Torn border rope");
    await expect(asUser(db, "gareth").query("select public.move_net($1, $2)", [n.id, ids.job("bm")])).rejects.toThrow(/quarantine/);
  });
});

describe("yard stock", () => {
  it("a lad's takings come off the count, against the job; the office is told once when it runs low", async () => {
    await asUser(db, "claire").query("insert into stock_items (name, unit, on_hand, low_at) values ('Test screws', 'box', 10, 4)");
    const s = await item("Test screws");
    await asUser(db, "gareth").query("select public.take_stock($1::jsonb, $2, 'L2 deck')", [JSON.stringify([{ item: s.id, qty: 5 }]), ids.job("bm")]);
    expect((await item("Test screws")).on_hand).toBe(5);
    const lowAlerts = () => system(db)("select 1 from notifications where user_id = $1 and kind = 'stock.low' and title = 'Low stock: Test screws'", [ids.user("claire")]);
    expect(await lowAlerts()).toHaveLength(0);
    await asUser(db, "gareth").query("select public.take_stock($1::jsonb, $2)", [JSON.stringify([{ item: s.id, qty: 2 }]), ids.job("bm")]);
    expect((await item("Test screws")).on_hand).toBe(3);
    expect(await lowAlerts()).toHaveLength(1);
    await asUser(db, "gareth").query("select public.take_stock($1::jsonb, $2)", [JSON.stringify([{ item: s.id, qty: 1 }]), ids.job("bm")]);
    expect(await lowAlerts()).toHaveLength(1); // not again while it stays low
    const [move] = await system(db)<{ change: number; balance: number; job_label: string; by_name: string }>(
      "select change, balance, job_label, by_name from stock_moves where item_id = $1 and kind = 'take' order by at limit 1", [s.id]);
    expect(move).toMatchObject({ change: -5, balance: 5, by_name: "Gareth Evans" });
    expect(move.job_label).toContain("British Museum");
  });

  it("lads can only book to their own jobs; other firms can't take stock; only the office sets counts", async () => {
    const s = await item("Test screws");
    await expect(asUser(db, "gareth").query("select public.take_stock($1::jsonb, $2)", [JSON.stringify([{ item: s.id, qty: 1 }]), ids.job("riverside")])).rejects.toThrow(/jobs you're on/);
    await expect(asUser(db, "john").query("select public.take_stock($1::jsonb, null)", [JSON.stringify([{ item: s.id, qty: 1 }])])).rejects.toThrow(/Only Newby/);
    await expect(asUser(db, "gareth").query("select public.office_stock($1, 'count', 50)", [s.id])).rejects.toThrow(/Office only/);
    await expect(asUser(db, "gareth").query("update stock_items set on_hand = 99 where id = $1 returning id", [s.id])).resolves.toHaveLength(0);
    await asUser(db, "claire").query("select public.office_stock($1, 'count', 40, 'Stock-take')", [s.id]);
    expect((await item("Test screws")).on_hand).toBe(40);
  });

  it("a lad orders from the list; the office is told; received books it in and tells the lad", async () => {
    const s = await item("Test screws");
    const [{ id }] = await asUser(db, "luke").query<{ id: string }>("select public.request_stock($1::jsonb, 'for Monday') as id", [JSON.stringify([{ item: s.id, qty: 6 }])]);
    expect(await system(db)("select 1 from notifications where user_id = $1 and kind = 'stock.order' and body like '%6 x Test screws%'", [ids.user("claire")])).toHaveLength(1);
    expect(await asUser(db, "gareth").query("select id from stock_orders where id = $1", [id])).toHaveLength(0); // not his
    await expect(asUser(db, "luke").query("select public.handle_stock_order($1, 'received')", [id])).rejects.toThrow(/Office only/);
    await asUser(db, "claire").query("select public.handle_stock_order($1, 'received')", [id]);
    expect((await item("Test screws")).on_hand).toBe(46);
    expect(await system(db)("select 1 from notifications where user_id = $1 and title = 'Stock in the yard'", [ids.user("luke")])).toHaveLength(1);
    await expect(asUser(db, "claire").query("select public.handle_stock_order($1, 'received')", [id])).rejects.toThrow(/already closed/);
  });
});

describe("a lad who runs the yard", () => {
  it("can't tick it for himself; once the admin does, he runs nets, stock and PPE but his own job list stays his", async () => {
    await expect(asUser(db, "luke").query("update profiles set yard = true where id = $1 returning id", [ids.user("luke")])).resolves.toHaveLength(0);
    const myJobs = async () => (await asUser(db, "luke").query("select id from jobs where status = 'live'")).length;
    const before = await myJobs();
    const s = await item("Test screws");
    const n = await newNet("700000050");
    await expect(asUser(db, "luke").query("select public.office_stock($1, 'delivery', 5)", [s.id])).rejects.toThrow(/Office only/);
    await expect(asUser(db, "luke").query("select public.move_net($1, $2)", [n.id, ids.job("bm")])).rejects.toThrow(/jobs you're on/);
    await expect(asUser(db, "luke").query("insert into ppe_issues (user_id) values ($1)", [ids.user("gareth")])).rejects.toBeTruthy();

    await asUser(db, "claire").query("update profiles set yard = true where id = $1", [ids.user("luke")]);

    expect(await myJobs()).toBe(before); // still only the jobs he's on
    expect((await asUser(db, "luke").query("select id from public.yard_jobs() where id = $1", [ids.job("bm")]))).toHaveLength(1);
    expect((await asUser(db, "gareth").query("select id from public.yard_jobs() where id = $1", [ids.job("riverside")]))).toHaveLength(0);
    expect((await asUser(db, "luke").query<{ r: string }>("select public.move_net($1, $2) as r", [n.id, ids.job("bm")]))[0].r).toBe("moved");
    const was = (await item("Test screws")).on_hand;
    await asUser(db, "luke").query("select public.office_stock($1, 'delivery', 5)", [s.id]);
    expect((await item("Test screws")).on_hand).toBe(was + 5);
    await asUser(db, "luke").query("update nets set status = 'retired', job_id = null where id = $1", [n.id]);
    // He sees Newby's people (to issue PPE), not other firms'.
    expect(await asUser(db, "luke").query("select id from profiles where id = $1", [ids.user("gareth")])).toHaveLength(1);
    expect(await asUser(db, "luke").query("select id from profiles where id = $1", [ids.user("john")])).toHaveLength(0);
    const [{ id }] = await asUser(db, "luke").query<{ id: string }>("insert into ppe_issues (user_id) values ($1) returning id", [ids.user("gareth")]);
    await asUser(db, "luke").query("insert into ppe_issue_items (issue_id, item, quantity) values ($1, 'Gloves', 2)", [id]);
    expect(await asUser(db, "luke").query("select id from ppe_issues where id = $1", [id])).toHaveLength(1);
    await asUser(db, "luke").query("select public.cancel_ppe_issue($1)", [id]);
  });

  it("gets the yard alerts and deals with the lads' orders", async () => {
    const s = await item("Test screws");
    const [{ id }] = await asUser(db, "gareth").query<{ id: string }>("select public.request_stock($1::jsonb) as id", [JSON.stringify([{ item: s.id, qty: 3 }])]);
    expect(await system(db)("select 1 from notifications where user_id = $1 and kind = 'stock.order' and body like '%3 x Test screws%'", [ids.user("luke")])).toHaveLength(1);
    expect(await asUser(db, "luke").query("select id from stock_orders where id = $1", [id])).toHaveLength(1);
    await asUser(db, "luke").query("select public.handle_stock_order($1, 'ordered')", [id]);
    await asUser(db, "luke").query("update stock_items set low_at = 100 where id = $1", [s.id]); // he can set the low level
    await asUser(db, "luke").query("update stock_items set low_at = 4 where id = $1", [s.id]);
    await asUser(db, "luke").query("select public.office_stock($1, 'count', 6)", [s.id]);
    await asUser(db, "gareth").query("select public.take_stock($1::jsonb, $2)", [JSON.stringify([{ item: s.id, qty: 3 }]), ids.job("bm")]);
    expect(await system(db)("select 1 from notifications where user_id = $1 and kind = 'stock.low' and title = 'Low stock: Test screws'", [ids.user("luke")])).toHaveLength(1);
    // Untick: back to an ordinary lad.
    await asUser(db, "claire").query("update profiles set yard = false where id = $1", [ids.user("luke")]);
    await expect(asUser(db, "luke").query("select public.office_stock($1, 'count', 9)", [s.id])).rejects.toThrow(/Office only/);
  });
});

describe("spreadsheets and tags", () => {
  it("reads the ON!Track export layout from an .xlsx", () => {
    const xml = (s: string) => strToU8(s);
    const zip = zipSync({
      "xl/workbook.xml": xml('<workbook><sheets><sheet name="Nets" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": xml('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
      "xl/sharedStrings.xml": xml("<sst><si><t>Scan Code</t></si><si><t>Serial Number</t></si><si><t>Model</t></si><si><t>926519 3x15</t></si><si><t>Leon &amp; co</t></si></sst>"),
      "xl/worksheets/sheet1.xml": xml('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>4</v></c></row>'
        + '<row r="2"><c r="A2"><v>403517895</v></c><c r="B2" t="inlineStr"><is><t>926519</t></is></c><c r="C2" t="s"><v>3</v></c></row></sheetData></worksheet>'),
    });
    const rows = readTable("Nets.xlsx", Buffer.from(zip));
    expect(rows[0]).toEqual(["Scan Code", "Serial Number", "Model", "Leon & co"]);
    expect(rows[1]).toEqual(["403517895", "926519", "926519 3x15"]);
    expect(sizeFromModel(rows[1][2])).toBe("3x15");
    expect(sizeFromModel("10 x 12")).toBe("10x12");
  });

  it("reads a CSV and tidies typed or scanned tag numbers", () => {
    expect(readTable("count.csv", Buffer.from('Item,Count\n"Gas & nails",4\r\nBlades,12\n'))).toEqual([["Item", "Count"], ["Gas & nails", "4"], ["Blades", "12"]]);
    expect(cleanScanCode(" 411 591 485 ")).toBe("411591485");
    expect(cleanScanCode("https://example.com/asset?code=411591485")).toBe("411591485");
    expect(cleanScanCode("NET-A12")).toBe("NET-A12");
  });
});

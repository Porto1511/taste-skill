/** Billy's certificate files: matched by serial even with a letter in front, copies and zips aside. */
import { beforeAll, describe, expect, it } from "vitest";
import type { Driver } from "@/server/db/types";
import { setDriverForTesting } from "@/server/db";
import { setFileStoreForTesting } from "@/server/storage";
import type { Viewer } from "@/server/auth/viewer";
import { attachNetCert, certKey } from "@/server/files/nets";
import { asUser, createSeededDb, ids, system } from "./support/db";

let db: Driver;
beforeAll(async () => {
  const s = await createSeededDb(); db = s.driver; setDriverForTesting(db); setFileStoreForTesting(s.store);
  for (const [code, serial] of [["800000001", "A000241"], ["800000002", "926505"], ["800000003", "S030702"]]) {
    await asUser(db, "claire").query("insert into nets (scan_code, serial) values ($1, $2)", [code, serial]);
  }
});

const office: Viewer = {
  id: ids.user("claire"), fullName: "Billy Newby", email: "", role: "admin", jobTitle: null, companyId: "", companyName: "",
  isMswEmployee: true, isStaff: true, isAdmin: true, keepsTimesheet: false, canSiteVisit: true, runsYard: true, isBoss: false, unreadNotifications: 0,
};
const pdf = (name: string) => ({ name, bytes: Buffer.from("%PDF-1.4\n%test\n") });

describe("net certificate file names", () => {
  it("tidies copies", () => {
    expect(certKey("926505 - Copy.pdf")).toBe("926505");
    expect(certKey("926505 (1).pdf")).toBe("926505");
    expect(certKey(" 926519.PDF")).toBe("926519");
  });

  it("matches 000241.pdf to serial A000241, and a copy to the same net; nothing else", async () => {
    expect((await attachNetCert(office, pdf("000241.pdf"))).matched).toEqual(["800000001"]);
    expect((await attachNetCert(office, pdf("030702.pdf"))).matched).toEqual(["800000003"]);
    expect((await attachNetCert(office, pdf("926505 - Copy.pdf"))).matched).toEqual(["800000002"]);
    expect((await attachNetCert(office, pdf("999999.pdf"))).matched).toEqual([]);
    expect((await attachNetCert(office, pdf("241.pdf"))).matched).toEqual([]); // too short to guess
    const [n] = await system(db)<{ cert_name: string }>("select cert_name from nets where scan_code = '800000001'");
    expect(n.cert_name).toBe("000241.pdf");
  });
});

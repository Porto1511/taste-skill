/** Job pack: everything on a job in one PDF, built with the viewer's own access. */
import { beforeAll, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import type { Driver } from "@/server/db/types";
import { setDriverForTesting } from "@/server/db";
import { setFileStoreForTesting } from "@/server/storage";
import { buildJobPack } from "@/server/files/job-pack";
import type { Viewer } from "@/server/auth/viewer";
import { createSeededDb, ids } from "./support/db";

let db: Driver;
beforeAll(async () => { const s = await createSeededDb(); db = s.driver; setDriverForTesting(db); setFileStoreForTesting(s.store); });

const office: Viewer = {
  id: ids.user("claire"), fullName: "Billy Newby", email: "", role: "admin", jobTitle: null, companyId: "", companyName: "",
  isMswEmployee: true, isStaff: true, isAdmin: true, keepsTimesheet: false, canSiteVisit: true, runsYard: true, isBoss: false, unreadNotifications: 0,
};

describe("job pack", () => {
  it("builds one PDF with a front page and every signed document on the job", async () => {
    const res = await buildJobPack(office, ids.job("bm"));
    expect(res).not.toBeNull();
    expect(res!.jobNumber).toBe("NDS-2611");
    const doc = await PDFDocument.load(res!.pdf);
    // Front page + at least the sample handovers, daywork and delivery on British Museum.
    expect(doc.getPageCount()).toBeGreaterThan(5);
    expect(doc.getTitle()).toBe("Job pack NDS-2611");
  }, 60_000);

  it("a job the viewer can't see gives nothing", async () => {
    const lad: Viewer = { ...office, id: ids.user("paul"), role: "operative", isStaff: false, isAdmin: false, isMswEmployee: false, canSiteVisit: false };
    expect(await buildJobPack(lad, ids.job("bm"))).toBeNull();
  });
});

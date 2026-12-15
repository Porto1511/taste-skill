import { expect, test } from "@playwright/test";
import { BM, signIn, signOut } from "./helpers";
import { demoId } from "../src/server/seed/demo-data";
import { PDFDocument } from "pdf-lib";

test.describe("office: nets and yard stock", () => {
  test("certificates are matched to nets by serial number; the job's certificates come out as one PDF", async ({ page }) => {
    await signIn(page, "billy.newby@newby.example");
    await page.goto("/office/nets");
    await expect(page.getByRole("link", { name: /Out of use\s*1/ })).toBeVisible();
    const pdf = await PDFDocument.create(); pdf.addPage([200, 200]);
    const bytes = Buffer.from(await pdf.save());
    // Sample net 5 (serial 810265) has no certificate yet.
    await page.getByLabel("Choose certificate PDFs").setInputFiles([
      { name: "810265.pdf", mimeType: "application/pdf", buffer: bytes },
      { name: "999999.pdf", mimeType: "application/pdf", buffer: bytes },
    ]);
    await expect(page.getByText("1 certificate matched")).toBeVisible();
    await expect(page.getByText("999999.pdf: no net with that serial number")).toBeVisible();

    const res = await page.request.get(`/api/jobs/${BM}/net-certs`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/pdf");
    const pack = await PDFDocument.load(await res.body());
    expect(pack.getPageCount()).toBeGreaterThan(8); // front page + a certificate per net
    await page.goto(`/office/jobs/${BM}`);
    await expect(page.getByRole("heading", { name: "Nets on this job" })).toBeVisible();
  });

  test("an order from site is received into stock; the count goes up", async ({ page }) => {
    await signIn(page, "billy.newby@newby.example");
    await page.goto("/office/stock");
    await expect(page.getByText(/running low/)).toBeVisible(); // Gas & nails
    const row = page.getByRole("row").filter({ hasText: "ENPs DX9" }).first();
    await expect(row).toContainText("7");
    const order = page.locator("li").filter({ hasText: "4 x Gas & nails, 2 x ENPs DX9" });
    await order.getByRole("button", { name: "Received: add to stock" }).click();
    await expect(page.getByRole("row").filter({ hasText: "ENPs DX9" }).first()).toContainText("9");
  });
  test("Billy ticks 'Runs the yard' for a lad; he gets nets, yard stock and PPE issue but not the rest of the office", async ({ page }) => {
    await signIn(page, "billy.newby@newby.example");
    await page.goto(`/office/people/${demoId("user:chris")}`);
    await page.getByRole("button", { name: "Edit details" }).click();
    await page.getByLabel("Runs the yard").check();
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await expect(page.getByText("Runs the yard").first()).toBeVisible();
    await signOut(page);

    await signIn(page, "chris.dawson@newby.example");
    await page.goto("/jobs");
    await page.getByRole("link", { name: "Run the yard" }).click();
    await expect(page.getByRole("heading", { name: "Yard stock" })).toBeVisible();
    const menu = page.getByRole("navigation", { name: "Office" });
    await expect(menu.getByRole("link", { name: "PPE issue" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Timesheets" })).toHaveCount(0);
    await page.goto("/office/nets");
    await expect(page.getByRole("heading", { name: "Nets" })).toBeVisible();
    await page.goto("/office/ppe");
    await expect(page.getByRole("heading", { name: "PPE issue" })).toBeVisible();
    for (const url of ["/office/timesheets", "/office", "/office/people"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
    }
  });
  test("a new net that isn't on ON!Track is added by hand; its cert then matches by serial", async ({ page }) => {
    await signIn(page, "billy.newby@newby.example");
    await page.goto("/office/nets/find");
    await page.getByPlaceholder("Or type the number on the tag").fill("519438");
    await page.getByRole("button", { name: "Find the net" }).click();
    await expect(page.getByText("New net? Add it")).toBeVisible();
    await page.getByLabel(/Tag number/).fill("");
    await page.getByLabel(/Serial number/).fill("519438");
    await page.getByLabel("Size").fill("6 x 15");
    await page.getByRole("button", { name: "Add the net" }).click();
    await expect(page.getByText("Net added to the register")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Net 519438" })).toBeVisible();
    await page.goto("/office/nets");
    const pdf = await PDFDocument.create(); pdf.addPage([200, 200]);
    await page.getByLabel("Choose certificate PDFs").setInputFiles([{ name: "519438.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) }]);
    await expect(page.getByText("1 certificate matched")).toBeVisible();
    await page.getByLabel(/Serial number/).fill("519438");
    await page.getByRole("button", { name: "Add the net" }).click();
    await expect(page.getByText("Net 519438 is already on the register.")).toBeVisible();
  });
});

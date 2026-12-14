import { expect, test } from "@playwright/test";
import { BM, signIn } from "./helpers";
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
});

import { expect, test, type Page } from "@playwright/test";
import { signIn, signOut } from "./helpers";

async function draw(page: Page) {
  const pad = page.getByLabel(/Signature box/).first();
  await pad.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect.poll(async () => pad.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(100);
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 120);
  await page.mouse.down();
  for (const [dx, dy] of [[60, 40], [110, 100], [160, 50], [220, 110], [280, 60]]) await page.mouse.move(box.x + dx, box.y + dy, { steps: 6 });
  await page.mouse.up();
}

test.describe("PPE issue", () => {
  test("the office issues PPE; the lad gets an alert, signs on his phone, and it's on his record", async ({ page }) => {
    await signIn(page, "billy.newby@newby.example");
    await page.goto("/office/ppe");
    await page.getByLabel("Who's it for?").selectOption({ label: "Gareth Evans" });
    await page.getByRole("button", { name: "+ Ear defenders" }).click();
    await page.getByRole("button", { name: "+ Goggles" }).click();
    await page.getByLabel("Note").fill("In the site cabin");
    await page.getByRole("button", { name: "Issue and ask them to sign" }).click();
    await expect(page.getByText("Issued to Gareth Evans.")).toBeVisible();
    await signOut(page);

    await signIn(page, "gareth.evans@newby.example");
    await page.goto("/notifications");
    await page.getByText("PPE to sign for").first().click();
    await expect(page.getByRole("heading", { name: "PPE to sign for" })).toBeVisible();
    await expect(page.getByText("1 x Ear defenders")).toBeVisible();
    await draw(page);
    await page.getByRole("button", { name: "Sign", exact: true }).click();
    await expect(page.getByText(/^Signed /)).toBeVisible();
    await page.goto("/ppe");
    await expect(page.getByText("1 x Goggles")).toBeVisible();
  });
});

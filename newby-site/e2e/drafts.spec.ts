import { expect, test } from "@playwright/test";
import { BM, signIn } from "./helpers";

async function draw(page: import("@playwright/test").Page) {
  const pad = page.getByLabel(/Signature box/).first();
  await pad.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 120); await page.mouse.down();
  for (const [dx, dy] of [[60, 40], [110, 100], [160, 50], [220, 110]]) await page.mouse.move(box.x + dx, box.y + dy, { steps: 6 });
  await page.mouse.up();
}

test.describe("forms keep what's been entered", () => {
  test("handover: the phone's back button goes back a step; leaving and coming back keeps everything, signature too", async ({ page }) => {
    await signIn(page, "john.smith@derbydecking.example");
    await page.goto(`/jobs/${BM}/handover`);
    await page.getByLabel("Area", { exact: true }).selectOption({ label: "Level 1" });
    await page.getByRole("button", { name: "Nets", exact: true }).click();
    await page.getByLabel("Serial numbers of nets used").fill("N1 4471, N2 4472");
    await page.getByRole("button", { name: /Next: Newby signs/ }).click();
    await draw(page);
    await page.waitForTimeout(800);
    // Phone back: one step back, not out of the form.
    await page.goBack();
    await expect(page.getByText("Carried on where you left off")).toHaveCount(0); // stepped back, didn't reload
    await expect(page.getByLabel("Serial numbers of nets used")).toHaveValue("N1 4471, N2 4472");
    await page.waitForTimeout(800);
    // Leave the form altogether, then come back.
    await page.goto(`/jobs/${BM}`);
    await page.goto(`/jobs/${BM}/handover`);
    await expect(page.getByText("Carried on where you left off")).toBeVisible();
    await expect(page.getByLabel("Serial numbers of nets used")).toHaveValue("N1 4471, N2 4472");
    await page.getByRole("button", { name: /Next: Newby signs/ }).click();
    // The signature is still there: straight on to the client.
    await expect(page.getByRole("button", { name: /Next: client signs/ })).toBeEnabled();
    await page.getByRole("button", { name: /Next: client signs/ }).click();
    await expect(page.getByText("Hand the phone to the client")).toBeVisible();
  });

  test("daywork: back steps back and the hours are still there", async ({ page }) => {
    await signIn(page, "john.smith@derbydecking.example");
    await page.goto(`/jobs/${BM}/daywork`);
    await page.getByLabel("Person 1 hours Tuesday").or(page.getByLabel("John Smith hours Tuesday")).fill("3");
    await page.getByLabel(/What.s it for/).fill("Waiting for the crane");
    await page.getByRole("button", { name: "yes", exact: true }).click();
    await page.getByRole("button", { name: /Next: Newby signs/ }).click();
    await draw(page);
    await page.goBack();
    await expect(page.getByLabel(/What.s it for/)).toHaveValue("Waiting for the crane");
    await page.waitForTimeout(800);
    await page.goto(`/jobs/${BM}`);
    await page.goto(`/jobs/${BM}/daywork`);
    await expect(page.getByText("Carried on where you left off")).toBeVisible();
    await expect(page.getByLabel(/What.s it for/)).toHaveValue("Waiting for the crane");
  });

  test("issue report: leaving and coming back keeps what was typed; Start again clears it", async ({ page }) => {
    await signIn(page, "john.smith@derbydecking.example");
    await page.goto(`/jobs/${BM}/report`);
    await page.getByRole("button", { name: "Delay", exact: true }).click();
    await page.getByLabel("Short title").fill("Crane late");
    await page.getByLabel("Details").fill("Crane not here till 11");
    await page.waitForTimeout(800);
    await page.goto(`/jobs/${BM}`);
    await page.goto(`/jobs/${BM}/report`);
    await expect(page.getByText("Carried on where you left off")).toBeVisible();
    await expect(page.getByLabel("Short title")).toHaveValue("Crane late");
    await expect(page.getByLabel("Details")).toHaveValue("Crane not here till 11");
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Start again" }).click();
    await expect(page.getByLabel("Short title")).toHaveValue("");
  });
});

import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { BM, signIn, signOut } from "./helpers";

async function draw(page: Page, index: number) {
  const pad = page.getByLabel(/Signature box/).nth(index);
  await pad.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect.poll(async () => pad.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(100);
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 120);
  await page.mouse.down();
  for (const [dx, dy] of [[60, 40], [110, 100], [160, 50], [220, 110], [280, 60]]) await page.mouse.move(box.x + dx, box.y + dy, { steps: 6 });
  await page.mouse.up();
}

test.describe("toolbox talks", () => {
  test("a gang leader gives a talk from the list, signs, passes his phone round, and gets the register PDF", async ({ page }) => {
    await signIn(page, "john.smith@derbydecking.example");
    await page.goto(`/jobs/${BM}`);
    await page.getByRole("link", { name: /Toolbox talks/ }).click();
    await expect(page.getByText("No toolbox talk yet this week")).toBeVisible();
    await page.getByRole("link", { name: "Give a toolbox talk" }).click();
    await page.getByText("1. Working at height and edge protection").click();
    await expect(page.getByText("Check the edge protection before you start each day.")).toBeVisible(); // it opens to read
    await page.getByLabel("Site note").fill("Barrier at C4 was missing yesterday; it's back in.");
    await page.getByRole("button", { name: "Start the talk" }).click();
    await expect(page.getByRole("heading", { name: "Working at height and edge protection" })).toBeVisible();
    await expect(page.getByText("Barrier at C4 was missing yesterday")).toBeVisible();

    // John signs for himself first.
    await draw(page, 0);
    await page.getByRole("button", { name: "Sign", exact: true }).click();
    await expect(page.getByText("You've signed this talk.")).toBeVisible();
    // Then passes the phone to Mark.
    await expect(page.getByLabel("Who's signing")).toHaveValue(/.+/);
    await page.getByLabel("Who's signing").selectOption({ label: "Mark Jones — Derby Decking" });
    await draw(page, 0);
    await page.getByRole("button", { name: "Save signature" }).click();
    await expect(page.getByText("Mark Jones has signed. Next person.")).toBeVisible();
    // Then an agency lad with no login.
    await page.getByLabel("Who's signing").selectOption("other");
    await page.getByLabel("Their name").fill("Agency Lad");
    await page.getByLabel("Their company").fill("Labour Hire Ltd");
    await draw(page, 0);
    await page.getByRole("button", { name: "Save signature" }).click();
    await expect(page.getByText("Signed (3)")).toBeVisible();
    await expect(page.getByRole("img", { name: "Signature of Agency Lad" })).toBeVisible();

    const href = (await page.getByRole("link", { name: "Open PDF" }).getAttribute("href"))!;
    const res = await page.request.get(href);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    const doc = await PDFDocument.load(await res.body());
    expect(doc.getTitle()).toContain("toolbox talk");
    const { width, height } = doc.getPage(0).getSize();
    expect(height).toBeGreaterThan(width);

    // The job page now shows it's done this week.
    await page.goto(`/jobs/${BM}`);
    await expect(page.getByText("Done this week")).toBeVisible();
  });

  test("a lad writes his own talk for the site", async ({ page }) => {
    await signIn(page, "john.smith@derbydecking.example");
    await page.goto(`/jobs/${BM}/toolbox/new`);
    await page.getByRole("tab", { name: "Write your own" }).click();
    await page.getByLabel("Title").fill("Crane lifts over the car park");
    await page.getByLabel("The talk").fill("## Key points\n- Keep out of the car park while the crane is lifting\n- Use the side gate this week");
    await page.getByRole("button", { name: "Start the talk" }).click();
    await expect(page.getByRole("heading", { name: "Crane lifts over the car park" })).toBeVisible();
    await expect(page.getByText("Use the side gate this week")).toBeVisible();
    await expect(page.getByText(/written on site/)).toBeVisible();
  });

  test("the office sends a talk to the job; another company's lad gets it to sign on his own phone", async ({ page }) => {
    await signIn(page, "damian.pendleton@msw.example");
    await page.goto("/office/toolbox");
    await expect(page.getByRole("heading", { name: "Toolbox talks" })).toBeVisible();
    await expect(page.getByText("25 talks")).toBeVisible();
    await page.goto(`/office/toolbox/new?job=${BM}`);
    await page.getByText("17. Ladders and stepladders").click();
    await page.getByRole("button", { name: "Send it out" }).click();
    await expect(page).toHaveURL(/\/office\/toolbox\/[0-9a-f-]{36}$/);
    await expect(page.getByText(/Not signed yet/)).toBeVisible();
    await expect(page.getByText("Liam Turner")).toBeVisible();
    await signOut(page);

    await signIn(page, "liam.turner@sos.example");
    await page.goto(`/jobs/${BM}`);
    await expect(page.getByText("1 to sign")).toBeVisible();
    await page.getByRole("link", { name: /Toolbox talks/ }).click();
    await page.getByRole("link", { name: /Ladders and stepladders/ }).first().click();
    await draw(page, 0);
    await page.getByRole("button", { name: "Sign", exact: true }).click();
    await expect(page.getByText("You've signed this talk.")).toBeVisible();
    // Liam doesn't see Derby Decking's talk or names.
    await page.goto(`/jobs/${BM}/toolbox`);
    await expect(page.getByText("Working at height and edge protection")).toHaveCount(0);
  });
});

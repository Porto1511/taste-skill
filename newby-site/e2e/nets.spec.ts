import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// Sample nets: tag 900100001 + n*37.  n 0-7 are on the British Museum job, 12 is out of use, 13+ are in the yard.
const tag = (n: number) => String(900100001 + n * 37);

test.describe("nets and yard on a phone", () => {
  test("a lad loads yard nets onto his job by tag number, then inspects one; it's in the history", async ({ page }) => {
    await signIn(page, "gareth.evans@newby.example");
    await page.getByRole("link", { name: "Nets" }).first().click();
    await expect(page).toHaveURL(/\/nets$/);
    await page.getByLabel("Where are the nets going?").selectOption({ label: "NDS-2611 · British Museum — Western Range Extension" });
    for (const n of [14, 15]) {
      await page.getByLabel("Tag number").fill(tag(n));
      await page.getByRole("button", { name: "Add" }).click();
      await expect(page.getByText(`${tag(n)} (`).first()).toBeVisible();
    }
    await expect(page.getByText("2 nets moved")).toBeVisible();
    // An unknown tag and a net that's out of use are refused.
    await page.getByLabel("Tag number").fill("123456789");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText("Not on the register.")).toBeVisible();
    await page.getByLabel("Tag number").fill(tag(12));
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText(/in quarantine/)).toBeVisible();

    // Open one by typing its number, and log an inspection.
    await page.getByPlaceholder("Or type the number on the tag").fill(tag(14).replace(/(\d{3})(?=\d)/g, "$1 "));
    await page.getByRole("button", { name: "Find the net" }).click();
    await expect(page).toHaveURL(/\/nets\/[0-9a-f-]{36}$/);
    await expect(page.getByText("NDS-2611 · British Museum").first()).toBeVisible();
    await page.getByText("Pass", { exact: true }).click();
    await page.getByRole("button", { name: "Save inspection" }).click();
    await expect(page.getByText("Inspection logged: pass.")).toBeVisible();
    await expect(page.getByText("Inspected: pass")).toBeVisible();
    await expect(page.getByText(/Put on NDS-2611/)).toBeVisible();
  });

  test("a lad logs what he takes from the yard; it comes off the count", async ({ page }) => {
    await signIn(page, "gareth.evans@newby.example");
    await page.goto("/yard");
    await expect(page.getByText("14 each in the yard")).toBeVisible(); // Blades
    await page.getByRole("button", { name: "One more Blades" }).click();
    await page.getByRole("button", { name: "One more Blades" }).click();
    await page.getByLabel("How many ENPs DX76").fill("3");
    await page.getByRole("button", { name: "Log what I'm taking" }).click();
    await expect(page.getByText("Logged: 5 items taken.")).toBeVisible();
    await expect(page.getByText("12 each in the yard")).toBeVisible();
    await expect(page.getByLabel("How many Blades")).toHaveValue(""); // form cleared for the next lot
    // Ask for an order.
    await page.getByRole("link", { name: "Order" }).click();
    await expect(page).toHaveURL(/mode=order/);
    await expect(page.getByRole("button", { name: "Send to the office" })).toBeVisible();
    await page.getByLabel("How many Shot DX9").fill("2");
    await page.getByRole("button", { name: "Send to the office" }).click();
    await expect(page.getByText("Sent to the office.")).toBeVisible();
    await expect(page.getByText("2 x Shot DX9")).toBeVisible();
  });
});

// Exercise real browser play. Add new match flows here or copy for other modes.
import { expect, test } from "@playwright/test";

test("solo editor, overlay and replay", async ({ page }) => {
  await page.goto("/");
  await page.getByText("How to play").click();
  await page.getByText("Got it").click();
  await page.getByText("Solo Practice", { exact: true }).click();
  await page.getByText("Start practice").click();
  await expect(page.getByRole("heading", { name: "Memorize the poster" })).toBeVisible({ timeout: 6500 });
  const canvas = page.locator(".editable");
  await expect(canvas).toBeVisible({ timeout: 7500 });
  await page.getByRole("button", { name: "circle", exact: true }).dragTo(canvas);
  await expect(canvas.locator("circle")).toHaveCount(1);
  const resize = page.getByLabel("Resize se");
  const box = await resize.boundingBox();
  await page.mouse.move(box!.x + 5, box!.y + 5);
  await page.mouse.down();
  await page.mouse.move(box!.x + 32, box!.y + 32);
  await page.mouse.up();
  expect(Number(await canvas.locator("circle").getAttribute("r"))).toBeGreaterThan(65);
  await page.locator(".colors button[aria-pressed=false]").first().click();
  await page.getByText("Remove").click();
  await expect(canvas.locator("circle")).toHaveCount(0);
  await page.getByText("Undo").click();
  await expect(canvas.locator("circle")).toHaveCount(1);
  await page.getByText("Lock in").click();
  await expect(page.locator(".accuracy progress")).toHaveCount(3);
  await page.getByText("Show original").click();
  await expect(page.getByLabel("Original opacity")).toHaveValue("50");
  await page.getByText("Play again").click();
  await expect(page.getByText("Get ready")).toBeVisible();
  await page.getByText("Leave", { exact: true }).click();
  await page.getByText("Leave game", { exact: true }).click();
  await expect(page.locator(".best strong")).toHaveText(/%/);
});

test("private room, shared scores, rematch and disconnect", async ({ page, context }) => {
  const friend = await context.newPage();
  for (const p of [page, friend]) {
    await p.goto("/");
    await p.getByText("Multiplayer", { exact: true }).click();
  }
  await page.getByText("hard", { exact: true }).click();
  for (let n = 0; n < 2; n++) await page.getByLabel("Fewer rounds").click();
  await page.locator("form button.primary").click();
  const code = await page.locator(".code span").innerText();
  await friend.getByText("Join room", { exact: true }).click();
  await friend.getByLabel("Room code").fill(code);
  await friend.locator("form button.primary").click();
  for (const p of [page, friend]) await p.getByRole("button", { name: "Ready", exact: true }).click();
  for (const p of [page, friend]) {
    await expect(p.locator(".pieces button")).toHaveCount(8, { timeout: 12000 });
    await p.getByText("Lock in").click();
  }
  for (const p of [page, friend]) {
    await expect(p.getByText("Draw", { exact: true })).toBeVisible();
    await expect(p.locator(".accuracy progress")).toHaveCount(8);
    await p.getByText("Rematch").click();
  }
  await expect(page.getByText("Get ready")).toBeVisible();
  await friend.close();
  await expect(page.getByText("Opponent disconnected")).toBeVisible();
});

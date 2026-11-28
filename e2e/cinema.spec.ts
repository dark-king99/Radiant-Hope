import { expect, test } from "@playwright/test";

test.describe("cinematic motion", () => {
  test("image sets hold six frames and change every five seconds", async ({ page }) => {
    await page.goto("/");
    const hero = page.locator(".home-hero__slideshow");
    await expect(hero.locator(".slideshow__dot")).toHaveCount(6);
    await expect(hero.locator('.slideshow__dot[data-active="true"]')).toHaveAttribute("aria-label", "Show image 1 of 6");
    await page.waitForTimeout(5600);
    await expect(hero.locator('.slideshow__dot[data-active="true"]')).toHaveAttribute("aria-label", "Show image 2 of 6");
    for (const tile of await page.locator(".discover-tile").all()) {
      await expect(tile.locator(".slideshow__dot")).toHaveCount(6);
    }
  });

  test("the cursor arriving on a picture plays its next scene", async ({ page }) => {
    await page.goto("/");
    const tile = page.locator(".discover-tile").nth(2);
    await tile.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await expect(tile.locator('.slideshow__dot[data-active="true"]')).toHaveCount(1);
    const before = await tile.locator(".slideshow__dot").evaluateAll((dots) => dots.findIndex((dot) => dot.getAttribute("data-active") === "true"));
    await tile.hover();
    await expect
      .poll(() => tile.locator(".slideshow__dot").evaluateAll((dots) => dots.findIndex((dot) => dot.getAttribute("data-active") === "true")))
      .not.toBe(before);
  });

  test("the pause control stops every slideshow", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Pause slideshows" }).click();
    await expect(page.locator(".home-hero__slideshow")).toHaveAttribute("data-playing", "false");
    await page.waitForTimeout(5600);
    await expect(page.locator('.home-hero__slideshow .slideshow__dot[data-active="true"]')).toHaveAttribute("aria-label", "Show image 1 of 6");
    await page.getByRole("button", { name: "Play slideshows" }).click();
  });

  test("hovering a category opens its preview, which closes after navigating", async ({ page }) => {
    await page.goto("/");
    const link = page.getByRole("navigation", { name: "Shop by category" }).getByRole("link", { name: "Footwear", exact: true });
    await link.hover();
    await page.mouse.move((await link.boundingBox())!.x + 12, (await link.boundingBox())!.y + 10);
    const preview = page.locator(".nav-preview");
    await expect(preview).toHaveAttribute("data-open", "true");
    await expect(preview.locator('.nav-preview__layer[data-active="true"]')).toContainText("Step into");
    await link.click();
    await expect(page).toHaveURL(/\/c\/footwear$/);
    await page.waitForTimeout(1400);
    await expect(preview).toHaveAttribute("data-open", "false");
  });

  test("reduced motion starts with slideshows paused and no cursor effects", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator(".home-hero__slideshow")).toHaveAttribute("data-playing", "false");
    await expect(page.getByRole("button", { name: "Play slideshows" })).toBeVisible();
    await expect(page.locator("html")).not.toHaveClass(/cinema-pointer/);
    await context.close();
  });
});

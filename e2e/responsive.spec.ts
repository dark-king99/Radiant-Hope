import { expect, test } from "@playwright/test";

const pages = ["/", "/c/clothing", "/c/food", "/c/bodycare", "/c/household", "/c/footwear", "/shop", "/bag", "/account", "/about"];

for (const path of pages) {
  test(`${path} has no horizontal overflow and a visible heading`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("mobile menu opens every category", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone layout only.");
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.getByRole("navigation", { name: "Menu" });
  await expect(menu.getByRole("link")).toHaveCount(5);
  await menu.getByRole("link", { name: /Footwear/ }).click();
  await expect(page).toHaveURL(/\/c\/footwear$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Step into");
});

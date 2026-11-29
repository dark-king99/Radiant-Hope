import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const categories = [
  { slug: "clothing", name: "Clothing", heading: /Express\s+yourself/i },
  { slug: "food", name: "Food & groceries", heading: /Good food/i },
  { slug: "bodycare", name: "Bodycare", heading: /Make time/i },
  { slug: "household", name: "Household", heading: /Make every space/i },
  { slug: "footwear", name: "Footwear", heading: /Step into/i },
];

const ownerEmail = process.env.OWNER_EMAIL ?? "";
const ownerPassword = process.env.OWNER_PASSWORD ?? "";

async function spotlightName(request: APIRequestContext, slug: string): Promise<{ source: string; name: string } | null> {
  const response = await request.get(`/api/categories/${slug}/landing`);
  const body = (await response.json()) as { spotlight: { source: string; product: { name: string } } | null };
  return body.spotlight ? { source: body.spotlight.source, name: body.spotlight.product.name } : null;
}

async function signInAsOwner(page: Page) {
  test.skip(!ownerEmail || !ownerPassword, "Set OWNER_EMAIL and OWNER_PASSWORD to run seller tests.");
  await page.goto("/account");
  const form = page.locator("main form");
  await form.getByLabel("Email address").fill(ownerEmail);
  await form.getByLabel("Password").fill(ownerPassword);
  await page.getByRole("button", { name: /^Sign in/ }).click();
  await expect(page).toHaveURL(/\/seller$/);
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
}

test.describe("storefront", () => {
  test("homepage tells the story and shows the newest arrival from the database", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Every new day");
    const home = (await (await request.get("/api/home")).json()) as { spotlight: { product: { name: string } } | null };
    test.skip(!home.spotlight, "Needs at least one published product.");
    await expect(page.locator(".hero-spotlight")).toContainText(home.spotlight!.product.name);
    await expect(page.getByRole("link", { name: "Explore the collection" })).toBeVisible();
    await page.getByRole("link", { name: "Explore the collection" }).click();
    await expect(page.getByRole("heading", { name: /Just\s+arrived/i })).toBeInViewport();
    await expect(page.getByRole("heading", { name: /Five ways/i })).toBeVisible();
  });

  test("every category has its own landing page and spotlight", async ({ page, request }) => {
    await page.goto("/");
    const hours = new Set<string>();
    for (const category of categories) {
      await page.getByRole("navigation", { name: "Shop by category" }).getByRole("link", { name: category.name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/c/${category.slug}$`));
      await expect(page.getByRole("heading", { level: 1 })).toContainText(category.heading);
      hours.add((await page.locator("main").getAttribute("data-hour")) ?? "");
      const spotlight = await spotlightName(request, category.slug);
      if (spotlight) await expect(page.locator(".spot-info h2").first()).toHaveText(spotlight.name);
      await expect(page.getByRole("heading", { name: /collection/i }).first()).toBeVisible();
    }
    expect(hours.size, "each category keeps its own hour of the day").toBe(5);
  });

  test("search, filter by subcollection and sort", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Search products" }).click();
    await page.getByLabel("Search the store").fill("linen");
    await page.getByLabel("Search the store").press("Enter");
    await expect(page).toHaveURL(/\/shop\?q=linen/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("linen");
    const cards = page.locator(".product-card h3");
    await expect(cards.first()).toBeVisible();
    for (const name of await cards.allTextContents()) expect(name.toLowerCase()).toContain("linen");

    await page.goto("/c/clothing");
    const chips = page.getByRole("navigation", { name: /Clothing collections/ }).getByRole("link");
    await expect(chips.first()).toBeVisible();
    test.skip((await chips.count()) < 2, "Needs subcategories with products.");
    const chip = chips.nth(1);
    const label = (await chip.innerText()).split("\n")[0].replace(/\s*\d+$/, "").trim();
    await chip.click();
    await expect(page).toHaveURL(/sub=/);
    await expect(page.locator("#collection-title")).toHaveText(label);

    await page.goto("/c/footwear#collection");
    await page.getByLabel("Sort").selectOption("price-asc");
    await expect(page).toHaveURL(/sort=price-asc/);
    await expect(page.locator("#collection .product-card").first()).toBeVisible();
    const prices = await page.locator("#collection .product-card .price").evaluateAll((nodes) =>
      nodes.map((node) => Number((node.childNodes[0]?.textContent ?? "").replace(/[^0-9.]/g, ""))),
    );
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  test("product page: choose a size, add to bag, change quantity", async ({ page }) => {
    await page.goto("/c/clothing");
    await page.locator(".spot-info h2 a").first().click();
    await expect(page).toHaveURL(/\/p\//);
    const sizes = page.getByRole("group", { name: /^Size/ });
    if (await sizes.count()) await sizes.locator("label.option-chip:not(:has(input:disabled))").last().click();
    await page.getByRole("button", { name: "Add to bag" }).click();
    await expect(page.locator(".toast")).toContainText("is in your bag");
    await expect(page.locator(".bag-count")).toHaveText(/\d+/);
    await page.locator(".toast").getByRole("link", { name: "View bag" }).click();
    await expect(page).toHaveURL(/\/bag$/);
    const line = page.locator(".bag-line").first();
    await expect(line).toBeVisible();
    const before = Number(await line.locator("output").innerText());
    await line.getByRole("button", { name: "Add one" }).click();
    await expect(line.locator("output")).toHaveText(String(before + 1));
    await line.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByRole("button", { name: /Checkout/ })).toBeVisible();
  });

  test("quick view adds a chosen option without leaving the collection", async ({ page }) => {
    await page.goto("/c/footwear#collection");
    const card = page.locator("#collection .product-card").filter({ hasText: "sizes" }).first();
    await card.hover();
    await card.getByRole("button", { name: /Choose options/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("label.option-chip:not(:has(input:disabled))").first().click();
    await dialog.getByRole("button", { name: "Add to bag" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/c\/footwear/);
    await expect(page.locator(".toast")).toContainText("is in your bag");
  });

  test("customer registers, saves a product and sees the account dashboard", async ({ page }) => {
    const email = `e2e-${Date.now()}@example.test`;
    await page.goto("/account");
    await page.getByRole("button", { name: "Create an account" }).click();
    const form = page.locator("main form");
    await form.getByLabel("Full name").fill("Ama Mensah");
    await form.getByLabel("Email address").fill(email);
    await form.getByLabel("Password").fill("a-long-e2e-password");
    await page.getByRole("button", { name: /Create account/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Ama");
    for (const tab of ["Orders", "Saved", "Reviews", "Notifications", "Addresses", "Profile & security"]) {
      await expect(page.getByRole("navigation", { name: "Account sections" }).getByRole("link", { name: tab })).toBeVisible();
    }
    await page.goto("/c/bodycare");
    await page.locator(".spot-info h2 a").first().click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
    await page.goto("/account/wishlist");
    await expect(page.locator(".product-card")).toHaveCount(1);
    await page.goto("/account/addresses");
    await page.getByLabel("Full name").fill("Ama Mensah");
    await page.getByLabel("Street address").fill("Broad Street");
    await page.getByLabel("City").fill("Monrovia");
    await page.getByRole("button", { name: "Save address" }).click();
    await expect(page.locator(".account-card").filter({ hasText: "Broad Street" })).toBeVisible();
  });
});

test.describe("seller spotlight", () => {
  test("publishing, pinning and restoring automatic selection through the seller UI", async ({ page, request }) => {
    await signInAsOwner(page);
    const footwearBefore = await spotlightName(request, "footwear");
    const name = `E2E Linen shirt ${Date.now()}`;

    // 1–3. Seller publishes a clothing product.
    await page.getByRole("navigation", { name: "Seller workspace" }).getByRole("button", { name: "Products", exact: true }).click();
    // The panel shows a loader and then remounts the form once the catalogue has loaded.
    await expect(page.getByRole("heading", { name: "Catalog", exact: true })).toBeVisible();
    const productForm = page.locator("form", { has: page.getByRole("button", { name: "Save product" }) });
    await productForm.getByLabel("Product name").fill(name);
    await productForm.getByLabel("Category").selectOption({ label: "Clothing" });
    await productForm.getByLabel("Description", { exact: true }).fill("A test shirt published by the browser test.");
    await productForm.getByLabel("Price", { exact: true }).fill("39");
    await productForm.getByLabel("Currency").fill("USD");
    await productForm.getByLabel("Options").selectOption("size");
    await productForm.getByLabel(/Option values/).fill("S, M, L");
    await productForm.getByLabel(/Opening stock/).fill("5");
    await productForm.getByLabel(/Product details/).fill("Material: Linen\nFit: Relaxed");
    await productForm.getByLabel("Image link").fill("/images/rotations/clothing-2.jpg");
    await productForm.getByRole("button", { name: "Add", exact: true }).click();
    await expect(productForm.locator(".photo-picker__grid img")).toHaveCount(1);
    await productForm.getByLabel("Listing status").selectOption("PUBLISHED");
    await productForm.getByRole("button", { name: "Save product" }).click();
    await expect(page.getByText("Product saved to the catalog.")).toBeVisible();

    // The Clothing page now leads with it; Footwear is unchanged.
    await page.goto("/c/clothing");
    await expect(page.locator(".spot-info h2")).toHaveText(name);
    await expect(page.locator(".spot-info .source-badge")).toHaveText("Latest arrival");
    expect(await spotlightName(request, "footwear")).toEqual(footwearBefore);
    await page.locator(".spot-info h2 a").click();
    await expect(page.getByRole("group", { name: /^Size/ })).toBeVisible();
    await expect(page.getByText("Linen", { exact: true })).toBeVisible();

    // 7–8. Pin a different clothing product through the merchandising screen.
    await page.goto("/seller");
    await page.getByRole("navigation", { name: "Seller workspace" }).getByRole("button", { name: "Spotlight & merchandising" }).click();
    const card = page.locator(".merch-card").filter({ has: page.getByRole("heading", { name: "Clothing", exact: true }) });
    await expect(card.locator(".source-badge")).toHaveText("Latest arrival");
    await card.getByRole("button", { name: "Pin or run a campaign" }).click();
    const editor = page.locator(".merch-editor");
    const other = editor.locator(".merch-candidate").filter({ hasNotText: name }).first();
    const otherName = (await other.locator("span").first().innerText()).trim();
    await other.click();
    await expect(editor.locator(".merch-preview")).toContainText(otherName);
    await editor.getByRole("button", { name: "Publish to storefront" }).click();
    await expect(card.locator(".source-badge")).toHaveText("Featured by the store");
    await expect(card).toContainText(`Automatic would show: ${name}`);
    await page.goto("/c/clothing");
    await expect(page.locator(".spot-info h2")).toHaveText(otherName);
    await expect(page.locator(".spot-info .source-badge")).toHaveText("Featured by the store");

    // 9–10. Restore automatic: the newest published product leads again.
    await page.goto("/seller");
    await page.getByRole("navigation", { name: "Seller workspace" }).getByRole("button", { name: "Spotlight & merchandising" }).click();
    await card.getByRole("button", { name: "Restore automatic" }).click();
    await expect(card.locator(".source-badge")).toHaveText("Latest arrival");
    await page.goto("/c/clothing");
    await expect(page.locator(".spot-info h2")).toHaveText(name);

    // Clean up: archive (never delete) the test product; the spotlight falls back.
    const products = (await (await page.request.get("/api/seller/products?search=" + encodeURIComponent(name))).json()) as { products: Array<{ id: string; name: string }> };
    const created = products.products.find((product) => product.name === name);
    expect(created).toBeTruthy();
    expect((await page.request.post(`/api/seller/products/${created!.id}/archive`)).status()).toBe(204);
    await page.goto("/c/clothing");
    await expect(page.locator(".spot-info h2")).not.toHaveText(name);
  });
});

test.describe("accessibility and motion", () => {
  test("reduced motion shows every section immediately", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("html")).not.toHaveClass(/motion-on/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByRole("heading", { name: /Five ways/i }).scrollIntoViewIfNeeded();
    const opacity = await page.locator(".discover-tile").first().evaluate((node) => getComputedStyle(node).opacity);
    expect(opacity).toBe("1");
  });

  test("keyboard users can skip to content and reach the bag", async ({ page }) => {
    await page.goto("/c/food");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main/);
    await page.goto("/bag");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("bag");
  });
});

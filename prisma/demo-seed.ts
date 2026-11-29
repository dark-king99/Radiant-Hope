import "dotenv/config";
import { prisma } from "../server/db.js";

/**
 * LOCAL DEMO CATALOGUE — for development and browser testing only.
 *
 * Radiant Hope has not supplied a production catalogue. These placeholder products
 * use the temporary Unsplash stand-in photographs already in /public/images, are
 * tagged "demo", and can be removed with `npm run db:seed:demo -- --remove`.
 * No reviews, orders or customers are created, so no customer proof is invented.
 */

if (process.env.NODE_ENV === "production") {
  throw new Error("The demo catalogue must never be loaded into a production database.");
}

type DemoProduct = {
  name: string;
  sub?: string;
  price: number;
  compareAt?: number;
  image: string;
  extra?: string[];
  alt: string;
  description: string;
  specs: Record<string, string>;
  variants: Array<{ label: string; options: Record<string, string>; stock: number }>;
  featured?: boolean;
};

const one = (stock = 12) => [{ label: "Standard", options: {}, stock }];
const sizes = (list: string[], color: string) => list.map((size, index) => ({ label: `${size} · ${color}`, options: { size, color }, stock: index === 0 ? 0 : 4 + index }));

const catalogue: Record<string, { subs: string[]; products: DemoProduct[] }> = {
  clothing: {
    subs: ["Women", "Men", "Casual wear", "Everyday essentials"],
    products: [
      { name: "Everyday cotton overshirt", sub: "Men", price: 3800, image: "/images/rotations/clothing-4.jpg", alt: "Folded shirts in soft neutral tones.", description: "A relaxed overshirt in brushed cotton that layers over a tee or works on its own.", specs: { Material: "100% cotton", Fit: "Relaxed", Care: "Machine wash cold" }, variants: sizes(["S", "M", "L", "XL"], "Sand") },
      { name: "Soft knit lounge set", sub: "Casual wear", price: 4200, compareAt: 5200, image: "/images/rotations/clothing-3.jpg", alt: "Knitwear hanging on a wooden rail.", description: "A two-piece knit set made for slow mornings and easy weekends.", specs: { Material: "Cotton and viscose knit", Fit: "Easy", Care: "Hand wash" }, variants: sizes(["S", "M", "L"], "Oat"), featured: true },
      { name: "Wide-leg linen trousers", sub: "Women", price: 4500, image: "/images/rotations/clothing-2.jpg", alt: "Garments in natural fabrics on hangers.", description: "Breathable linen trousers with a high waist and a fluid wide leg.", specs: { Material: "100% linen", Fit: "High-rise, wide leg", Care: "Machine wash cold" }, variants: sizes(["XS", "S", "M", "L"], "Stone") },
      { name: "Linen wrap dress", sub: "Women", price: 4800, image: "/images/rotations/clothing-5.jpg", extra: ["/images/hero-clothing.jpg", "/images/clothing.jpg"], alt: "A clothing rail lit for a fashion fitting.", description: "A wrap dress cut from washed linen, with a tie waist that adjusts to you.", specs: { Material: "100% washed linen", Fit: "Wrap, adjustable", Care: "Machine wash cold, line dry" }, variants: sizes(["XS", "S", "M", "L", "XL"], "Sand"), featured: true },
    ],
  },
  food: {
    subs: ["Pantry essentials", "Snacks & treats", "Beverages", "Cooking essentials"],
    products: [
      { name: "Parboiled long-grain rice", sub: "Pantry essentials", price: 1450, image: "/images/rotations/food-4.jpg", alt: "Grains and dry goods in a pantry.", description: "Long-grain parboiled rice that cooks up light and separate.", specs: { Weight: "5 kg", Packaging: "Resealable bag", Ingredients: "Parboiled long-grain rice", Allergens: "None declared", "Best before": "Printed on pack" }, variants: one(30) },
      { name: "Hibiscus flower tea", sub: "Beverages", price: 750, image: "/images/rotations/food-5.jpg", alt: "Fresh produce on a market stall.", description: "Dried hibiscus petals for a deep ruby tea, hot or iced.", specs: { Weight: "150 g", Packaging: "Paper pouch", Ingredients: "Dried hibiscus flowers", Allergens: "None declared", "Best before": "Printed on pack" }, variants: one(20) },
      { name: "Red palm cooking oil", sub: "Cooking essentials", price: 980, compareAt: 1200, image: "/images/rotations/food-3.jpg", alt: "Fruit and vegetables arranged for cooking.", description: "Unrefined red palm oil for stews, soups and everyday cooking.", specs: { Volume: "1 L", Packaging: "Bottle", Ingredients: "Red palm oil", Allergens: "None declared", "Best before": "Printed on bottle" }, variants: one(18), featured: true },
      { name: "Roasted cashew snack pack", sub: "Snacks & treats", price: 650, image: "/images/rotations/food-2.jpg", alt: "A colourful display of fresh market produce.", description: "Slow-roasted cashews with a pinch of sea salt.", specs: { Weight: "250 g", Packaging: "Resealable pouch", Ingredients: "Cashew nuts, sea salt", Allergens: "Contains tree nuts", "Best before": "Printed on pack" }, variants: one(25) },
    ],
  },
  bodycare: {
    subs: ["Skincare", "Bodycare", "Haircare", "Fragrances"],
    products: [
      { name: "Gentle foaming cleanser", sub: "Skincare", price: 1250, image: "/images/rotations/bodycare-2.jpg", alt: "A skincare bottle on a clean surface.", description: "A soft, low-foam daily cleanser for face and neck.", specs: { Size: "150 ml", Usage: "Massage onto damp skin, rinse.", Ingredients: "Full list printed on pack" }, variants: one(14) },
      { name: "Nourishing hair oil", sub: "Haircare", price: 1600, image: "/images/rotations/bodycare-4.jpg", alt: "Amber glass bottles for haircare.", description: "A lightweight oil for ends and scalp, for shine without heaviness.", specs: { Size: "100 ml", Usage: "Warm a few drops between palms and apply to lengths.", Ingredients: "Full list printed on pack" }, variants: one(10), featured: true },
      { name: "Shea body butter", sub: "Bodycare", price: 1400, image: "/images/rotations/bodycare-3.jpg", extra: ["/images/hero-bodycare.jpg"], alt: "A white tube of body cream with water droplets.", description: "A rich whipped body butter made with shea for dry skin days.", specs: { Size: "200 ml", Usage: "Apply after bathing to slightly damp skin.", Ingredients: "Full list printed on pack" }, variants: [{ label: "200 ml · Unscented", options: { size: "200 ml", scent: "Unscented" }, stock: 8 }, { label: "200 ml · Vanilla", options: { size: "200 ml", scent: "Vanilla" }, stock: 5 }] },
    ],
  },
  household: {
    subs: ["Kitchen essentials", "Storage & organization", "Bedding"],
    products: [
      { name: "Stoneware serving bowl", sub: "Kitchen essentials", price: 2400, image: "/images/rotations/household-2.jpg", alt: "Ceramic bowls on a kitchen counter.", description: "A wide, glazed stoneware bowl for salads, rice and sharing.", specs: { Dimensions: "28 × 9 cm", Material: "Glazed stoneware", Care: "Dishwasher safe" }, variants: [{ label: "Cream", options: { color: "Cream" }, stock: 6 }, { label: "Sage", options: { color: "Sage" }, stock: 4 }] },
      { name: "Cotton waffle bed throw", sub: "Bedding", price: 5200, compareAt: 6400, image: "/images/rotations/household-4.jpg", alt: "A softly lit bedroom with layered textiles.", description: "A breathable waffle-weave throw that softens any bed or sofa.", specs: { Dimensions: "150 × 200 cm", Material: "100% cotton", Care: "Machine wash warm" }, variants: one(7), featured: true },
      { name: "Woven storage basket set", sub: "Storage & organization", price: 3200, image: "/images/rotations/household-3.jpg", extra: ["/images/hero-household.jpg"], alt: "Kitchenware and woven textures on a table.", description: "Three nesting baskets, hand-woven, for the shelf, the bathroom or the hall.", specs: { Dimensions: "Large 36 cm, medium 30 cm, small 24 cm", Material: "Natural seagrass", Quantity: "Set of 3" }, variants: one(9) },
    ],
  },
  footwear: {
    subs: ["Sneakers", "Sandals", "Casual shoes"],
    products: [
      { name: "Leather slide sandal", sub: "Sandals", price: 3400, image: "/images/rotations/footwear-4.jpg", alt: "Leather sandals on a neutral floor.", description: "A soft leather slide with a cushioned footbed for long warm days.", specs: { Material: "Leather upper, rubber sole", Fit: "True to size" }, variants: sizes(["38", "39", "40", "41", "42"], "Tan") },
      { name: "Suede everyday loafer", sub: "Casual shoes", price: 6200, image: "/images/rotations/footwear-5.jpg", alt: "Suede shoes photographed close up.", description: "An unstructured suede loafer that dresses up or down.", specs: { Material: "Suede upper, rubber sole", Fit: "Half size small" }, variants: sizes(["39", "40", "41", "42", "43"], "Chocolate"), featured: true },
      { name: "Canvas court sneaker", sub: "Sneakers", price: 5600, image: "/images/rotations/footwear-3.jpg", extra: ["/images/rotations/footwear-2.jpg", "/images/hero-footwear.jpg"], alt: "A wall of sneakers on display.", description: "A clean canvas court sneaker with a vulcanised sole, made for everyday miles.", specs: { Material: "Cotton canvas upper, rubber sole", Fit: "True to size" }, variants: sizes(["36", "37", "38", "39", "40", "41", "42", "43", "44", "45"], "Chalk") },
    ],
  },
};

function slugify(value: string): string {
  return value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function remove(): Promise<void> {
  const products = await prisma.product.findMany({ where: { tags: { has: "demo" } }, select: { id: true } });
  const ids = products.map((product) => product.id);
  await prisma.spotlightOverride.deleteMany({ where: { productId: { in: ids } } });
  await prisma.inventoryMovement.deleteMany({ where: { variant: { productId: { in: ids } } } });
  await prisma.cartItem.deleteMany({ where: { productId: { in: ids } } });
  await prisma.product.deleteMany({ where: { id: { in: ids } } });
  console.log(`Removed ${ids.length} demo products.`);
}

async function seed(): Promise<void> {
  if (process.argv.includes("--remove")) {
    await remove();
    return;
  }
  await remove();
  const currency = process.env.STORE_CURRENCY?.trim() || "USD";
  // Publish oldest first, each a few hours apart, ending with the newest arrival per category.
  let offsetHours = 24 * 12;
  let created = 0;
  for (const [slug, { subs, products }] of Object.entries(catalogue)) {
    const parent = await prisma.category.findUnique({ where: { slug } });
    if (!parent) throw new Error(`Run "npm run db:seed" first: category ${slug} is missing.`);
    const subIds = new Map<string, string>();
    for (const [index, name] of subs.entries()) {
      const sub = await prisma.category.upsert({
        where: { slug: `${slug}-${slugify(name)}` },
        create: { name, slug: `${slug}-${slugify(name)}`, parentId: parent.id, sortOrder: index },
        update: { parentId: parent.id, active: true },
      });
      subIds.set(name, sub.id);
    }
    for (const product of products) {
      offsetHours -= 7;
      const publishedAt = new Date(Date.now() - offsetHours * 3_600_000);
      await prisma.product.create({
        data: {
          name: product.name,
          slug: slugify(product.name),
          description: product.description,
          priceCents: product.price,
          compareAtCents: product.compareAt,
          currency,
          status: "PUBLISHED",
          publishedAt,
          createdAt: publishedAt,
          featured: product.featured ?? false,
          tags: ["demo"],
          specifications: product.specs,
          categoryId: (product.sub && subIds.get(product.sub)) || parent.id,
          images: {
            create: [product.image, ...(product.extra ?? [])].map((url, sortOrder) => ({ url, alt: product.alt, sortOrder })),
          },
          variants: {
            create: product.variants.map((variant, position) => ({ label: variant.label, options: variant.options, stockQuantity: variant.stock, position })),
          },
        },
      });
      created += 1;
    }
  }
  console.log(`Created ${created} demo products (tagged "demo"). Remove with: npm run db:seed:demo -- --remove`);
}

seed()
  .catch((error: unknown) => {
    console.error("Demo seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());

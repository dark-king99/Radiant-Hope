import "dotenv/config";
import { prisma } from "../server/db.js";
import { hashPassword } from "../server/auth.js";

const categorySeeds = [
  {
    name: "Clothing",
    slug: "clothing",
    imageUrl: "/images/clothing.jpg",
    description: "Clothing and accessories.",
    sortOrder: 1,
  },
  {
    name: "Food & groceries",
    slug: "food",
    imageUrl: "/images/food.jpg",
    description: "Food and grocery essentials.",
    sortOrder: 2,
  },
  {
    name: "Bodycare",
    slug: "bodycare",
    imageUrl: "/images/bodycare.jpg",
    description: "Bodycare and personal care.",
    sortOrder: 3,
  },
  {
    name: "Household",
    slug: "household",
    imageUrl: "/images/household.jpg",
    description: "Household goods and home accessories.",
    sortOrder: 4,
  },
  {
    name: "Footwear",
    slug: "footwear",
    imageUrl: "/images/footwear.jpg",
    description: "Footwear for everyday use.",
    sortOrder: 5,
  },
];

async function seed(): Promise<void> {
  for (const category of categorySeeds) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      create: category,
      update: {
        name: category.name,
        imageUrl: category.imageUrl,
        description: category.description,
        sortOrder: category.sortOrder,
        active: true,
      },
    });
  }

  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.OWNER_PASSWORD;
  const fullName = process.env.OWNER_NAME?.trim() || "Store owner";
  if (Boolean(email) !== Boolean(password)) {
    throw new Error("Set both OWNER_EMAIL and OWNER_PASSWORD to create the initial seller account.");
  }

  if (email && password) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
      throw new Error("OWNER_EMAIL must be valid and OWNER_PASSWORD must be 12–128 characters.");
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && existing.role !== "SELLER") {
      throw new Error("The owner email already belongs to a customer; choose a different OWNER_EMAIL.");
    }
    if (!existing) {
      await prisma.user.create({
        data: {
          email,
          fullName,
          passwordHash: await hashPassword(password),
          role: "SELLER",
        },
      });
    }
  }

  await prisma.storeSetting.upsert({
    where: { key: "storeName" },
    create: { key: "storeName", value: "Radiant Hope Store" },
    update: {},
  });
  await prisma.storeSetting.upsert({
    where: { key: "heroHeadline" },
    create: { key: "heroHeadline", value: "Lifestyle goods for daily life" },
    update: {},
  });

  console.log(`Seeded ${categorySeeds.length} categories. No product, order, customer, or sales sample records were created.`);
}

seed()
  .catch((error: unknown) => {
    console.error("Database seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());

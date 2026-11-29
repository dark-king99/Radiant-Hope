-- Display order of product options (S, M, L…). Variants created together share a
-- timestamp, so creation time alone cannot order them.
ALTER TABLE "ProductVariant" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

-- Backfill existing rows in their creation order.
UPDATE "ProductVariant" AS variant
SET "position" = ordered.rank - 1
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "productId" ORDER BY "createdAt", "id") AS rank
  FROM "ProductVariant"
) AS ordered
WHERE variant."id" = ordered."id";

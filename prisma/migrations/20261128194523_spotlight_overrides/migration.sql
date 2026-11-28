-- CreateEnum
CREATE TYPE "SpotlightKind" AS ENUM ('PINNED', 'PROMOTION');

-- CreateTable
CREATE TABLE "SpotlightOverride" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT,
    "productId" TEXT NOT NULL,
    "kind" "SpotlightKind" NOT NULL,
    "headline" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpotlightOverride_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SpotlightOverride_categoryId_endedAt_idx" ON "SpotlightOverride"("categoryId", "endedAt");

-- CreateIndex
CREATE INDEX "SpotlightOverride_productId_idx" ON "SpotlightOverride"("productId");

-- AddForeignKey
ALTER TABLE "SpotlightOverride" ADD CONSTRAINT "SpotlightOverride_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpotlightOverride" ADD CONSTRAINT "SpotlightOverride_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpotlightOverride" ADD CONSTRAINT "SpotlightOverride_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "shopifyOrderId" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "shopifyImagesHash" TEXT,
ADD COLUMN     "shopifyProductId" TEXT,
ADD COLUMN     "shopifySyncError" TEXT,
ADD COLUMN     "shopifySyncedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ProductVariant" ADD COLUMN     "shopifyVariantId" TEXT;

-- CreateTable
CREATE TABLE "ShopifyWebhookDelivery" (
    "id" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopifyWebhookDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Order_shopifyOrderId_key" ON "Order"("shopifyOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_shopifyProductId_key" ON "Product"("shopifyProductId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_shopifyVariantId_key" ON "ProductVariant"("shopifyVariantId");


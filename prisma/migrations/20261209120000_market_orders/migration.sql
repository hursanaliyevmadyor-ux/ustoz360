-- USTOZ MARKET, 5a-bosqich (buyurtma va to'lov): materiallar buyurtmasi, buyurtma qatorlari va to'lov cheklari.
-- Faqat QO'SHIMCHA: mavjud jadvallarga (User, Payment, MarketProduct) tegmaydi; yangi jadvallar ularga havola qiladi. Ko'p marta ishga tushirsa ham xavfsiz.
-- Hamma yangi jadvalda RLS yoqilgan, siyosat yo'q (loyiha qoidasi: Supabase ochiq API'si bu jadvallarga kira olmaydi).
-- Narxlar butun so'mda. Buyurtma holati alohida saqlanmaydi: u "Payment"."status" dan olinadi (bitta haqiqat manbai).
-- Buyurtma va to'lov yozuvlari o'chirilmaydi (ON DELETE RESTRICT). Buyurtma qatoridagi narx va komissiya trigger bilan qotirilgan.

CREATE TABLE IF NOT EXISTS "MarketOrder" (
  "id" TEXT NOT NULL,
  "buyerId" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "totalUzs" INTEGER NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketOrder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketOrder_total_check" CHECK ("totalUzs" >= 0),
  CONSTRAINT "MarketOrder_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "MarketOrder_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "MarketOrder_paymentId_key" ON "MarketOrder"("paymentId");
CREATE UNIQUE INDEX IF NOT EXISTS "MarketOrder_buyerId_idempotencyKey_key" ON "MarketOrder"("buyerId", "idempotencyKey");
CREATE INDEX IF NOT EXISTS "MarketOrder_buyerId_createdAt_idx" ON "MarketOrder"("buyerId", "createdAt");
CREATE INDEX IF NOT EXISTS "MarketOrder_expiresAt_idx" ON "MarketOrder"("expiresAt");

CREATE TABLE IF NOT EXISTS "MarketOrderItem" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "unitPriceUzs" INTEGER NOT NULL,
  "commissionBps" INTEGER NOT NULL,
  "platformShareUzs" INTEGER NOT NULL,
  "sellerShareUzs" INTEGER NOT NULL,
  CONSTRAINT "MarketOrderItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketOrderItem_money_check" CHECK (
    "unitPriceUzs" >= 0 AND "commissionBps" >= 0 AND "commissionBps" <= 10000
    AND "platformShareUzs" >= 0 AND "sellerShareUzs" >= 0
    AND "platformShareUzs" + "sellerShareUzs" = "unitPriceUzs"
  ),
  CONSTRAINT "MarketOrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MarketOrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MarketProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "MarketOrderItem_orderId_productId_key" ON "MarketOrderItem"("orderId", "productId");
CREATE INDEX IF NOT EXISTS "MarketOrderItem_productId_idx" ON "MarketOrderItem"("productId");
CREATE INDEX IF NOT EXISTS "MarketOrderItem_sellerId_idx" ON "MarketOrderItem"("sellerId");

CREATE TABLE IF NOT EXISTS "PaymentReceipt" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "uploaderId" TEXT NOT NULL,
  "storagePath" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "sha256" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "rejectReason" TEXT,
  "reviewedBy" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentReceipt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentReceipt_check" CHECK ("sizeBytes" > 0 AND "status" IN ('PENDING', 'APPROVED', 'REJECTED')),
  CONSTRAINT "PaymentReceipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReceipt_paymentId_sha256_key" ON "PaymentReceipt"("paymentId", "sha256");
CREATE INDEX IF NOT EXISTS "PaymentReceipt_paymentId_createdAt_idx" ON "PaymentReceipt"("paymentId", "createdAt");
CREATE INDEX IF NOT EXISTS "PaymentReceipt_status_createdAt_idx" ON "PaymentReceipt"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "PaymentReceipt_sha256_idx" ON "PaymentReceipt"("sha256");

ALTER TABLE "MarketOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MarketOrderItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PaymentReceipt" ENABLE ROW LEVEL SECURITY;

-- Buyurtma qatori buyurtma paytida qotiriladi: narx, komissiya va sotuvchi ulushini keyin o'zgartirib bo'lmaydi (faqat qo'shiladi).
-- Funksiyada qidiruv yo'li (search_path) qat'iy bo'sh: loyiha qoidasi.
CREATE OR REPLACE FUNCTION "market_order_item_immutable"() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN RAISE EXCEPTION 'MarketOrderItem o''zgartirib bo''lmaydi: narx va komissiya buyurtma paytida qotiriladi'; END $$;
DROP TRIGGER IF EXISTS "market_order_item_no_update" ON "MarketOrderItem";
CREATE TRIGGER "market_order_item_no_update" BEFORE UPDATE ON "MarketOrderItem" FOR EACH ROW EXECUTE FUNCTION "market_order_item_immutable"();

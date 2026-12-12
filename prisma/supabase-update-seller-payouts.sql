-- USTOZ MARKET, 5b-bosqich: sotuvchiga pul chiqarish so'rovlari (qo'lda, admin orqali).
-- Faqat QO'SHIMCHA: mavjud jadvallarga tegmaydi. Ko'p marta ishga tushirsa ham xavfsiz. RLS yoqilgan, siyosat yo'q (loyiha qoidasi).
-- Bitta sotuvchida bitta ochiq (REQUESTED) so'rov: qisman noyob indeks. Summa musbat butun so'm. Yozuvlar o'chirilmaydi (RESTRICT).
CREATE TABLE IF NOT EXISTS "SellerPayout" (
  "id" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "amountUzs" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "destination" TEXT NOT NULL,
  "rejectReason" TEXT,
  "reference" TEXT,
  "processedBy" TEXT,
  "processedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SellerPayout_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SellerPayout_check" CHECK ("amountUzs" > 0 AND "status" IN ('REQUESTED', 'PAID', 'REJECTED', 'CANCELED')),
  CONSTRAINT "SellerPayout_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "SellerPayout_sellerId_createdAt_idx" ON "SellerPayout"("sellerId", "createdAt");
CREATE INDEX IF NOT EXISTS "SellerPayout_status_createdAt_idx" ON "SellerPayout"("status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "SellerPayout_one_open_key" ON "SellerPayout"("sellerId") WHERE "status" = 'REQUESTED';
ALTER TABLE "SellerPayout" ENABLE ROW LEVEL SECURITY;

-- USTOZ HAMYON (6-bosqich): UstCoin hisob daftari. Faqat QO'SHIMCHA, ko'p marta ishga tushirsa ham xavfsiz. RLS yoqilgan, siyosat yo'q.
-- Daftar o'zgarmas: UPDATE va DELETE trigger bilan taqiqlangan (funksiyada search_path bo'sh). Bitta HOLD ga bitta RELEASE/COMMIT.
CREATE TABLE IF NOT EXISTS "CoinLedger" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "delta" INTEGER NOT NULL, "type" TEXT NOT NULL, "holdId" TEXT, "service" TEXT, "ref" TEXT, "note" TEXT, "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CoinLedger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CoinLedger_check" CHECK (
    "type" IN ('GRANT', 'HOLD', 'RELEASE', 'COMMIT')
    AND (("type" = 'GRANT' AND "delta" > 0) OR ("type" = 'HOLD' AND "delta" < 0) OR ("type" = 'RELEASE' AND "delta" > 0) OR ("type" = 'COMMIT' AND "delta" = 0))
  ),
  CONSTRAINT "CoinLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "CoinLedger_userId_createdAt_idx" ON "CoinLedger"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "CoinLedger_holdId_idx" ON "CoinLedger"("holdId");
CREATE UNIQUE INDEX IF NOT EXISTS "CoinLedger_one_resolution_key" ON "CoinLedger"("holdId") WHERE "type" IN ('RELEASE', 'COMMIT');
ALTER TABLE "CoinLedger" ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION "coin_ledger_immutable"() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN RAISE EXCEPTION 'CoinLedger o''zgartirilmaydi: faqat qo''shiladi'; END $$;
DROP TRIGGER IF EXISTS "coin_ledger_no_change" ON "CoinLedger";
CREATE TRIGGER "coin_ledger_no_change" BEFORE UPDATE OR DELETE ON "CoinLedger" FOR EACH ROW EXECUTE FUNCTION "coin_ledger_immutable"();
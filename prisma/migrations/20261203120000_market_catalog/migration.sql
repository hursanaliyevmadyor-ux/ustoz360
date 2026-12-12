-- USTOZ MARKET, 3-bosqich (katalog): kategoriyalar, sotuvchi arizasi, mahsulotlar va fayl versiyalari.
-- Faqat QO'SHIMCHA: mavjud jadvallarga tegmaydi. Ko'p marta ishga tushirsa ham xavfsiz.
-- Hamma yangi jadvalda RLS yoqilgan, siyosat yo'q (loyiha qoidasi: Supabase ochiq API'si bu jadvallarga kira olmaydi).
-- Narxlar butun so'mda. Yangi Materiallar bo'limi sozlamalarda yopiq (enabled=false) bo'lib turadi.

CREATE TABLE IF NOT EXISTS "MarketCategory" (
  "id" TEXT NOT NULL,
  "parentId" TEXT,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MarketCategory_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketCategory_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MarketCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "MarketCategory_slug_key" ON "MarketCategory"("slug");
CREATE INDEX IF NOT EXISTS "MarketCategory_parentId_position_idx" ON "MarketCategory"("parentId", "position");

CREATE TABLE IF NOT EXISTS "SellerApplication" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "shopName" TEXT NOT NULL,
  "about" TEXT NOT NULL DEFAULT '',
  "consentAt" TIMESTAMP(3),
  "consentVersion" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "rejectReason" TEXT,
  "reviewedBy" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SellerApplication_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SellerApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "SellerApplication_userId_key" ON "SellerApplication"("userId");
CREATE INDEX IF NOT EXISTS "SellerApplication_status_createdAt_idx" ON "SellerApplication"("status", "createdAt");

CREATE TABLE IF NOT EXISTS "MarketProduct" (
  "id" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "subject" TEXT,
  "grade" TEXT,
  "topic" TEXT,
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "searchText" TEXT NOT NULL DEFAULT '',
  "format" TEXT NOT NULL,
  "pageCount" INTEGER,
  "proposedPriceUzs" INTEGER NOT NULL DEFAULT 0,
  "priceUzs" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "rejectReason" TEXT,
  "coverPath" TEXT,
  "publishedAt" TIMESTAMP(3),
  "salesCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MarketProduct_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketProduct_price_check" CHECK ("priceUzs" >= 0 AND "proposedPriceUzs" >= 0 AND "salesCount" >= 0),
  CONSTRAINT "MarketProduct_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "MarketProduct_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "MarketCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "MarketProduct_slug_key" ON "MarketProduct"("slug");
CREATE INDEX IF NOT EXISTS "MarketProduct_status_publishedAt_idx" ON "MarketProduct"("status", "publishedAt");
CREATE INDEX IF NOT EXISTS "MarketProduct_categoryId_status_idx" ON "MarketProduct"("categoryId", "status");
CREATE INDEX IF NOT EXISTS "MarketProduct_sellerId_idx" ON "MarketProduct"("sellerId");

CREATE TABLE IF NOT EXISTS "ProductFile" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "role" TEXT NOT NULL,
  "storagePath" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "sha256" TEXT NOT NULL,
  "pageCount" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductFile_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductFile_check" CHECK ("version" >= 1 AND "sizeBytes" > 0),
  CONSTRAINT "ProductFile_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MarketProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ProductFile_productId_version_role_key" ON "ProductFile"("productId", "version", "role");
CREATE INDEX IF NOT EXISTS "ProductFile_productId_role_version_idx" ON "ProductFile"("productId", "role", "version");
CREATE INDEX IF NOT EXISTS "ProductFile_sha256_idx" ON "ProductFile"("sha256");

ALTER TABLE "MarketCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SellerApplication" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MarketProduct" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProductFile" ENABLE ROW LEVEL SECURITY;

-- Boshlang'ich kategoriyalar (14 ta asosiy, 73 ta kichik). Admin keyin o'zgartira, yashira va yangisini qo'sha oladi.
INSERT INTO "MarketCategory" ("id", "parentId", "slug", "name", "position", "updatedAt") VALUES
  ('mc_dars-ishlanmalari', NULL, 'dars-ishlanmalari', 'Dars ishlanmalari', 10, CURRENT_TIMESTAMP),
  ('mc_taqdimotlar', NULL, 'taqdimotlar', 'Taqdimotlar', 20, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash', NULL, 'testlar-va-baholash', 'Testlar va baholash', 30, CURRENT_TIMESTAMP),
  ('mc_korgazmali-materiallar', NULL, 'korgazmali-materiallar', 'Ko''rgazmali materiallar', 40, CURRENT_TIMESTAMP),
  ('mc_ish-varaqlari', NULL, 'ish-varaqlari', 'Ish varaqlari', 50, CURRENT_TIMESTAMP),
  ('mc_metodik-qollanmalar', NULL, 'metodik-qollanmalar', 'Metodik qo''llanmalar', 60, CURRENT_TIMESTAMP),
  ('mc_elektron-kitoblar', NULL, 'elektron-kitoblar', 'Elektron kitoblar', 70, CURRENT_TIMESTAMP),
  ('mc_talimiy-oyinlar', NULL, 'talimiy-oyinlar', 'Ta''limiy o''yinlar', 80, CURRENT_TIMESTAMP),
  ('mc_video-va-audio', NULL, 'video-va-audio', 'Video va audio', 90, CURRENT_TIMESTAMP),
  ('mc_tarbiyaviy-tadbirlar', NULL, 'tarbiyaviy-tadbirlar', 'Tarbiyaviy tadbirlar', 100, CURRENT_TIMESTAMP),
  ('mc_maktab-hujjatlari', NULL, 'maktab-hujjatlari', 'Maktab hujjatlari', 110, CURRENT_TIMESTAMP),
  ('mc_inklyuziv-resurslar', NULL, 'inklyuziv-resurslar', 'Inklyuziv resurslar', 120, CURRENT_TIMESTAMP),
  ('mc_steam-va-loyihalar', NULL, 'steam-va-loyihalar', 'STEAM va loyihalar', 130, CURRENT_TIMESTAMP),
  ('mc_dizayn-va-bezaklar', NULL, 'dizayn-va-bezaklar', 'Dizayn va bezaklar', 140, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "MarketCategory" ("id", "parentId", "slug", "name", "position", "updatedAt") VALUES
  ('mc_dars-ishlanmalari--kunlik-dars', 'mc_dars-ishlanmalari', 'dars-ishlanmalari--kunlik-dars', 'Kunlik dars ishlanmasi', 10, CURRENT_TIMESTAMP),
  ('mc_dars-ishlanmalari--ochiq-dars', 'mc_dars-ishlanmalari', 'dars-ishlanmalari--ochiq-dars', 'Ochiq dars', 20, CURRENT_TIMESTAMP),
  ('mc_dars-ishlanmalari--konspekt', 'mc_dars-ishlanmalari', 'dars-ishlanmalari--konspekt', 'Dars konspekti', 30, CURRENT_TIMESTAMP),
  ('mc_dars-ishlanmalari--integratsion-dars', 'mc_dars-ishlanmalari', 'dars-ishlanmalari--integratsion-dars', 'Integratsion dars', 40, CURRENT_TIMESTAMP),
  ('mc_dars-ishlanmalari--dars-rejasi', 'mc_dars-ishlanmalari', 'dars-ishlanmalari--dars-rejasi', 'Dars rejasi', 50, CURRENT_TIMESTAMP),
  ('mc_dars-ishlanmalari--togarak', 'mc_dars-ishlanmalari', 'dars-ishlanmalari--togarak', 'To''garak ishlanmalari', 60, CURRENT_TIMESTAMP),
  ('mc_taqdimotlar--powerpoint', 'mc_taqdimotlar', 'taqdimotlar--powerpoint', 'PowerPoint slaydlar', 10, CURRENT_TIMESTAMP),
  ('mc_taqdimotlar--interfaol-taqdimot', 'mc_taqdimotlar', 'taqdimotlar--interfaol-taqdimot', 'Interfaol taqdimot', 20, CURRENT_TIMESTAMP),
  ('mc_taqdimotlar--vizual-slaydlar', 'mc_taqdimotlar', 'taqdimotlar--vizual-slaydlar', 'Vizual slaydlar', 30, CURRENT_TIMESTAMP),
  ('mc_taqdimotlar--taqdimot-shablonlari', 'mc_taqdimotlar', 'taqdimotlar--taqdimot-shablonlari', 'Taqdimot shablonlari', 40, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--mavzuli-test', 'mc_testlar-va-baholash', 'testlar-va-baholash--mavzuli-test', 'Mavzuli test', 10, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--attestatsiya-testlari', 'mc_testlar-va-baholash', 'testlar-va-baholash--attestatsiya-testlari', 'Attestatsiya testlari', 20, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--milliy-sertifikat', 'mc_testlar-va-baholash', 'testlar-va-baholash--milliy-sertifikat', 'Milliy sertifikat testlari', 30, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--y1-testlar', 'mc_testlar-va-baholash', 'testlar-va-baholash--y1-testlar', 'Y-1 testlar', 40, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--vy1-testlar', 'mc_testlar-va-baholash', 'testlar-va-baholash--vy1-testlar', 'V-Y-1 testlar', 50, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--y2-moslashtirish', 'mc_testlar-va-baholash', 'testlar-va-baholash--y2-moslashtirish', 'Y-2 moslashtirish testlari', 60, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--o1-ochiq', 'mc_testlar-va-baholash', 'testlar-va-baholash--o1-ochiq', 'O-1 ochiq testlar', 70, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--diagnostika-testlari', 'mc_testlar-va-baholash', 'testlar-va-baholash--diagnostika-testlari', 'Diagnostika testlari', 80, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--nazorat-ishlari', 'mc_testlar-va-baholash', 'testlar-va-baholash--nazorat-ishlari', 'Nazorat ishlari', 90, CURRENT_TIMESTAMP),
  ('mc_testlar-va-baholash--baholash-rubrikalari', 'mc_testlar-va-baholash', 'testlar-va-baholash--baholash-rubrikalari', 'Baholash rubrikalari', 100, CURRENT_TIMESTAMP),
  ('mc_korgazmali-materiallar--plakat-poster', 'mc_korgazmali-materiallar', 'korgazmali-materiallar--plakat-poster', 'Plakat va poster', 10, CURRENT_TIMESTAMP),
  ('mc_korgazmali-materiallar--didaktik-kartochkalar', 'mc_korgazmali-materiallar', 'korgazmali-materiallar--didaktik-kartochkalar', 'Didaktik kartochkalar', 20, CURRENT_TIMESTAMP),
  ('mc_korgazmali-materiallar--jadvallar', 'mc_korgazmali-materiallar', 'korgazmali-materiallar--jadvallar', 'Jadvallar', 30, CURRENT_TIMESTAMP),
  ('mc_korgazmali-materiallar--diagramma-sxemalar', 'mc_korgazmali-materiallar', 'korgazmali-materiallar--diagramma-sxemalar', 'Diagramma va sxemalar', 40, CURRENT_TIMESTAMP),
  ('mc_korgazmali-materiallar--sonli-modellar', 'mc_korgazmali-materiallar', 'korgazmali-materiallar--sonli-modellar', 'Sonli modellar', 50, CURRENT_TIMESTAMP),
  ('mc_korgazmali-materiallar--tarqatma-korgazmalar', 'mc_korgazmali-materiallar', 'korgazmali-materiallar--tarqatma-korgazmalar', 'Tarqatma ko''rgazmalar', 60, CURRENT_TIMESTAMP),
  ('mc_ish-varaqlari--mustaqil-ish', 'mc_ish-varaqlari', 'ish-varaqlari--mustaqil-ish', 'Mustaqil ish', 10, CURRENT_TIMESTAMP),
  ('mc_ish-varaqlari--uy-vazifasi', 'mc_ish-varaqlari', 'ish-varaqlari--uy-vazifasi', 'Uy vazifasi', 20, CURRENT_TIMESTAMP),
  ('mc_ish-varaqlari--mashqlar', 'mc_ish-varaqlari', 'ish-varaqlari--mashqlar', 'Mashqlar to''plami', 30, CURRENT_TIMESTAMP),
  ('mc_ish-varaqlari--differensial-topshiriqlar', 'mc_ish-varaqlari', 'ish-varaqlari--differensial-topshiriqlar', 'Differensial topshiriqlar', 40, CURRENT_TIMESTAMP),
  ('mc_ish-varaqlari--mustahkamlash', 'mc_ish-varaqlari', 'ish-varaqlari--mustahkamlash', 'Mustahkamlash', 50, CURRENT_TIMESTAMP),
  ('mc_metodik-qollanmalar--oqitish-metodikasi', 'mc_metodik-qollanmalar', 'metodik-qollanmalar--oqitish-metodikasi', 'O''qitish metodikasi', 10, CURRENT_TIMESTAMP),
  ('mc_metodik-qollanmalar--interfaol-metodlar', 'mc_metodik-qollanmalar', 'metodik-qollanmalar--interfaol-metodlar', 'Interfaol metodlar', 20, CURRENT_TIMESTAMP),
  ('mc_metodik-qollanmalar--pedagogika', 'mc_metodik-qollanmalar', 'metodik-qollanmalar--pedagogika', 'Pedagogika', 30, CURRENT_TIMESTAMP),
  ('mc_metodik-qollanmalar--kasb-standarti', 'mc_metodik-qollanmalar', 'metodik-qollanmalar--kasb-standarti', 'Kasb standarti', 40, CURRENT_TIMESTAMP),
  ('mc_metodik-qollanmalar--baholash-metodikasi', 'mc_metodik-qollanmalar', 'metodik-qollanmalar--baholash-metodikasi', 'Baholash metodikasi', 50, CURRENT_TIMESTAMP),
  ('mc_elektron-kitoblar--mualliflik-qollanmalari', 'mc_elektron-kitoblar', 'elektron-kitoblar--mualliflik-qollanmalari', 'Mualliflik qo''llanmalari', 10, CURRENT_TIMESTAMP),
  ('mc_elektron-kitoblar--hikoyalar', 'mc_elektron-kitoblar', 'elektron-kitoblar--hikoyalar', 'Hikoyalar', 20, CURRENT_TIMESTAMP),
  ('mc_elektron-kitoblar--oqish-matnlari', 'mc_elektron-kitoblar', 'elektron-kitoblar--oqish-matnlari', 'O''qish matnlari', 30, CURRENT_TIMESTAMP),
  ('mc_elektron-kitoblar--mashqlar-kitoblari', 'mc_elektron-kitoblar', 'elektron-kitoblar--mashqlar-kitoblari', 'Mashqlar kitoblari', 40, CURRENT_TIMESTAMP),
  ('mc_talimiy-oyinlar--didaktik-oyin', 'mc_talimiy-oyinlar', 'talimiy-oyinlar--didaktik-oyin', 'Didaktik o''yin', 10, CURRENT_TIMESTAMP),
  ('mc_talimiy-oyinlar--viktorina', 'mc_talimiy-oyinlar', 'talimiy-oyinlar--viktorina', 'Viktorina', 20, CURRENT_TIMESTAMP),
  ('mc_talimiy-oyinlar--krossvord', 'mc_talimiy-oyinlar', 'talimiy-oyinlar--krossvord', 'Krossvord', 30, CURRENT_TIMESTAMP),
  ('mc_talimiy-oyinlar--kartochkali-oyinlar', 'mc_talimiy-oyinlar', 'talimiy-oyinlar--kartochkali-oyinlar', 'Kartochkali o''yinlar', 40, CURRENT_TIMESTAMP),
  ('mc_talimiy-oyinlar--interfaol-oyinlar', 'mc_talimiy-oyinlar', 'talimiy-oyinlar--interfaol-oyinlar', 'Interfaol o''yinlar', 50, CURRENT_TIMESTAMP),
  ('mc_video-va-audio--videodars', 'mc_video-va-audio', 'video-va-audio--videodars', 'Videodars', 10, CURRENT_TIMESTAMP),
  ('mc_video-va-audio--videoqollanma', 'mc_video-va-audio', 'video-va-audio--videoqollanma', 'Videoqo''llanma', 20, CURRENT_TIMESTAMP),
  ('mc_video-va-audio--audio-mashq', 'mc_video-va-audio', 'video-va-audio--audio-mashq', 'Audio mashq', 30, CURRENT_TIMESTAMP),
  ('mc_video-va-audio--talaffuz', 'mc_video-va-audio', 'video-va-audio--talaffuz', 'Talaffuz materiallari', 40, CURRENT_TIMESTAMP),
  ('mc_tarbiyaviy-tadbirlar--sinf-soati', 'mc_tarbiyaviy-tadbirlar', 'tarbiyaviy-tadbirlar--sinf-soati', 'Sinf soati', 10, CURRENT_TIMESTAMP),
  ('mc_tarbiyaviy-tadbirlar--bayram-ssenariysi', 'mc_tarbiyaviy-tadbirlar', 'tarbiyaviy-tadbirlar--bayram-ssenariysi', 'Bayram ssenariysi', 20, CURRENT_TIMESTAMP),
  ('mc_tarbiyaviy-tadbirlar--tadbir-ishlanmasi', 'mc_tarbiyaviy-tadbirlar', 'tarbiyaviy-tadbirlar--tadbir-ishlanmasi', 'Tadbir ishlanmasi', 30, CURRENT_TIMESTAMP),
  ('mc_tarbiyaviy-tadbirlar--ota-onalar-yigilishi', 'mc_tarbiyaviy-tadbirlar', 'tarbiyaviy-tadbirlar--ota-onalar-yigilishi', 'Ota-onalar yig''ilishi', 40, CURRENT_TIMESTAMP),
  ('mc_maktab-hujjatlari--ish-rejasi', 'mc_maktab-hujjatlari', 'maktab-hujjatlari--ish-rejasi', 'Ish rejasi', 10, CURRENT_TIMESTAMP),
  ('mc_maktab-hujjatlari--kalendar-tematik-reja', 'mc_maktab-hujjatlari', 'maktab-hujjatlari--kalendar-tematik-reja', 'Kalendar-tematik reja', 20, CURRENT_TIMESTAMP),
  ('mc_maktab-hujjatlari--kuzatuv-varaqasi', 'mc_maktab-hujjatlari', 'maktab-hujjatlari--kuzatuv-varaqasi', 'Kuzatuv varaqasi', 30, CURRENT_TIMESTAMP),
  ('mc_maktab-hujjatlari--hisobot', 'mc_maktab-hujjatlari', 'maktab-hujjatlari--hisobot', 'Hisobot', 40, CURRENT_TIMESTAMP),
  ('mc_maktab-hujjatlari--baholash-blankasi', 'mc_maktab-hujjatlari', 'maktab-hujjatlari--baholash-blankasi', 'Baholash blankasi', 50, CURRENT_TIMESTAMP),
  ('mc_inklyuziv-resurslar--moslashtirilgan-topshiriqlar', 'mc_inklyuziv-resurslar', 'inklyuziv-resurslar--moslashtirilgan-topshiriqlar', 'Moslashtirilgan topshiriqlar', 10, CURRENT_TIMESTAMP),
  ('mc_inklyuziv-resurslar--katta-shrift', 'mc_inklyuziv-resurslar', 'inklyuziv-resurslar--katta-shrift', 'Katta shriftli materiallar', 20, CURRENT_TIMESTAMP),
  ('mc_inklyuziv-resurslar--vizual-korsatma', 'mc_inklyuziv-resurslar', 'inklyuziv-resurslar--vizual-korsatma', 'Vizual ko''rsatma', 30, CURRENT_TIMESTAMP),
  ('mc_inklyuziv-resurslar--tts-matni', 'mc_inklyuziv-resurslar', 'inklyuziv-resurslar--tts-matni', 'TTS matni', 40, CURRENT_TIMESTAMP),
  ('mc_inklyuziv-resurslar--udl-materiallari', 'mc_inklyuziv-resurslar', 'inklyuziv-resurslar--udl-materiallari', 'UDL materiallari', 50, CURRENT_TIMESTAMP),
  ('mc_steam-va-loyihalar--steam-topshiriqlari', 'mc_steam-va-loyihalar', 'steam-va-loyihalar--steam-topshiriqlari', 'STEAM topshiriqlari', 10, CURRENT_TIMESTAMP),
  ('mc_steam-va-loyihalar--xavfsiz-tajribalar', 'mc_steam-va-loyihalar', 'steam-va-loyihalar--xavfsiz-tajribalar', 'Xavfsiz tajribalar', 20, CURRENT_TIMESTAMP),
  ('mc_steam-va-loyihalar--loyiha-ishlanmalari', 'mc_steam-va-loyihalar', 'steam-va-loyihalar--loyiha-ishlanmalari', 'Loyiha ishlanmalari', 30, CURRENT_TIMESTAMP),
  ('mc_steam-va-loyihalar--tadqiqot-varaqlari', 'mc_steam-va-loyihalar', 'steam-va-loyihalar--tadqiqot-varaqlari', 'Tadqiqot varaqlari', 40, CURRENT_TIMESTAMP),
  ('mc_dizayn-va-bezaklar--sertifikat', 'mc_dizayn-va-bezaklar', 'dizayn-va-bezaklar--sertifikat', 'Sertifikat', 10, CURRENT_TIMESTAMP),
  ('mc_dizayn-va-bezaklar--diplom', 'mc_dizayn-va-bezaklar', 'dizayn-va-bezaklar--diplom', 'Diplom', 20, CURRENT_TIMESTAMP),
  ('mc_dizayn-va-bezaklar--tashakkurnoma', 'mc_dizayn-va-bezaklar', 'dizayn-va-bezaklar--tashakkurnoma', 'Tashakkurnoma', 30, CURRENT_TIMESTAMP),
  ('mc_dizayn-va-bezaklar--sinf-bezaklari', 'mc_dizayn-va-bezaklar', 'dizayn-va-bezaklar--sinf-bezaklari', 'Sinf bezaklari', 40, CURRENT_TIMESTAMP),
  ('mc_dizayn-va-bezaklar--taqvim-yorliq', 'mc_dizayn-va-bezaklar', 'dizayn-va-bezaklar--taqvim-yorliq', 'Taqvim va yorliqlar', 50, CURRENT_TIMESTAMP),
  ('mc_dizayn-va-bezaklar--banner-shablonlari', 'mc_dizayn-va-bezaklar', 'dizayn-va-bezaklar--banner-shablonlari', 'E''lon va banner shablonlari', 60, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

/**
 * Faqat MAHALLIY sinov uchun: Google/Telegram'siz tizimga kirish imkonini beruvchi sinov foydalanuvchisi.
 *   npx tsx --env-file=.env.local prisma/dev-test-user.ts          -> foydalanuvchi + sessiya tokenini chiqaradi
 *   npx tsx --env-file=.env.local prisma/dev-test-user.ts --admin  -> admin roli bilan
 *   npx tsx --env-file=.env.local prisma/dev-test-user.ts --second --seller -> tasdiqlangan sotuvchi (materiallar sahifalarini sinash uchun)
 *   npx tsx --env-file=.env.local prisma/dev-test-user.ts --second --seller --product -> shu sotuvchining sotuvdagi sinov materiali (mahsulot sahifasi va savatcha uchun)
 *   npx tsx --env-file=.env.local prisma/dev-test-user.ts --remove -> sinov foydalanuvchisi va uning ma'lumotlarini o'chiradi (materiallari, buyurtmalari va cheklari ham)
 * Brauzerda: document.cookie = "u360_session=<TOKEN>; path=/"
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { deleteTestOrders } from "../src/server/realdb-util";

const db = new PrismaClient();
// --second: ikkinchi sinov foydalanuvchisi (masalan, xaridor); --remove ikkalasini ham o'chiradi.
const SECOND = process.argv.includes("--second");
// --telegram: Telegram bilan bog'langan sinov foydalanuvchisi (Mini App kirishini sinash uchun); imzolangan initData ham chiqariladi.
const TELEGRAM = process.argv.includes("--telegram");
const TG_ID = "91000050";
const EMAIL = TELEGRAM ? "mashq-sinov-tg@example.invalid" : SECOND ? "mashq-sinov2@example.invalid" : "mashq-sinov@example.invalid";

async function main() {
  const existing = await db.user.findUnique({ where: { email: EMAIL } });
  if (process.argv.includes("--remove")) {
    // Javoblar, sessiyalar, kurslar, to'lovlar, sinflar va hujjatlar foydalanuvchi o'chganda kaskad bilan o'chadi.
    const emails = ["mashq-sinov@example.invalid", "mashq-sinov2@example.invalid", "mashq-sinov-tg@example.invalid"];
    // Material buyurtmalari, cheklar va ularning to'lovlari (Restrict bog'lanishlar) AVVAL, hamma sinov foydalanuvchisi uchun birdan:
    // bir sinov foydalanuvchisining materialini boshqasi sotib olgan bo'lishi mumkin. Haqiqiy foydalanuvchining buyurtmasi bo'lsa, material
    // o'chirilmaydi va skript xato bilan to'xtaydi (haqiqiy xarid yozuvlari yo'qolmasin).
    const found = await db.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
    await deleteTestOrders(db, found.map((f) => f.id));
    for (const email of emails) {
      const u = await db.user.findUnique({ where: { email } });
      if (!u) { console.log(`${email}: yo'q.`); continue; }
      await db.marketProduct.deleteMany({ where: { sellerId: u.id } }); // sotuvchi o'chirilishidan oldin (Restrict); fayl qatorlari kaskad bilan
      await db.questionReport.deleteMany({ where: { userId: u.id } });
      await db.auditLog.deleteMany({ where: { userId: u.id } });
      await db.user.delete({ where: { id: u.id } });
      console.log(`${email}: o'chirildi.`);
    }
    return;
  }
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET topilmadi.");
  const admin = process.argv.includes("--admin");
  const user = existing ?? await db.user.create({
    data: {
      email: EMAIL, name: "Sinov Foydalanuvchi", googleSub: TELEGRAM ? "dev-test-mashq-tg" : SECOND ? "dev-test-mashq-2" : "dev-test-mashq", emailVerifiedAt: new Date(),
      ...(TELEGRAM && { telegramId: TG_ID, phone: "+998900000050" }),
      roles: { create: { role: admin ? "ADMIN" : "TEACHER" } },
      profile: { create: { onboardedAt: new Date(), region: "Toshkent", district: "Yunusobod" } },
    },
  });
  if (admin && !(await db.userRole.findFirst({ where: { userId: user.id, role: "ADMIN" } }))) await db.userRole.create({ data: { userId: user.id, role: "ADMIN" } });
  // --seller: tasdiqlangan sotuvchi arizasi (material yuklashni sinash uchun). Ariza bevosita yoziladi: haqiqiy adminlarga bildirishnoma ketmaydi.
  if (process.argv.includes("--seller")) {
    await db.sellerApplication.upsert({
      where: { userId: user.id },
      update: { status: "APPROVED" },
      create: { userId: user.id, shopName: "Sinov do'koni", status: "APPROVED", consentAt: new Date(), consentVersion: "dev-test", reviewedAt: new Date() },
    });
    console.log("SELLER=APPROVED");
  }
  // --product: sotuvdagi (ON_SALE) sinov materiali: mahsulot sahifasi va savatchani ko'rish uchun (--seller kerak). Bevosita bazaga yoziladi
  // (adminlarga bildirishnoma ketmaydi); fayllar STORAGE_LOCAL_DIR ga yoziladi. Bo'lim sozlamasi (materials.enabled) o'zgartirilmaydi:
  // u yopiq bo'lsa material faqat egasi va adminga ko'rinadi. --remove materialni o'chiradi; ombordagi fayllarni (.data/storage/market) qo'lda o'chiring.
  if (process.argv.includes("--product")) {
    const dir = process.env.STORAGE_LOCAL_DIR;
    if (!process.argv.includes("--seller")) throw new Error("--product uchun --seller ham kerak.");
    if (!dir) throw new Error("STORAGE_LOCAL_DIR topilmadi (.env.local).");
    const title = "Sinov: 5-sinf matematika nazorat ishi";
    const had = await db.marketProduct.findFirst({ where: { sellerId: user.id, title } });
    if (had) console.log(`PRODUCT_SLUG=${had.slug}\nPRODUCT_ID=${had.id}`);
    else {
      const cat = await db.marketCategory.findFirst({ where: { active: true, parentId: { not: null }, parent: { active: true } }, orderBy: [{ position: "asc" }, { name: "asc" }] });
      if (!cat) throw new Error("Faol kichik kategoriya topilmadi.");
      const slug = `sinov-material-${randomBytes(3).toString("hex")}`;
      const main = Buffer.from("sinov asosiy fayl (haqiqiy hujjat emas)");
      const preview = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 150] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n4 0 obj\n<< /Length 44 >>\nstream\nBT /F1 18 Tf 20 70 Td (Sinov namunasi) Tj ET\nendstream\nendobj\n5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\ntrailer\n<< /Root 1 0 R /Size 6 >>\n%%EOF\n", "latin1");
      const put = async (name: string, bytes: Buffer) => { const f = join(dir, "market", slug, name); await mkdir(dirname(f), { recursive: true }); await writeFile(f, bytes); };
      await put("main.docx", main); await put("preview.pdf", preview);
      const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
      const created = await db.marketProduct.create({
        data: {
          sellerId: user.id, categoryId: cat.id, slug, title, description: "Choraklik nazorat ishi: 2 variant, javoblar va baholash mezonlari bilan.\nSinov uchun yaratilgan material.",
          subject: "Matematika", grade: "5-sinf", topic: "Kasrlar", tags: ["nazorat ishi", "chorak", "test"], format: "docx", pageCount: 4,
          proposedPriceUzs: 12000, priceUzs: 9000, status: "ON_SALE", publishedAt: new Date(),
          files: { create: [
            { role: "MAIN", version: 1, storagePath: `market/${slug}/main.docx`, originalName: "nazorat-ishi.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", sizeBytes: main.length, sha256: sha(main), pageCount: 4 },
            { role: "PREVIEW", version: 1, storagePath: `market/${slug}/preview.pdf`, originalName: "namuna.pdf", mime: "application/pdf", sizeBytes: preview.length, sha256: sha(preview), pageCount: 1 },
          ] },
        },
      });
      console.log(`PRODUCT_SLUG=${slug}\nPRODUCT_ID=${created.id}`);
    }
  }
  const token = randomBytes(32).toString("base64url");
  await db.authSession.create({ data: { tokenHash: createHmac("sha256", secret).update(token).digest("hex"), userId: user.id, expiresAt: new Date(Date.now() + 86_400_000) } });
  console.log(`TOKEN=${token}`);
  if (TELEGRAM) {
    const { signInitData } = await import("../src/server/bot/webapp");
    const botToken = process.env.TELEGRAM_BOT_TOKEN ?? "1:e2e";
    const initData = signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: "AAE2E", user: JSON.stringify({ id: Number(TG_ID), first_name: "Sinov" }) }, botToken);
    console.log(`INITDATA=${initData}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());

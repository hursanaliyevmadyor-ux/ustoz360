import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { searchDocument } from "./materiallogic";

/**
 * HAQIQIY BAZADA sinov (foydalanuvchi ruxsati bilan): Materiallar bo'limi: sotuvchi arizasi, admin qarori, katalog qidiruvi.
 * Faqat REAL_DB_TESTS=1 va DATABASE_URL bo'lganda ishlaydi, aks holda o'tkazib yuboriladi. Ishga tushirish: `npm run test:realdb`.
 *
 * Xavfsizlik qoidalari (payments.realdb.test.ts bilan bir xil):
 * - faqat shu sinov yaratgan qatorlar ishlatiladi: email "realdb-test-<belgi>-...@example.invalid", mahsulot slug'i "realdb-<belgi>-...";
 * - oxirida (xato bo'lsa ham) hammasi o'chiriladi: avval mahsulotlar (sotuvchiga Restrict), audit yozuvlari, keyin foydalanuvchilar (ariza ular bilan ketadi);
 *   tozalash tarmoq xatosida qayta uriniladi; oldingi uzilgan sinovdan qolgan (1 soatdan eski) sinov qatorlari ham tozalanadi;
 * - bildirishnomalar va sozlamalar soxtalashtirilgan: haqiqiy foydalanuvchilarga xabar bormaydi, sozlama o'qilmaydi/o'zgartirilmaydi;
 * - kategoriyalar (14 ta asosiy) faqat o'qiladi, o'zgartirilmaydi;
 * - pooler uzilishi (tarmoq) bo'lsa test yangi ma'lumot bilan qayta yuritiladi (realdb-util.ts); mantiqiy xato qayta yuritilmaydi.
 */
const ON = process.env.REAL_DB_TESTS === "1" && Boolean(process.env.DATABASE_URL);
const T = 180_000;

const mocked = vi.hoisted(() => ({ enabled: true, notify: vi.fn(async (..._a: unknown[]) => {}) }));
vi.mock("./notify", () => ({ notify: mocked.notify }));
vi.mock("./settings", () => ({
  getSetting: vi.fn(async () => ({ enabled: mocked.enabled, commissionBps: 1500, minPriceUzs: 0, maxFileMb: 4 })),
  setSetting: vi.fn(async (_k: string, v: unknown) => v),
}));

import { adminApplications, catalog, categoryTree, myApplication, requireSeller, reviewApplication, saveApplication, submitApplication } from "./materials";
import { INFRA_RETRY, raceWithRetry, sweepStale, withInfraRetry } from "./realdb-util";

const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let seq = 0; // har chaqiruvda yangi qiymat: test tarmoq xatosidan keyin qayta yuritilsa, oldingi urinish qoldig'i bilan to'qnashmaydi
const mail = (n: string) => `realdb-test-${tag}-${n}-${++seq}@example.invalid`;
const form = (shopName: string, consent = true, about = "") => ({ shopName: `__TEST__ ${shopName}`, about, consent });

describe.skipIf(!ON)("materiallar bo'limi: HAQIQIY BAZA (sinov foydalanuvchilari, oxirida o'chiriladi)", { retry: INFRA_RETRY }, () => {
  const user = async (n: string) => (await db.user.create({ data: { email: mail(n), name: `__TEST__ ${n}` } })).id;
  const appId = async (userId: string) => (await myApplication(userId)).application!.id;
  const submitted = async (n: string) => { const id = await user(n); await saveApplication(id, form(n)); await submitApplication(id); return id; };

  async function cleanup() {
    const users = await db.user.findMany({ where: { email: { startsWith: `realdb-test-${tag}-` } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await db.marketProduct.deleteMany({ where: { sellerId: { in: ids } } }); // sotuvchi o'chirilishidan oldin (Restrict)
    await db.auditLog.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } }); // ariza va bildirishnomalar ular bilan birga o'chadi
  }
  beforeAll(async () => { const n = await withInfraRetry(() => sweepStale(db)); if (n) console.info(`Oldingi uzilgan sinovdan qolgan ${n} ta sinov foydalanuvchisi tozalandi.`); }, T);
  afterAll(() => withInfraRetry(cleanup), T);

  it("kategoriyalar: 14 ta asosiy bo'lim, ikki darajali daraxt faol kategoriyalarning hammasini o'z ichiga oladi", async () => {
    const tree = await categoryTree();
    expect(tree).toHaveLength(14);
    expect(tree.reduce((n, c) => n + 1 + c.children.length, 0)).toBe(await db.marketCategory.count({ where: { active: true } }));
  }, T);

  it("ariza: rozilik shart; yuborilgach o'zgartirib va qayta yuborib bo'lmaydi; tasdiqlanmaguncha sotuvchi emas", async () => {
    const u = await user("s1");
    expect((await myApplication(u)).application).toBeNull();
    expect((await saveApplication(u, form("Birinchi", false))).application).toMatchObject({ status: "DRAFT", consent: false });
    await expect(submitApplication(u)).rejects.toMatchObject({ status: 400, code: "consent_required" });
    await saveApplication(u, form("Birinchi", true, "Matematika, 5–9 sinf"));
    await expect(requireSeller(u)).rejects.toMatchObject({ status: 403 });
    expect((await submitApplication(u)).application.status).toBe("SUBMITTED");
    await expect(submitApplication(u)).rejects.toMatchObject({ status: 409 });
    await expect(saveApplication(u, form("Boshqa nom"))).rejects.toMatchObject({ status: 409 });
    await expect(requireSeller(u)).rejects.toMatchObject({ status: 403 });
    expect((await db.sellerApplication.findUnique({ where: { userId: u } }))?.consentVersion).toBeTruthy();
  }, T);

  it("admin qarori: tasdiqlash → to'xtatish → tiklash; har bir amal auditda; noto'g'ri o'tish 409", async () => {
    const u = await submitted("s2"); const admin = await user("admin2"); const id = await appId(u);
    expect(await reviewApplication(admin, id, { action: "approve" })).toEqual({ ok: true, status: "APPROVED" });
    expect(await requireSeller(u)).toMatchObject({ status: "APPROVED" });
    await expect(reviewApplication(admin, id, { action: "approve" })).rejects.toMatchObject({ status: 409 });
    await expect(reviewApplication(admin, id, { action: "restore" })).rejects.toMatchObject({ status: 409 });
    await reviewApplication(admin, id, { action: "suspend", reason: "Sinov: qoida buzilishi" });
    await expect(requireSeller(u)).rejects.toMatchObject({ status: 403 });
    expect((await myApplication(u)).application).toMatchObject({ status: "SUSPENDED", rejectReason: "Sinov: qoida buzilishi" });
    await reviewApplication(admin, id, { action: "restore" });
    expect(await requireSeller(u)).toMatchObject({ status: "APPROVED" });
    expect(await db.auditLog.count({ where: { userId: admin, action: { startsWith: "materials.seller_" } } })).toBe(3);
    expect(mocked.notify).toHaveBeenCalledWith(u, expect.objectContaining({ title: expect.stringContaining("tasdiqlandi") }));
  }, T);

  it("rad etilgan ariza sabab bilan qaytadi, foydalanuvchi tuzatib qayta yuboradi; tekshiruvdan keyin ham rad etish mumkin", async () => {
    const u = await submitted("s3"); const admin = await user("admin3"); const id = await appId(u);
    await reviewApplication(admin, id, { action: "start" });
    expect((await myApplication(u)).application?.status).toBe("REVIEW");
    await reviewApplication(admin, id, { action: "reject", reason: "Ma'lumot yetarli emas" });
    expect((await myApplication(u)).application).toMatchObject({ status: "REJECTED", rejectReason: "Ma'lumot yetarli emas" });
    await expect(requireSeller(u)).rejects.toMatchObject({ status: 403 });
    await saveApplication(u, form("Tuzatilgan"));
    expect((await submitApplication(u)).application).toMatchObject({ status: "SUBMITTED", rejectReason: null });
  }, T);

  it("bir vaqtda 6 ta 'tasdiqlash': faqat bittasi o'tadi, qolganlari 409", async () => {
    // Tarmoq xatosi (pooler) chiqqan urinish yaroqsiz: yangi ma'lumot bilan qaytadan; mantiqiy xato darhol xato (realdb-util.ts).
    const { ctx, results: r } = await raceWithRetry(async () => {
      const u = await submitted("s4"); const admin = await user("admin4"); const id = await appId(u);
      await Promise.all(Array.from({ length: 6 }, () => db.$queryRaw`select 1`)); // ulanishlar oldindan ochiladi
      return { ctx: { u }, results: await Promise.allSettled(Array.from({ length: 6 }, () => reviewApplication(admin, id, { action: "approve" }))) };
    });
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const fail = r.filter((x): x is PromiseRejectedResult => x.status === "rejected").map((x) => x.reason as { status?: number; code?: string; message?: string });
    expect(fail.map((x) => x.status ?? `${x.code ?? ""} ${String(x.message).slice(-160)}`)).toEqual(Array(5).fill(409));
    expect((await myApplication(ctx.u)).application?.status).toBe("APPROVED");
  }, T * 2);

  it("admin ro'yxati: holat bo'yicha filtr ishlaydi, noto'g'ri holat 400", async () => {
    const u = await submitted("s5");
    const id = await appId(u);
    expect((await adminApplications("SUBMITTED")).applications.some((a) => a.id === id)).toBe(true);
    expect((await adminApplications("APPROVED")).applications.some((a) => a.id === id)).toBe(false);
    await expect(adminApplications("HACK")).rejects.toMatchObject({ status: 400 });
  }, T);

  it("katalog: faqat sotuvdagi; qidiruv apostrof va kirill farqini hisobga olmaydi, so'z o'rtasidan topmaydi; filtrlar va tartib; bo'lim yopiq bo'lsa bo'sh", async () => {
    const k = `${tag}k${++seq}`; // shu urinishning o'z qidiruv belgisi: qayta yuritilsa oldingi urinish mahsulotlari aralashmaydi
    const seller = await user("seller");
    await db.sellerApplication.create({ data: { userId: seller, shopName: "__TEST__ do'kon", status: "APPROVED" } }); // katalogda faqat tasdiqlangan sotuvchi materiallari ko'rinadi
    const sub = await db.marketCategory.findFirst({ where: { active: true, parentId: { not: null } }, include: { parent: true }, orderBy: [{ position: "asc" }, { name: "asc" }] });
    const other = await db.marketCategory.findFirst({ where: { active: true, parentId: null, NOT: { id: sub!.parentId! } } });
    const mk = (n: string, title: string, over: { status?: string; priceUzs?: number } = {}) => db.marketProduct.create({
      data: {
        sellerId: seller, categoryId: sub!.id, slug: `realdb-${k}-${n}`, title: `__TEST__ ${k} ${title}`, description: "Sinov materiali", subject: "Ona tili", grade: "5-sinf",
        format: "pdf", pageCount: 12, proposedPriceUzs: over.priceUzs ?? 15000, priceUzs: over.priceUzs ?? 15000, status: over.status ?? "ON_SALE", publishedAt: new Date(),
        searchText: searchDocument({ title: `__TEST__ ${k} ${title}`, description: "Sinov materiali", subject: "Ona tili", grade: "5-sinf", category: sub!.name }),
      },
    });
    await mk("a", "O'qish matnlari"); await mk("b", "Oqish ishlanma", { status: "DRAFT" }); await mk("c", "Bepul tarqatma", { priceUzs: 0 });
    const ids = async (q: object) => (await catalog({ page: 1, ...q })).products.map((p) => p.title.replace(`__TEST__ ${k} `, ""));

    expect(await ids({ q: `oqish ${k}` })).toEqual(["O'qish matnlari"]);          // DRAFT ko'rinmaydi
    expect(await ids({ q: `o‘qish ${k}` })).toEqual(["O'qish matnlari"]);          // boshqa apostrof
    expect(await ids({ q: `ўқиш ${k}` })).toEqual(["O'qish matnlari"]);            // kirill
    expect(await ids({ q: `qish ${k}` })).toEqual([]);                              // so'z o'rtasidan emas
    expect(await ids({ q: k, price: "free" })).toEqual(["Bepul tarqatma"]);
    expect(await ids({ q: k, price: "paid" })).toEqual(["O'qish matnlari"]);
    expect(await ids({ q: k, sort: "asc" })).toEqual(["Bepul tarqatma", "O'qish matnlari"]);
    expect(await ids({ q: k, sort: "desc" })).toEqual(["O'qish matnlari", "Bepul tarqatma"]);
    expect(await ids({ q: k, sub: sub!.slug })).toHaveLength(2);
    expect(await ids({ q: k, category: sub!.parent!.slug })).toHaveLength(2);
    expect(await ids({ q: k, category: other!.slug })).toEqual([]);
    const card = (await catalog({ q: k, sort: "asc", page: 1 })).products[0];
    expect(card).toMatchObject({ priceUzs: 0, seller: "__TEST__ do'kon", category: sub!.name }); // sotuvchining shaxsiy ismi emas, arizadagi do'kon nomi chiqadi
    // Sotuvchi huquqi to'xtatilsa materiallari sotuvdan yashiriladi; tiklansa qaytadi.
    await db.sellerApplication.update({ where: { userId: seller }, data: { status: "SUSPENDED" } });
    expect(await ids({ q: k })).toEqual([]);
    await db.sellerApplication.update({ where: { userId: seller }, data: { status: "APPROVED" } });
    expect(await ids({ q: k })).toHaveLength(2);

    mocked.enabled = false;
    try { expect(await catalog({ q: k, page: 1 })).toMatchObject({ enabled: false, products: [], total: 0 }); } finally { mocked.enabled = true; }
  }, T);
});

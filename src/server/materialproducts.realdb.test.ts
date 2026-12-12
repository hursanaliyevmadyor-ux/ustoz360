import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";

/**
 * HAQIQIY BAZADA sinov (foydalanuvchi ruxsati bilan): Materiallar: sotuvchi materiali, fayl yuklash, moderatsiya, sotuvga chiqarish.
 * Faqat REAL_DB_TESTS=1 va DATABASE_URL bo'lganda ishlaydi, aks holda o'tkazib yuboriladi. Ishga tushirish: `npm run test:realdb`.
 *
 * Xavfsizlik qoidalari (materials.realdb.test.ts bilan bir xil):
 * - faqat shu sinov yaratgan qatorlar ishlatiladi: email "realdb-test-<belgi>-...@example.invalid", material slug'i "...-<belgi>..." yoki "realdb-<belgi>-...";
 * - oxirida (xato bo'lsa ham) hammasi o'chiriladi: avval mahsulotlar (fayllari bilan; sotuvchiga Restrict), audit yozuvlari, keyin foydalanuvchilar;
 * - bildirishnomalar va sozlamalar soxtalashtirilgan: haqiqiy foydalanuvchilarga xabar bormaydi, sozlama o'qilmaydi/o'zgartirilmaydi;
 * - fayl ombori xotiradagi soxta ombor (haqiqiy Supabase Storage'ga yozilmaydi); kategoriyalar faqat o'qiladi;
 * - tarmoq (pooler) uzilishida test yangi ma'lumot bilan qayta yuritiladi (realdb-util.ts); mantiqiy xato qayta yuritilmaydi.
 */
const ON = process.env.REAL_DB_TESTS === "1" && Boolean(process.env.DATABASE_URL);
const T = 420_000;

const mocked = vi.hoisted(() => ({ enabled: true, minPriceUzs: 0, maxFileMb: 4, admins: [] as string[], notify: vi.fn(async (..._a: unknown[]) => {}) }));
vi.mock("./notify", () => ({ notify: mocked.notify }));
vi.mock("./settings", () => ({
  getSetting: vi.fn(async () => ({ enabled: mocked.enabled, commissionBps: 1500, minPriceUzs: mocked.minPriceUzs, maxFileMb: mocked.maxFileMb })),
  setSetting: vi.fn(async (_k: string, v: unknown) => v),
}));
// «Yangi material» xabari kimga ketishini sinov o'zi belgilaydi: haqiqiy adminlar ro'yxati o'qilmaydi (va ularga hech narsa yuborilmaydi).
vi.mock("./materials", async (importOriginal) => ({ ...(await importOriginal<typeof import("./materials")>()), adminIds: async () => mocked.admins }));

import { addProductFile, adminProduct, adminProducts, createProduct, deleteProduct, productAction, productFileBytes, removePreview, reviewProduct, sellerProduct, sellerProducts, updateProduct } from "./materialproducts";
import { catalog } from "./materials";
import { FORMAT_MIME } from "./productfile";
import { MAX_PRODUCTS_PER_SELLER, productInput } from "./productlogic";
import { INFRA_RETRY, raceWithRetry, sweepStale, withInfraRetry } from "./realdb-util";
import { setStorage, type StorageService } from "./storage";
import { minimalOoxml, minimalPdf, relsXml, type FixtureEntry } from "./zipfixture";

const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let seq = 0; // har chaqiruvda yangi qiymat: test tarmoq xatosidan keyin qayta yuritilsa, oldingi urinish qoldig'i bilan to'qnashmaydi
const mail = (n: string) => `realdb-test-${tag}-${n}-${++seq}@example.invalid`;
const key = () => `${tag}k${++seq}`; // katalogda shu testning o'z materiallarini topish uchun noyob so'z

/** Xotiradagi soxta ombor: haqiqiy omborga yozilmaydi; fayllar shu yerda tekshiriladi. */
function memoryStorage() {
  const files = new Map<string, { bytes: Buffer; mime: string }>();
  const st: StorageService = {
    configured: () => true,
    async put(path, bytes, mime) { if (files.has(path)) throw new Error("bunday fayl bor"); files.set(path, { bytes: Buffer.from(bytes), mime }); },
    async get(path) { const f = files.get(path); if (!f) throw new Error("fayl yo'q"); return f.bytes; },
    async signedUrl() { throw new Error("sinovda ishlatilmaydi"); },
    async remove(path) { files.delete(path); },
  };
  return { st, files };
}
const mem = memoryStorage();
const forProduct = (id: string) => [...mem.files.keys()].filter((k) => k.startsWith(`market/${id}/`));

let fileSeq = 0;
const docx = (extra: FixtureEntry[] = []) => minimalOoxml("docx", [{ name: "word/unique.xml", data: `${tag}-${++fileSeq}-${Math.random()}` }, ...extra]);
const pdf = () => minimalPdf(`% ${tag}-${++fileSeq}-${Math.random()}`);

describe.skipIf(!ON)("materiallar (sotuvchi mahsuloti va moderatsiya): HAQIQIY BAZA (sinov foydalanuvchilari, oxirida o'chiriladi)", { retry: INFRA_RETRY }, () => {
  let cat: { id: string; parentId: string };
  /** Kiruvchi ma'lumot API'dagi kabi zod orqali o'tadi (teglar tozalanadi, bo'sh matn null bo'ladi). */
  const input = (over: Record<string, unknown> = {}) => productInput.parse({
    title: `__TEST__ ${tag} Matematika testlari`, description: "Choraklik nazorat ishlari to'plami, javoblar bilan", categoryId: cat.id,
    subject: "Matematika", grade: "5-sinf", tags: ["test"], proposedPriceUzs: 12000, ...over,
  });
  const user = async (n: string) => (await db.user.create({ data: { email: mail(n), name: `__TEST__ ${n}` } })).id;
  const seller = async (n: string, status = "APPROVED") => (await db.user.create({
    data: { email: mail(n), name: `__TEST__ ${n}`, sellerApplication: { create: { shopName: `__TEST__ ${n} do'kon`, status, consentAt: new Date(), consentVersion: "sinov" } } },
  })).id;
  /** Bevosita bazaga yoziladigan material (poyga sinovlari uchun: har qadamni xizmat orqali o'tkazish shart emas). */
  const direct = (sellerId: string, status: string) => db.marketProduct.create({
    data: {
      sellerId, categoryId: cat.id, slug: `realdb-${tag}-${++seq}`, title: `__TEST__ ${tag} bevosita`, description: "Bevosita yaratilgan sinov materiali", format: "docx", proposedPriceUzs: 5000, status,
      files: { create: { role: "MAIN", version: 1, storagePath: `market/realdb-${tag}-${seq}/main.docx`, originalName: "d.docx", mime: FORMAT_MIME.docx, sizeBytes: 100, sha256: `${tag}${seq}`.padEnd(64, "0") } },
    },
  });
  /** Fayli bor, tekshiruvga yuborilgan material. */
  const inReview = async (s: string, over: Record<string, unknown> = {}, bytes: Buffer = docx(), name = "Dars.docx") => {
    const p = (await createProduct(s, input(over))).product;
    await addProductFile(s, p.id, "MAIN", { name, bytes });
    return (await productAction(s, p.id, "submit")).product;
  };

  async function cleanup() {
    const users = await db.user.findMany({ where: { email: { startsWith: `realdb-test-${tag}-` } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await db.marketProduct.deleteMany({ where: { sellerId: { in: ids } } }); // fayllari kaskad bilan; sotuvchi o'chirilishidan oldin (Restrict)
    await db.auditLog.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } }); // ariza va bildirishnomalar ular bilan birga o'chadi
  }
  beforeAll(async () => {
    setStorage(mem.st);
    const n = await withInfraRetry(() => sweepStale(db)); if (n) console.info(`Oldingi uzilgan sinovdan qolgan ${n} ta sinov foydalanuvchisi tozalandi.`);
    const c = await withInfraRetry(() => db.marketCategory.findFirst({ where: { active: true, parentId: { not: null }, parent: { active: true } }, orderBy: [{ position: "asc" }, { name: "asc" }] }));
    cat = { id: c!.id, parentId: c!.parentId! };
  }, T);
  afterAll(async () => { setStorage(null); await withInfraRetry(cleanup); }, T);

  it("qoralama: faqat tasdiqlangan sotuvchi; faqat kichik faol kategoriya; narx qoidasi; slug noyob; boshqa sotuvchi ko'ra olmaydi", async () => {
    const s = await seller("s1"); const other = await seller("s1o"); const plain = await user("plain"); const pending = await seller("s1p", "SUBMITTED");
    await expect(createProduct(plain, input())).rejects.toMatchObject({ status: 403, code: "not_seller" });
    await expect(createProduct(pending, input())).rejects.toMatchObject({ status: 403 });

    const a = (await createProduct(s, input({ tags: ["test", "nazorat"] }))).product;
    expect(a).toMatchObject({ status: "DRAFT", format: "", files: [], proposedPriceUzs: 12000, priceUzs: 0, tags: ["test", "nazorat"] });
    expect(a.slug).toMatch(/matematika-testlari-[0-9a-f]{6}$/);
    const b = (await createProduct(s, input())).product;
    expect(b.slug).not.toBe(a.slug);

    await expect(createProduct(s, input({ categoryId: cat.parentId }))).rejects.toMatchObject({ status: 400 }); // asosiy bo'lim: kichik emas
    await expect(createProduct(s, input({ categoryId: "mavjud-emas" }))).rejects.toMatchObject({ status: 400 });
    mocked.minPriceUzs = 5000;
    try {
      await expect(createProduct(s, input({ proposedPriceUzs: 100 }))).rejects.toMatchObject({ status: 400, message: expect.stringContaining("kamida 5 000") });
      expect((await createProduct(s, input({ proposedPriceUzs: 0 }))).product.proposedPriceUzs).toBe(0); // bepul har doim mumkin
    } finally { mocked.minPriceUzs = 0; }

    const upd = (await updateProduct(s, a.id, input({ title: `__TEST__ ${tag} Yangi nom`, tags: ["A", "a", " ", "b"], subject: "" }))).product;
    expect(upd).toMatchObject({ title: `__TEST__ ${tag} Yangi nom`, tags: ["A", "b"], subject: null });
    expect((await db.marketProduct.findUnique({ where: { id: a.id }, select: { searchText: true } }))?.searchText).toMatch(/^ test .*yangi nom/);

    for (const id of [a.id]) { // boshqa sotuvchi: hech narsaga tegolmaydi, mavjudligini ham bilmaydi
      await expect(sellerProduct(other, id)).rejects.toMatchObject({ status: 404 });
      await expect(updateProduct(other, id, input())).rejects.toMatchObject({ status: 404 });
      await expect(deleteProduct(other, id)).rejects.toMatchObject({ status: 404 });
      await expect(addProductFile(other, id, "MAIN", { name: "a.docx", bytes: docx() })).rejects.toMatchObject({ status: 404 });
      await expect(productAction(other, id, "submit")).rejects.toMatchObject({ status: 404 });
    }
    const mine = await sellerProducts(s);
    expect(mine.products.map((p) => p.id).sort()).toEqual(expect.arrayContaining([a.id, b.id]));
    expect((await sellerProducts(other)).products).toEqual([]);
    mocked.maxFileMb = 50; // sozlama katta bo'lsa ham server orqali yuklash chegarasi (4 MB)
    try { expect((await sellerProducts(s)).limits).toMatchObject({ maxMb: 4, commissionBps: 1500, maxProducts: MAX_PRODUCTS_PER_SELLER }); } finally { mocked.maxFileMb = 4; }
  }, T);

  it("materiallar soni cheklangan: " + MAX_PRODUCTS_PER_SELLER + " tadan ko'p yaratib bo'lmaydi", async () => {
    const s = await seller("s1c");
    await db.marketProduct.createMany({ data: Array.from({ length: MAX_PRODUCTS_PER_SELLER }, (_, i) => ({ sellerId: s, categoryId: cat.id, slug: `realdb-${tag}-cap${++seq}-${i}`, title: `__TEST__ ${tag} cap`, format: "", status: "DRAFT" })) });
    await expect(createProduct(s, input())).rejects.toMatchObject({ status: 409 });
  }, T);

  it("fayl yuklash: tekshiruv, almashtirish (faqat oxirgi versiya), takror, namuna; ombor va baza mos", async () => {
    const s = await seller("s2"); const p = (await createProduct(s, input())).product;
    await expect(addProductFile(s, p.id, "MAIN", { name: "x.docx", bytes: Buffer.from("oddiy matn") })).rejects.toMatchObject({ status: 400 });
    await expect(addProductFile(s, p.id, "MAIN", { name: "x.exe", bytes: docx() })).rejects.toMatchObject({ status: 400 });
    expect(forProduct(p.id)).toEqual([]); // rad etilgan fayl omborga tushmaydi

    const f1 = docx();
    const r1 = await addProductFile(s, p.id, "MAIN", { name: "Birinchi.docx", bytes: f1 });
    expect(r1.product).toMatchObject({ format: "docx", files: [expect.objectContaining({ role: "MAIN", version: 1, name: "Birinchi.docx", sizeBytes: f1.length })] });
    expect(forProduct(p.id)).toHaveLength(1);
    await expect(addProductFile(s, p.id, "MAIN", { name: "Yana.docx", bytes: f1 })).rejects.toMatchObject({ status: 409 }); // aynan shu fayl

    const f2 = pdf();
    const r2 = await addProductFile(s, p.id, "MAIN", { name: "Ikkinchi.pdf", bytes: f2 });
    expect(r2.product).toMatchObject({ format: "pdf", pageCount: 1, files: [expect.objectContaining({ role: "MAIN", version: 2, name: "Ikkinchi.pdf" })] });
    expect(await db.productFile.count({ where: { productId: p.id, role: "MAIN" } })).toBe(1); // faqat oxirgi versiya saqlanadi
    expect(forProduct(p.id)).toHaveLength(1); // eskisi ombordan o'chirilgan

    await expect(addProductFile(s, p.id, "PREVIEW", { name: "namuna.docx", bytes: docx() })).rejects.toMatchObject({ status: 400, message: "Namuna faqat PDF bo'lishi kerak." });
    await addProductFile(s, p.id, "PREVIEW", { name: "namuna.pdf", bytes: pdf() });
    expect((await sellerProduct(s, p.id)).product.files.map((f) => f.role)).toEqual(["MAIN", "PREVIEW"]);
    expect(forProduct(p.id)).toHaveLength(2);
    expect((await removePreview(s, p.id)).product.files.map((f) => f.role)).toEqual(["MAIN"]);
    expect(forProduct(p.id)).toHaveLength(1);
    await expect(removePreview(s, p.id)).rejects.toMatchObject({ status: 404 });

    const q = (await createProduct(s, input())).product; // shu sotuvchining boshqa materialiga o'sha faylni yuklab bo'lmaydi
    await expect(addProductFile(s, q.id, "MAIN", { name: "x.pdf", bytes: f2 })).rejects.toMatchObject({ status: 409, message: expect.stringContaining("allaqachon yuklangan") });
    await expect(addProductFile(s, q.id, "MAIN", { name: "katta.pdf", bytes: Buffer.concat([minimalPdf(), Buffer.alloc(5 * 1024 * 1024)]) })).rejects.toMatchObject({ status: 400, message: expect.stringContaining("MB dan oshmasin") });
    setStorage({ ...mem.st, configured: () => false });
    try { await expect(addProductFile(s, q.id, "MAIN", { name: "y.pdf", bytes: pdf() })).rejects.toMatchObject({ status: 503, code: "storage_unconfigured" }); } finally { setStorage(mem.st); }
    expect(forProduct(q.id)).toEqual([]);
  }, T);

  it("moderatsiya: yuborish → o'zgartirish so'rash → qayta yuborish → tasdiqlash (narx o'zgaradi) → sotuvga → to'xtatish/tiklash; hammasi auditda va bildirishnomada", async () => {
    const s = await seller("s3"); const admin = await user("admin3"); const k = key(); mocked.notify.mockClear(); mocked.admins = [admin];
    const live = async () => (await catalog({ q: k, page: 1 })).products;
    const p = (await createProduct(s, input({ title: `__TEST__ ${k} Nazorat ishi`, proposedPriceUzs: 12000 }))).product;

    await expect(productAction(s, p.id, "submit")).rejects.toMatchObject({ status: 400, code: "incomplete", message: expect.stringContaining("Asosiy faylni") });
    await addProductFile(s, p.id, "MAIN", { name: "nazorat.docx", bytes: docx() });
    await expect(productAction(s, p.id, "publish")).rejects.toMatchObject({ status: 409 }); // tasdiqsiz sotuvga chiqmaydi
    expect((await productAction(s, p.id, "submit")).product.status).toBe("REVIEW");
    expect(mocked.notify).toHaveBeenCalledWith(admin, expect.objectContaining({ kind: "market", title: "Yangi material", href: "/admin/materiallar" }));
    mocked.admins = [];

    await expect(updateProduct(s, p.id, input())).rejects.toMatchObject({ status: 409 }); // tekshiruvda o'zgartirib bo'lmaydi
    await expect(addProductFile(s, p.id, "MAIN", { name: "y.docx", bytes: docx() })).rejects.toMatchObject({ status: 409 });
    await expect(deleteProduct(s, p.id)).rejects.toMatchObject({ status: 409 });
    await expect(productAction(s, p.id, "submit")).rejects.toMatchObject({ status: 409 });
    await expect(reviewProduct(admin, p.id, { action: "approve", priceUzs: 1.5 })).rejects.toMatchObject({ status: 400 });

    await reviewProduct(admin, p.id, { action: "changes", reason: "Tavsifni to'ldiring" });
    expect((await sellerProduct(s, p.id)).product).toMatchObject({ status: "CHANGES", rejectReason: "Tavsifni to'ldiring" });
    expect(mocked.notify).toHaveBeenCalledWith(s, expect.objectContaining({ title: expect.stringContaining("o'zgartirish"), href: `/market/sotuvchi/materiallar/${p.id}` }));
    await updateProduct(s, p.id, input({ title: `__TEST__ ${k} Nazorat ishi`, description: "Tuzatilgan va to'ldirilgan tavsif matni" })); // «o'zgartirish so'ralgan» holatda tahrirlanadi
    expect((await productAction(s, p.id, "submit")).product).toMatchObject({ status: "REVIEW", rejectReason: null });

    expect(await reviewProduct(admin, p.id, { action: "approve", priceUzs: 9000 })).toEqual({ ok: true, status: "APPROVED" });
    expect((await sellerProduct(s, p.id)).product).toMatchObject({ status: "APPROVED", priceUzs: 9000, proposedPriceUzs: 12000, rejectReason: null });
    expect(mocked.notify).toHaveBeenCalledWith(s, expect.objectContaining({ title: "Materialingiz tasdiqlandi", text: expect.stringMatching(/9 000 so'm \(taklifingiz: 12 000 so'm\)/) }));
    await expect(reviewProduct(admin, p.id, { action: "approve" })).rejects.toMatchObject({ status: 409 });
    await expect(updateProduct(s, p.id, input())).rejects.toMatchObject({ status: 409 }); // tasdiqlangan mazmun qulflangan
    expect(await live()).toEqual([]); // tasdiqlangan, lekin hali sotuvga chiqarilmagan

    const pub = (await productAction(s, p.id, "publish")).product;
    expect(pub.status).toBe("ON_SALE"); expect(pub.publishedAt).toBeTruthy();
    expect(await live()).toEqual([expect.objectContaining({ id: p.id, priceUzs: 9000, format: "docx", seller: "__TEST__ s3 do'kon" })]);
    mocked.enabled = false;
    try { expect((await catalog({ q: k, page: 1 })).products).toEqual([]); } finally { mocked.enabled = true; } // bo'lim yopiq bo'lsa katalog bo'sh

    await db.sellerApplication.update({ where: { userId: s }, data: { status: "SUSPENDED" } }); // sotuvchi huquqi to'xtatilsa materiallari yashirinadi
    expect(await live()).toEqual([]);
    await expect(productAction(s, p.id, "unpublish")).rejects.toMatchObject({ status: 403 });
    await db.sellerApplication.update({ where: { userId: s }, data: { status: "APPROVED" } });
    expect(await live()).toHaveLength(1);

    await reviewProduct(admin, p.id, { action: "suspend", reason: "Mualliflik huquqi shubhali" });
    expect(await live()).toEqual([]);
    expect((await sellerProduct(s, p.id)).product).toMatchObject({ status: "SUSPENDED", rejectReason: "Mualliflik huquqi shubhali" });
    await expect(productAction(s, p.id, "publish")).rejects.toMatchObject({ status: 409 });
    await reviewProduct(admin, p.id, { action: "restore" });
    expect((await sellerProduct(s, p.id)).product.status).toBe("APPROVED"); // sotuvga o'zi qaytmaydi
    expect(await live()).toEqual([]);
    await productAction(s, p.id, "publish");
    expect(await live()).toHaveLength(1);
    await productAction(s, p.id, "unpublish");
    expect(await live()).toEqual([]);
    expect((await productAction(s, p.id, "reopen")).product.status).toBe("DRAFT"); // tahrirlash uchun ochiladi; qayta tekshiruvdan o'tishi shart

    const rows = await db.auditLog.findMany({ where: { userId: { in: [s, admin] }, action: { startsWith: "materials.product_" } }, select: { action: true, meta: true } });
    const actions = rows.map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(["materials.product_create", "materials.product_file", "materials.product_changes", "materials.product_approve", "materials.product_publish", "materials.product_suspend", "materials.product_restore", "materials.product_unpublish", "materials.product_reopen"]));
    expect(actions.filter((a) => a === "materials.product_submit")).toHaveLength(2);
    expect(rows.find((r) => r.action === "materials.product_approve")?.meta).toMatchObject({ productId: p.id, priceUzs: 9000, proposedPriceUzs: 12000 });
  }, T);

  it("rad etilgan material yakuniy; sotuvchi uni o'chiradi (omborda ham qolmaydi); qoralamani admin ko'rmaydi", async () => {
    const s = await seller("s4"); const admin = await user("admin4");
    const p = await inReview(s);
    expect(forProduct(p.id)).toHaveLength(1);
    await reviewProduct(admin, p.id, { action: "reject", reason: "Sifat past" });
    expect((await sellerProduct(s, p.id)).product).toMatchObject({ status: "REJECTED", rejectReason: "Sifat past" });
    await expect(productAction(s, p.id, "submit")).rejects.toMatchObject({ status: 409 });
    await expect(updateProduct(s, p.id, input())).rejects.toMatchObject({ status: 409 });
    await expect(addProductFile(s, p.id, "MAIN", { name: "z.docx", bytes: docx() })).rejects.toMatchObject({ status: 409 });
    await expect(reviewProduct(admin, p.id, { action: "approve" })).rejects.toMatchObject({ status: 409 });

    expect(await deleteProduct(s, p.id)).toEqual({ ok: true });
    expect(await db.marketProduct.count({ where: { id: p.id } })).toBe(0);
    expect(await db.productFile.count({ where: { productId: p.id } })).toBe(0);
    expect(forProduct(p.id)).toEqual([]);
    await expect(sellerProduct(s, p.id)).rejects.toMatchObject({ status: 404 });

    const draft = (await createProduct(s, input())).product; // yuborilmagan qoralamani admin ko'rmaydi va qaror qila olmaydi
    await expect(adminProduct(draft.id)).rejects.toMatchObject({ status: 404 });
    await expect(reviewProduct(admin, draft.id, { action: "approve" })).rejects.toMatchObject({ status: 404 });
    expect((await adminProducts(undefined, 1)).products.some((x) => x.id === draft.id)).toBe(false);
    await expect(adminProducts("DRAFT")).rejects.toMatchObject({ status: 400 });
    await expect(adminProducts("HACK")).rejects.toMatchObject({ status: 400 });
  }, T);

  it("bir vaqtda 6 ta admin qarori faqat bittasi o'tadi; sotuvchining 4 ta 'yuborish'i ham bir marta", async () => {
    // Tarmoq xatosi (pooler) chiqqan urinish yaroqsiz: yangi ma'lumot bilan qaytadan; mantiqiy xato darhol xato (realdb-util.ts).
    const approvals = await raceWithRetry(async () => {
      const s = await seller("s5"); const admin = await user("admin5"); const p = await direct(s, "REVIEW");
      await Promise.all(Array.from({ length: 6 }, () => db.$queryRaw`select 1`)); // ulanishlar oldindan ochiladi
      return { ctx: { id: p.id }, results: await Promise.allSettled(Array.from({ length: 6 }, () => reviewProduct(admin, p.id, { action: "approve" }))) };
    });
    expect(approvals.results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const codes = (r: PromiseSettledResult<unknown>[]) => r.filter((x): x is PromiseRejectedResult => x.status === "rejected").map((x) => (x.reason as { status?: number }).status);
    expect(codes(approvals.results)).toEqual(Array(5).fill(409));
    expect((await db.marketProduct.findUnique({ where: { id: approvals.ctx.id } }))?.status).toBe("APPROVED");

    const submits = await raceWithRetry(async () => {
      const s = await seller("s5b"); const p = await direct(s, "DRAFT");
      await Promise.all(Array.from({ length: 4 }, () => db.$queryRaw`select 1`));
      // tavsif yetarli (20 belgi) va fayl bor: «incomplete» emas, faqat poyga sinaladi
      return { ctx: { id: p.id }, results: await Promise.allSettled(Array.from({ length: 4 }, () => productAction(s, p.id, "submit"))) };
    });
    expect(submits.results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(codes(submits.results)).toEqual(Array(3).fill(409));
    expect((await db.marketProduct.findUnique({ where: { id: submits.ctx.id } }))?.status).toBe("REVIEW");
  }, T * 2);

  it("fayl yuklab olish: faqat egasi va admin; boshqa sotuvchi va noma'lum fayl 404", async () => {
    const s = await seller("s6"); const o = await seller("s6o"); const bytes = docx();
    const p = await inReview(s, {}, bytes, "Dars ishlanmasi.docx");
    const fileId = p.files[0].id;
    const got = await productFileBytes({ id: s, roles: [] }, fileId);
    expect(Buffer.compare(got.bytes, bytes)).toBe(0);
    expect(got).toMatchObject({ name: "Dars-ishlanmasi.docx", mime: FORMAT_MIME.docx });
    await expect(productFileBytes({ id: o, roles: [] }, fileId)).rejects.toMatchObject({ status: 404 });
    await expect(productFileBytes({ id: o, roles: [{ role: "TEACHER" }] }, fileId)).rejects.toMatchObject({ status: 404 });
    expect((await productFileBytes({ id: "admin-id", roles: [{ role: "ADMIN" }] }, fileId)).bytes.length).toBe(bytes.length);
    await expect(productFileBytes({ id: s, roles: [] }, "mavjud-emas")).rejects.toMatchObject({ status: 404 });
  }, T);

  it("admin ko'rinishi: boshqa sotuvchida xuddi shu fayl, fayl ogohlantirishlari va havolalar, komissiya hisobi, ro'yxat filtri", async () => {
    const a = await seller("s7a"); const b = await seller("s7b");
    const bytes = docx([{ name: "word/embeddings/oleObject1.bin", data: "ole" }, { name: "word/_rels/document.xml.rels", data: relsXml([{ type: "hyperlink", target: "https://t.me/kanal", external: true }]) }]);
    const pa = await inReview(a, {}, bytes);
    const pb = await inReview(b, {}, bytes); // boshqa sotuvchi bir xil faylni yuklashi taqiqlanmaydi, lekin admin buni ko'radi
    const d = await adminProduct(pa.id);
    expect(d.duplicates).toEqual([expect.objectContaining({ productId: pb.id, role: "MAIN", seller: "__TEST__ s7b do'kon" })]);
    expect(d.inspection).toMatchObject({ warnings: [expect.stringContaining("OLE"), expect.stringContaining("tashqi havola")], links: ["t.me"] });
    expect(d.split).toMatchObject({ amountUzs: 12000, platformUzs: 1800, sellerUzs: 10200, commissionBps: 1500 });
    expect(d.product).toMatchObject({ status: "REVIEW", seller: "__TEST__ s7a do'kon", sellerInfo: expect.objectContaining({ applicationStatus: "APPROVED" }), files: [expect.objectContaining({ role: "MAIN", sha256: expect.stringMatching(/^[0-9a-f]{12}$/) })] });
    const list = await adminProducts("REVIEW", 1);
    expect(list.products.map((x) => x.id)).toEqual(expect.arrayContaining([pa.id, pb.id]));
    expect(list.products.every((x) => x.status === "REVIEW")).toBe(true);
  }, T);
});

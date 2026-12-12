import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";

/**
 * HAQIQIY BAZADA sinov (foydalanuvchi ruxsati bilan): Materiallar: mahsulot sahifasi, ochiq namuna va savatchani tekshirish.
 * Faqat REAL_DB_TESTS=1 va DATABASE_URL bo'lganda ishlaydi, aks holda o'tkazib yuboriladi. Ishga tushirish: `npm run test:realdb`.
 *
 * Xavfsizlik qoidalari (materialproducts.realdb.test.ts bilan bir xil):
 * - faqat shu sinov yaratgan qatorlar ishlatiladi: email "realdb-test-<belgi>-...@example.invalid", material slug'i "realdb-<belgi>-...";
 * - oxirida (xato bo'lsa ham) hammasi o'chiriladi: avval mahsulotlar (fayllari bilan; sotuvchiga Restrict), audit yozuvlari, keyin foydalanuvchilar;
 * - sozlamalar soxtalashtirilgan: haqiqiy bazada "materials" sozlamasi o'qilmaydi va o'zgartirilmaydi (bo'lim haqiqiy bazada yopiq qoladi);
 * - fayl ombori xotiradagi soxta ombor; kategoriyalar faqat o'qiladi; xizmatlar bildirishnoma yubormaydi;
 * - admin va oddiy foydalanuvchi bazada yaratilmaydi: xizmatlarga rol ro'yxati bilan beriladi (ular faqat shuni o'qiydi).
 */
const ON = process.env.REAL_DB_TESTS === "1" && Boolean(process.env.DATABASE_URL);
const T = 420_000;

const mocked = vi.hoisted(() => ({ enabled: true }));
vi.mock("./settings", () => ({
  getSetting: vi.fn(async () => ({ enabled: mocked.enabled, commissionBps: 1500, minPriceUzs: 0, maxFileMb: 4 })),
  setSetting: vi.fn(async (_k: string, v: unknown) => v),
}));

import { previewBytes, productPage, quoteCart } from "./materialshop";
import { FORMAT_MIME } from "./productfile";
import { INFRA_RETRY, isInfraError, sweepStale, withInfraRetry } from "./realdb-util";
import { setStorage, type StorageService } from "./storage";
import { minimalPdf } from "./zipfixture";

const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let seq = 0; // har chaqiruvda yangi qiymat: qayta urinishda oldingi urinish qoldig'i bilan to'qnashmaydi
const mail = (n: string) => `realdb-test-${tag}-${n}-${++seq}@example.invalid`;

/** Xotiradagi soxta ombor: haqiqiy omborga yozilmaydi. */
function memoryStorage() {
  const files = new Map<string, Buffer>();
  const st: StorageService = {
    configured: () => true,
    async put(path, bytes) { files.set(path, Buffer.from(bytes)); },
    async get(path) { const f = files.get(path); if (!f) throw new Error("fayl yo'q"); return f; },
    async signedUrl() { throw new Error("sinovda ishlatilmaydi"); },
    async remove(path) { files.delete(path); },
  };
  return { st, files };
}
const mem = memoryStorage();

const guest = null;
const plain = (id: string) => ({ id, roles: [] as { role: string }[] });
const adminUser = { id: `admin-${tag}`, roles: [{ role: "ADMIN" }] }; // bazada yo'q: xizmat faqat rolni o'qiydi
const slugsOf = (r: { related: { slug: string }[] }) => r.related.map((x) => x.slug);
const notFound = { status: 404 };

type Product = { id: string; slug: string };
type Fx = {
  sellerA: string; sellerB: string; sellerS: string; buyer: string;
  open: Product; free: Product; other: Product; review: Product; draft: Product; suspended: Product; noPreview: Product;
  previewBytes: Buffer; mainFileId: string;
};

describe.skipIf(!ON)("materiallar (mahsulot sahifasi, namuna, savatcha): HAQIQIY BAZA (sinov foydalanuvchilari, oxirida o'chiriladi)", { retry: INFRA_RETRY }, () => {
  let catId: string;
  let fx: Fx;

  const user = async (n: string) => (await db.user.create({ data: { email: mail(n), name: `__TEST__ ${n}` } })).id;
  const seller = async (n: string, status = "APPROVED") => (await db.user.create({
    data: { email: mail(n), name: `__TEST__ ${n}`, sellerApplication: { create: { shopName: `__TEST__ ${n} do'kon`, status, consentAt: new Date(), consentVersion: "sinov" } } },
  })).id;
  /** Bevosita bazaga yoziladigan material: ommaga ochiq holatlarga xizmat orqali yetkazish shart emas (u boshqa testda sinalgan). */
  async function product(sellerId: string, status: string, over: { priceUzs?: number; preview?: Buffer } = {}): Promise<Product & { mainFileId: string }> {
    const n = ++seq;
    const slug = `realdb-${tag}-${n}`;
    const sha = (k: string) => `${tag}${n}${k}`.padEnd(64, "0");
    const p = await db.marketProduct.create({
      data: {
        sellerId, categoryId: catId, slug, title: `__TEST__ ${tag} material ${n}`, description: "Sinov uchun yaratilgan material tavsifi", format: "docx",
        proposedPriceUzs: 12000, priceUzs: over.priceUzs ?? 9000, status, publishedAt: status === "ON_SALE" ? new Date() : null, tags: ["sinov"],
        files: { create: [
          { role: "MAIN", version: 1, storagePath: `market/${slug}/main.docx`, originalName: "d.docx", mime: FORMAT_MIME.docx, sizeBytes: 1234, sha256: sha("m") },
          ...(over.preview ? [{ role: "PREVIEW", version: 1, storagePath: `market/${slug}/preview.pdf`, originalName: "n.pdf", mime: "application/pdf", sizeBytes: over.preview.length, pageCount: 1, sha256: sha("p") }] : []),
        ] },
      },
      include: { files: true },
    });
    if (over.preview) await mem.st.put(`market/${slug}/preview.pdf`, over.preview, "application/pdf");
    return { id: p.id, slug, mainFileId: p.files.find((f) => f.role === "MAIN")!.id };
  }

  async function build(): Promise<Fx> {
    const pdf = minimalPdf(`% ${tag}-${Math.random()}`);
    const [sellerA, sellerB, sellerS, buyer] = [await seller("a"), await seller("b"), await seller("s", "SUSPENDED"), await user("buyer")];
    const open = await product(sellerA, "ON_SALE", { preview: pdf });
    const free = await product(sellerA, "ON_SALE", { priceUzs: 0 });
    const other = await product(sellerB, "ON_SALE", { priceUzs: 5000 });
    const review = await product(sellerA, "REVIEW", { preview: pdf });
    const draft = await product(sellerA, "DRAFT");
    const suspended = await product(sellerS, "ON_SALE"); // sotuvchi huquqi to'xtatilgan
    return { sellerA, sellerB, sellerS, buyer, open, free, other, review, draft, suspended, noPreview: free, previewBytes: pdf, mainFileId: open.mainFileId };
  }

  async function cleanup() {
    const users = await db.user.findMany({ where: { email: { startsWith: `realdb-test-${tag}-` } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await db.marketProduct.deleteMany({ where: { sellerId: { in: ids } } }); // fayllari kaskad bilan; sotuvchi o'chirilishidan oldin (Restrict)
    await db.auditLog.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } }); // ariza ular bilan birga o'chadi
  }

  beforeAll(async () => {
    setStorage(mem.st);
    const n = await withInfraRetry(() => sweepStale(db)); if (n) console.info(`Oldingi uzilgan sinovdan qolgan ${n} ta sinov foydalanuvchisi tozalandi.`);
    const c = await withInfraRetry(() => db.marketCategory.findFirst({ where: { active: true, parentId: { not: null }, parent: { active: true } }, orderBy: [{ position: "asc" }, { name: "asc" }] }));
    catId = c!.id;
    // Ma'lumot yaratish idempotent emas: tarmoq xatosida yaratilganini tozalab, boshidan yaratamiz.
    for (let attempt = 1; ; attempt++) {
      try { fx = await build(); return; } catch (e) {
        await withInfraRetry(cleanup);
        if (attempt >= 3 || !isInfraError(e)) throw e;
      }
    }
  }, T);
  afterAll(async () => { setStorage(null); await withInfraRetry(cleanup); }, T);

  it("sahifa: ochiq material hammaga (mehmonga ham), sotuvchining shaxsiy ma'lumoti chiqmaydi, o'xshashlar to'g'ri", async () => {
    const [g, b, own] = await Promise.all([productPage(fx.open.slug, guest), productPage(fx.open.slug, plain(fx.buyer)), productPage(fx.open.slug, plain(fx.sellerA))]);
    expect(g).toMatchObject({ access: "public", own: false, purchasable: true, status: null, sectionEnabled: true });
    expect(g.product).toMatchObject({ id: fx.open.id, slug: fx.open.slug, priceUzs: 9000, priceIsProposal: false, format: "docx", sizeBytes: 1234, tags: ["sinov"], seller: expect.stringContaining("do'kon") });
    expect(g.product.preview).toEqual({ pageCount: 1, sizeBytes: fx.previewBytes.length });
    expect(b.purchasable).toBe(true);
    // Shaxsiy ma'lumot (email, ism, sotuvchi id) javobda bo'lmaydi: faqat do'kon nomi.
    const json = JSON.stringify(g);
    for (const secret of ["@example.invalid", fx.sellerA, "realdb-test-"]) expect(json, secret).not.toContain(secret);
    // Egasi o'z ochiq materialini ko'radi, lekin sotib ololmaydi.
    expect(own).toMatchObject({ access: "public", own: true, purchasable: false });
    // O'xshashlar: shu kategoriyadagi boshqa sotuvdagilar; o'zi, ochiq bo'lmagan va sotuvchisi to'xtatilgan chiqmaydi.
    expect(slugsOf(g)).toContain(fx.other.slug);
    expect(slugsOf(g)).toContain(fx.free.slug);
    for (const hidden of [fx.open, fx.review, fx.draft, fx.suspended]) expect(slugsOf(g), hidden.slug).not.toContain(hidden.slug);
    expect(g.related.length).toBeLessThanOrEqual(4);
  }, T);

  it("sahifa: ochiq bo'lmagan material faqat egasiga va (qoralamadan tashqari) adminga; begonaga 404", async () => {
    const [gRev, bRev, ownRev, admRev] = await Promise.all([productPage(fx.review.slug, guest).catch((e) => e), productPage(fx.review.slug, plain(fx.buyer)).catch((e) => e), productPage(fx.review.slug, plain(fx.sellerA)), productPage(fx.review.slug, adminUser)]);
    expect(gRev).toMatchObject(notFound);
    expect(bRev).toMatchObject(notFound);
    expect(ownRev).toMatchObject({ access: "owner", own: true, purchasable: false, status: "REVIEW", related: [] });
    expect(admRev).toMatchObject({ access: "admin", own: false, purchasable: false, status: "REVIEW" });
    expect(admRev.product).toMatchObject({ priceUzs: 12000, priceIsProposal: true }); // tasdiqlanmagan: sotuvchi taklifi

    const [admDraft, ownDraft, gSusp, ownSusp, none] = await Promise.all([
      productPage(fx.draft.slug, adminUser).catch((e) => e), productPage(fx.draft.slug, plain(fx.sellerA)),
      productPage(fx.suspended.slug, guest).catch((e) => e), productPage(fx.suspended.slug, plain(fx.sellerS)),
      productPage(`realdb-${tag}-yoq`, adminUser).catch((e) => e),
    ]);
    expect(admDraft).toMatchObject(notFound); // admin qoralamani ko'rmaydi
    expect(ownDraft).toMatchObject({ access: "owner", status: "DRAFT" });
    expect(gSusp).toMatchObject(notFound); // sotuvchi huquqi to'xtatilgan: material yashirin
    expect(ownSusp).toMatchObject({ access: "owner", status: "ON_SALE", purchasable: false });
    expect(none).toMatchObject(notFound);
  }, T);

  it("bo'lim yopiq bo'lsa sotuvdagi material ham yashirin (egasi va admin ko'radi), o'xshashlar yo'q", async () => {
    mocked.enabled = false;
    try {
      const [g, b, own, adm] = await Promise.all([productPage(fx.open.slug, guest).catch((e) => e), productPage(fx.open.slug, plain(fx.buyer)).catch((e) => e), productPage(fx.open.slug, plain(fx.sellerA)), productPage(fx.open.slug, adminUser)]);
      expect(g).toMatchObject(notFound);
      expect(b).toMatchObject(notFound);
      expect(own).toMatchObject({ access: "owner", sectionEnabled: false, purchasable: false, related: [] });
      expect(adm).toMatchObject({ access: "admin", sectionEnabled: false, purchasable: false, related: [] });
    } finally { mocked.enabled = true; }
  }, T);

  it("namuna: ochiq materialniki kirgan har kimga; ochiq bo'lmaganniki faqat egasi va adminga; asosiy fayl bu yo'l bilan berilmaydi", async () => {
    const [b, own, bNo, bRev, ownRev, admRev, byFile] = await Promise.all([
      previewBytes(plain(fx.buyer), fx.open.id), previewBytes(plain(fx.sellerA), fx.open.id), previewBytes(plain(fx.buyer), fx.noPreview.id).catch((e) => e),
      previewBytes(plain(fx.buyer), fx.review.id).catch((e) => e), previewBytes(plain(fx.sellerA), fx.review.id), previewBytes(adminUser, fx.review.id),
      previewBytes(plain(fx.buyer), fx.mainFileId).catch((e) => e), // fayl id'si (asosiy fayl): material emas, 404
    ]);
    expect(b.mime).toBe("application/pdf");
    expect(Buffer.compare(b.bytes, fx.previewBytes)).toBe(0);
    expect(Buffer.compare(own.bytes, fx.previewBytes)).toBe(0);
    expect(bNo).toMatchObject(notFound); // namunasi yo'q material
    expect(bRev).toMatchObject(notFound); // tekshiruvdagi materialning namunasi begonaga yopiq
    expect(Buffer.compare(ownRev.bytes, fx.previewBytes)).toBe(0);
    expect(Buffer.compare(admRev.bytes, fx.previewBytes)).toBe(0);
    expect(byFile).toMatchObject(notFound);
    mocked.enabled = false;
    try { await expect(previewBytes(plain(fx.buyer), fx.open.id)).rejects.toMatchObject(notFound); } finally { mocked.enabled = true; } // bo'lim yopiq: namuna ham yopiq
  }, T);

  it("savatcha: narx va mavjudlik serverdan; sotuvda bo'lmaganning tafsiloti chiqmaydi; takrorlar birlashadi; jami faqat sotib olinadiganlardan", async () => {
    const unknown = `yoq${tag}`.padEnd(20, "x");
    const ids = [fx.open.id, fx.free.id, fx.other.id, fx.review.id, fx.draft.id, fx.suspended.id, unknown, fx.open.id];
    const q = await quoteCart({ id: fx.buyer }, ids);
    expect(q.enabled).toBe(true);
    expect(q.lines.map((l) => l.id)).toEqual([fx.open.id, fx.free.id, fx.other.id, fx.review.id, fx.draft.id, fx.suspended.id, unknown]); // takror yo'q, tartib saqlangan
    expect(q.lines.map((l) => l.state)).toEqual(["ok", "ok", "ok", "unavailable", "unavailable", "unavailable", "unavailable"]);
    expect(q.lines[0]).toMatchObject({ slug: fx.open.slug, priceUzs: 9000, format: "docx" });
    expect(q.lines[1]).toMatchObject({ priceUzs: 0 });
    for (const l of q.lines.slice(3)) expect(l, l.id).toEqual({ id: l.id, state: "unavailable" }); // nom, narx, do'kon: hech narsa
    expect(q.payableCount).toBe(3);
    expect(q.totalUzs).toBe(9000 + 0 + 5000);

    // O'z materiali sotib olinmaydi va jamiga kirmaydi.
    const own = await quoteCart({ id: fx.sellerA }, [fx.open.id, fx.other.id]);
    expect(own.lines.map((l) => l.state)).toEqual(["own", "ok"]);
    expect(own.totalUzs).toBe(5000);

    // Narx har safar bazadan: o'zgarsa, savatcha yangi narxni ko'rsatadi (brauzerdagi qiymatga ishonilmaydi).
    // Alohida yangi material: test tarmoq xatosidan keyin qayta yuritilsa, oldingi urinish o'zgartirgan narx xalaqit bermaydi.
    const priced = await product(fx.sellerB, "ON_SALE", { priceUzs: 4000 });
    expect((await quoteCart({ id: fx.buyer }, [priced.id])).totalUzs).toBe(4000);
    await db.marketProduct.update({ where: { id: priced.id }, data: { priceUzs: 6500 } });
    expect((await quoteCart({ id: fx.buyer }, [priced.id])).totalUzs).toBe(6500);

    // Bo'lim yopilsa hamma qator sotuvda emas.
    mocked.enabled = false;
    try {
      const closed = await quoteCart({ id: fx.buyer }, [fx.open.id, priced.id]);
      expect(closed).toMatchObject({ enabled: false, payableCount: 0, totalUzs: 0 });
      expect(closed.lines.map((l) => l.state)).toEqual(["unavailable", "unavailable"]);
    } finally { mocked.enabled = true; }

    expect(await quoteCart({ id: fx.buyer }, [])).toEqual({ enabled: true, lines: [], payableCount: 0, totalUzs: 0 });
  }, T);
});

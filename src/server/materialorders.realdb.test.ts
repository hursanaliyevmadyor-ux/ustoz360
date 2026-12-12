import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";

/**
 * HAQIQIY BAZADA sinov (foydalanuvchi ruxsati bilan): Materiallar buyurtmasi: savatchadan buyurtma, chek bilan to'lov, admin tasdig'i,
 * yuklab olish huquqi, bekor qilish, muddat, qaytarish. Faqat REAL_DB_TESTS=1 va DATABASE_URL bo'lganda ishlaydi, aks holda o'tkazib yuboriladi.
 * Ishga tushirish: `npm run test:realdb`.
 *
 * DIQQAT: bu fayl yangi jadvallarni (MarketOrder, MarketOrderItem, PaymentReceipt) talab qiladi: migratsiya
 * `20261209120000_market_orders` (yoki `prisma/supabase-update-market-orders.sql`) bazaga AVVAL qo'llangan bo'lishi shart. Qo'llanmagan bo'lsa
 * birinchi test («migratsiya») shuni aniq ko'rsatadi, qolganlari jadval yo'qligi sababli yiqiladi.
 *
 * Xavfsizlik qoidalari (materialproducts.realdb.test.ts bilan bir xil):
 * - faqat shu sinov yaratgan qatorlar ishlatiladi: email "realdb-test-<belgi>-...@example.invalid", material slug'i "realdb-<belgi>-...";
 * - oxirida (xato bo'lsa ham) hammasi o'chiriladi: avval buyurtmalar, cheklar, to'lovlar, keyin mahsulotlar (Restrict), audit, foydalanuvchilar;
 * - bildirishnomalar va sozlamalar soxtalashtirilgan: haqiqiy foydalanuvchilarga xabar bormaydi, "materials" va "payments" sozlamasi o'qilmaydi/o'zgartirilmaydi;
 * - fayl ombori xotiradagi soxta ombor (chek va material fayllari haqiqiy Supabase Storage'ga yozilmaydi);
 * - «admin ro'yxati» testi butun bazadagi muddati o'tgan buyurtmalarni EXPIRED qiladi (xizmatning oddiy ishi): haqiqiy buyurtmalar bo'lsa u test o'zi o'tkazib yuboriladi;
 * - tarmoq (pooler) uzilishida test yangi ma'lumot bilan qayta yuritiladi (realdb-util.ts); mantiqiy xato qayta yuritilmaydi.
 */
const ON = process.env.REAL_DB_TESTS === "1" && Boolean(process.env.DATABASE_URL);
const T = 900_000;

const mocked = vi.hoisted(() => ({
  materials: { enabled: true, commissionBps: 1500, minPriceUzs: 0, maxFileMb: 4 },
  payments: { mode: "manual" as "off" | "manual" | "provider", manualInstructions: "SINOV: bu haqiqiy rekvizit emas, pul o'tkazmang", minPriceUzs: 0 },
  adminId: "",
  notify: vi.fn(async (..._a: unknown[]) => {}),
}));
vi.mock("./notify", () => ({ notify: mocked.notify }));
vi.mock("./settings", () => ({
  getSetting: vi.fn(async (k: string) => {
    if (k === "materials") return mocked.materials;
    if (k === "payments") return mocked.payments;
    throw new Error(`sinovda kutilmagan sozlama: ${k}`);
  }),
  setSetting: vi.fn(async (_k: string, v: unknown) => v),
}));
// «Yangi chek» xabari kimga ketishini sinov o'zi belgilaydi: haqiqiy adminlar ro'yxati o'qilmaydi (va ularga hech narsa yuborilmaydi).
vi.mock("./materials", async (importOriginal) => ({ ...(await importOriginal<typeof import("./materials")>()), adminIds: async () => [mocked.adminId] }));

import { RECEIPT_MAX_BYTES, newOrderKey } from "../lib/market-orders";
import { adminOrders, cancelMyOrder, createMaterialOrder, decideOrder, mockPayOrder, myOrder, myOrders, receiptFile, uploadReceipt } from "./materialorders";
import { deleteProduct, productFileBytes } from "./materialproducts";
import { productPage, quoteCart } from "./materialshop";
import { cancelPayment, refundPayment } from "./payments";
import { FORMAT_MIME } from "./productfile";
import { INFRA_RETRY, deleteTestOrders, isInfraError, raceWithRetry, sweepStale, withInfraRetry } from "./realdb-util";
import { setStorage, type StorageService } from "./storage";

const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let seq = 0; // har chaqiruvda yangi qiymat: test tarmoq xatosidan keyin qayta yuritilsa, oldingi urinish qoldig'i bilan to'qnashmaydi
const mail = (n: string) => `realdb-test-${tag}-${n}-${++seq}@example.invalid`;
const key = () => newOrderKey();
const INSTRUCTIONS = mocked.payments.manualInstructions;

/** Xotiradagi soxta ombor: haqiqiy omborga yozilmaydi; fayllar shu yerda tekshiriladi. */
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

/** Haqiqiy tarkibli kichik rasm fayllari (imzo + tasodifiy bayt: har chaqiruvda boshqa fayl). */
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(300)]);
const jpg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(300)]);
const MAIN_BYTES = Buffer.from(`SINOV: asosiy fayl ${tag}`);

type Failure = { status?: number; code?: string; message?: string; extra?: Record<string, unknown> };
/** Kutilgan xatoni qaytaradi; amal muvaffaqiyatli bo'lib qolsa sinov yiqiladi. */
async function fail(p: Promise<unknown>): Promise<Failure> {
  try { await p; } catch (e) { return e as Failure; }
  throw new Error("Xato kutilgan edi, lekin amal muvaffaqiyatli bo'ldi.");
}
const who = (id: string) => ({ id, roles: [] as { role: string }[] });

type Created = Awaited<ReturnType<typeof createMaterialOrder>>;
const fulfilled = (r: PromiseSettledResult<unknown>[]) => r.filter((x): x is PromiseFulfilledResult<Created> => x.status === "fulfilled").map((x) => x.value);
const rejected = (r: PromiseSettledResult<unknown>[]) => r.filter((x): x is PromiseRejectedResult => x.status === "rejected").map((x) => x.reason as Failure);

type Prod = { id: string; slug: string; mainFileId: string; previewFileId: string };

describe.skipIf(!ON)("materiallar buyurtmasi (savatcha, chek, tasdiq, yuklab olish): HAQIQIY BAZA (sinov foydalanuvchilari, oxirida o'chiriladi)", { retry: INFRA_RETRY }, () => {
  let catId: string;
  let adminId: string;
  let sellerA: string;
  let sellerB: string;

  const user = async (n: string) => (await db.user.create({ data: { email: mail(n), name: `__TEST__ ${n}` } })).id;
  const seller = async (n: string) => (await db.user.create({
    data: { email: mail(n), name: `__TEST__ ${n}`, sellerApplication: { create: { shopName: `__TEST__ ${n} do'kon`, status: "APPROVED", consentAt: new Date(), consentVersion: "sinov" } } },
  })).id;

  /** Bevosita bazaga yoziladigan material (u boshqa testlarda sinalgan): asosiy fayl omborda ham bor, shuning uchun yuklab olish sinaladi. */
  async function product(sellerId: string, status: string, priceUzs: number): Promise<Prod> {
    const n = ++seq;
    const slug = `realdb-${tag}-${n}`;
    const sha = (k: string) => `${tag}${n}${k}`.padEnd(64, "0");
    const p = await db.marketProduct.create({
      data: {
        sellerId, categoryId: catId, slug, title: `__TEST__ ${tag} material ${n}`, description: "Sinov uchun yaratilgan material tavsifi", format: "docx",
        proposedPriceUzs: 12000, priceUzs, status, publishedAt: status === "ON_SALE" ? new Date() : null, tags: ["sinov"],
        files: { create: [
          { role: "MAIN", version: 1, storagePath: `market/${slug}/main.docx`, originalName: `material-${n}.docx`, mime: FORMAT_MIME.docx, sizeBytes: MAIN_BYTES.length, sha256: sha("m") },
          { role: "PREVIEW", version: 1, storagePath: `market/${slug}/preview.pdf`, originalName: "namuna.pdf", mime: "application/pdf", sizeBytes: 100, pageCount: 1, sha256: sha("p") },
        ] },
      },
      include: { files: true },
    });
    await mem.st.put(`market/${slug}/main.docx`, MAIN_BYTES, FORMAT_MIME.docx);
    return { id: p.id, slug, mainFileId: p.files.find((f) => f.role === "MAIN")!.id, previewFileId: p.files.find((f) => f.role === "PREVIEW")!.id };
  }

  /**
   * Har test o'z materiallarini yaratadi (tarmoq xatosidan keyin qayta yuritilsa oldingi urinish holati xalaqit bermasin):
   * a1 (9000, sotuvchi A), a2 (7000, A), b1 (5000, sotuvchi B), free (bepul, A), draft (qoralama, A).
   */
  async function world() {
    const [a1, a2, b1, free, draft] = await Promise.all([
      product(sellerA, "ON_SALE", 9000), product(sellerA, "ON_SALE", 7000), product(sellerB, "ON_SALE", 5000), product(sellerA, "ON_SALE", 0), product(sellerA, "DRAFT", 3000),
    ]);
    return { a1, a2, b1, free, draft };
  }

  const stock = async (id: string) => (await db.marketProduct.findUniqueOrThrow({ where: { id }, select: { salesCount: true } })).salesCount;
  const payOf = (reference: string) => db.payment.findFirstOrThrow({ where: { reference } });

  async function cleanup() {
    const users = await db.user.findMany({ where: { email: { startsWith: `realdb-test-${tag}-` } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await deleteTestOrders(db, ids); // buyurtmalar (qatorlari bilan), cheklar, to'lovlar: mahsulot va foydalanuvchidan OLDIN (Restrict)
    await db.marketProduct.deleteMany({ where: { sellerId: { in: ids } } }); // fayllari kaskad bilan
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
      try {
        adminId = await user("admin"); sellerA = await seller("sa"); sellerB = await seller("sb");
        mocked.adminId = adminId;
        return;
      } catch (e) {
        await withInfraRetry(cleanup);
        if (attempt >= 3 || !isInfraError(e)) throw e;
      }
    }
  }, T);
  afterAll(async () => { setStorage(null); await withInfraRetry(cleanup); }, T);

  it("migratsiya: jadvallarda RLS yoqilgan; qotirish triggeri (search_path bilan) va CHECK qoidalari bor", async () => {
    const rls = await db.$queryRaw<{ relname: string; relrowsecurity: boolean }[]>`
      SELECT c.relname::text AS relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN ('MarketOrder', 'MarketOrderItem', 'PaymentReceipt') ORDER BY c.relname`;
    expect(rls).toEqual([{ relname: "MarketOrder", relrowsecurity: true }, { relname: "MarketOrderItem", relrowsecurity: true }, { relname: "PaymentReceipt", relrowsecurity: true }]);
    const trg = await db.$queryRaw<{ tgname: string }[]>`SELECT tgname::text AS tgname FROM pg_trigger WHERE tgname = 'market_order_item_no_update' AND NOT tgisinternal`;
    expect(trg).toHaveLength(1);
    const fn = await db.$queryRaw<{ cfg: string | null }[]>`
      SELECT array_to_string(p.proconfig, ',') AS cfg FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'market_order_item_immutable'`;
    expect(fn).toHaveLength(1);
    expect(fn[0].cfg ?? "").toContain("search_path");
    const chk = await db.$queryRaw<{ conname: string }[]>`SELECT conname::text AS conname FROM pg_constraint WHERE conname IN ('MarketOrderItem_money_check', 'PaymentReceipt_check') ORDER BY conname`;
    expect(chk.map((x) => x.conname)).toEqual(["MarketOrderItem_money_check", "PaymentReceipt_check"]);
  }, T);

  it("buyurtma: narx va komissiya serverda qotiriladi; bir xil kalit bir xil buyurtmani qaytaradi; bazadagi himoya (trigger, CHECK)", async () => {
    const w = await world(); const buyer = await user("buyer1"); const k = key();
    const r = await createMaterialOrder(buyer, { ids: [w.a1.id, w.b1.id, w.a1.id], key: k, expectedTotalUzs: 14000 }); // takror id birlashadi
    expect(r.created).toBe(true);
    expect(r.order).toMatchObject({ state: "pay", method: "manual", totalUzs: 14000, canCancel: true, canUploadReceipt: true, canMockPay: false, checkoutUrl: null, paidAt: null, receipts: [], instructions: INSTRUCTIONS });
    expect(r.order.reference).toMatch(/^U360-/);
    expect(r.order.items).toHaveLength(2);
    for (const it of r.order.items) expect(it).toMatchObject({ fileId: null, fileName: null }); // to'lanmagan: fayl yo'q

    const rows = await db.marketOrderItem.findMany({ where: { orderId: r.order.id }, orderBy: { unitPriceUzs: "asc" } });
    expect(rows.map((x) => [x.unitPriceUzs, x.commissionBps, x.platformShareUzs, x.sellerShareUzs])).toEqual([[5000, 1500, 750, 4250], [9000, 1500, 1350, 7650]]);
    expect(rows.map((x) => x.sellerId).sort()).toEqual([sellerA, sellerB].sort());
    const pay = await payOf(r.order.reference);
    expect(pay).toMatchObject({ kind: "MATERIAL", provider: "manual", status: "PENDING", amount: 14000, currency: "UZS", userId: buyer, paidAt: null });
    expect(await db.auditLog.count({ where: { userId: buyer, action: "materials.order_create" } })).toBe(1);

    // Takror (tarmoq uzilishi, ikki marta bosish): bir xil kalit yangi buyurtma yaratmaydi.
    const again = await createMaterialOrder(buyer, { ids: [w.a1.id, w.b1.id], key: k, expectedTotalUzs: 14000 });
    expect(again.created).toBe(false);
    expect(again.order.id).toBe(r.order.id);
    expect(await db.marketOrder.count({ where: { buyerId: buyer } })).toBe(1);
    expect((await myOrders(buyer)).orders.map((o) => o.id)).toEqual([r.order.id]);

    // Bazadagi himoya: qotirilgan narx o'zgarmaydi (trigger), yig'indisi noto'g'ri qator va noto'g'ri chek yozuvi kirmaydi (CHECK).
    await expect(db.marketOrderItem.update({ where: { id: rows[0].id }, data: { unitPriceUzs: 1, platformShareUzs: 0, sellerShareUzs: 1 } })).rejects.toThrow();
    expect((await db.marketOrderItem.findUniqueOrThrow({ where: { id: rows[0].id } })).unitPriceUzs).toBe(5000);
    await expect(db.marketOrderItem.create({
      data: { orderId: r.order.id, productId: w.a2.id, sellerId: sellerA, title: "yig'indi noto'g'ri", unitPriceUzs: 100, commissionBps: 1500, platformShareUzs: 10, sellerShareUzs: 10 },
    })).rejects.toThrow();
    expect(await db.marketOrderItem.count({ where: { orderId: r.order.id } })).toBe(2);
    const receipt = { paymentId: pay.id, uploaderId: buyer, storagePath: "x", originalName: "x.png", mime: "image/png", sizeBytes: 10, sha256: "0".repeat(64) };
    await expect(db.paymentReceipt.create({ data: { ...receipt, status: "WEIRD" } })).rejects.toThrow();
    await expect(db.paymentReceipt.create({ data: { ...receipt, sizeBytes: 0 } })).rejects.toThrow();
    expect(await db.paymentReceipt.count({ where: { paymentId: pay.id } })).toBe(0);
  }, T);

  it("bir vaqtda: bir xil kalitli ikki so'rov bitta buyurtma beradi; boshqa kalitli parallel so'rovlardan faqat bittasi o'tadi", async () => {
    const same = await raceWithRetry(async () => {
      const w = await world(); const buyer = await user("race1");
      await Promise.all(Array.from({ length: 2 }, () => db.$queryRaw`select 1`)); // ulanishlar oldindan ochiladi
      const input = { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 };
      return { ctx: { buyer }, results: await Promise.allSettled([createMaterialOrder(buyer, input), createMaterialOrder(buyer, input)]) };
    });
    const ok = fulfilled(same.results);
    expect(ok).toHaveLength(2); // ikkalasi ham muvaffaqiyatli: biri yaratadi, ikkinchisi o'sha buyurtmani qaytaradi
    expect(ok[0].order.id).toBe(ok[1].order.id);
    expect(ok.map((x) => x.created).sort()).toEqual([false, true]);
    expect(await db.marketOrder.count({ where: { buyerId: same.ctx.buyer } })).toBe(1);

    const diff = await raceWithRetry(async () => {
      const w = await world(); const buyer = await user("race2");
      await Promise.all(Array.from({ length: 3 }, () => db.$queryRaw`select 1`));
      return { ctx: { buyer }, results: await Promise.allSettled([1, 2, 3].map(() => createMaterialOrder(buyer, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 }))) };
    });
    expect(fulfilled(diff.results)).toHaveLength(1);
    expect(rejected(diff.results)).toHaveLength(2);
    for (const e of rejected(diff.results)) expect(e).toMatchObject({ status: 409, code: "open_order" });
    expect(await db.marketOrder.count({ where: { buyerId: diff.ctx.buyer } })).toBe(1);
  }, T * 2);

  it("buyurtma rad etiladigan hollar: narx o'zgargan, savatcha o'zgargan, bo'lim yopiq, to'lov usuli yo'q, ochiq buyurtma bor; ishlab chiqish muhitida soxta to'lov", async () => {
    const w = await world(); const buyer = await user("rej");
    const base = { ids: [w.a1.id], expectedTotalUzs: 9000 };
    expect(await fail(createMaterialOrder(buyer, { ...base, key: key(), expectedTotalUzs: 8000 }))).toMatchObject({ status: 409, code: "price_changed", extra: { totalUzs: 9000 } });
    expect(await fail(createMaterialOrder(buyer, { ...base, key: key(), ids: [w.a1.id, w.draft.id] }))).toMatchObject({ status: 409, code: "cart_changed" }); // sotuvda emas
    expect(await fail(createMaterialOrder(buyer, { ...base, key: key(), ids: [`yoq${tag}`] }))).toMatchObject({ status: 409, code: "cart_changed" });
    expect(await fail(createMaterialOrder(sellerA, { ...base, key: key() }))).toMatchObject({ status: 409, code: "cart_changed" }); // o'z materiali
    expect(await db.marketOrder.count({ where: { buyerId: { in: [buyer, sellerA] } } })).toBe(0);

    mocked.materials.enabled = false;
    try { expect(await fail(createMaterialOrder(buyer, { ...base, key: key() }))).toMatchObject({ status: 409, code: "section_closed" }); } finally { mocked.materials.enabled = true; }

    // Ishlab chiqarishda to'lov usuli yo'q bo'lsa buyurtma yaratilmaydi; soxta to'lov yo'li mavjud emasdek (404).
    vi.stubEnv("NODE_ENV", "production");
    try {
      mocked.payments.mode = "off";
      expect(await fail(createMaterialOrder(buyer, { ...base, key: key() }))).toMatchObject({ status: 503, code: "payments_off" });
      expect(await fail(mockPayOrder(buyer, `yoq${tag}`))).toMatchObject({ status: 404 });
      mocked.payments.mode = "manual"; mocked.payments.manualInstructions = "   ";
      expect(await fail(createMaterialOrder(buyer, { ...base, key: key() }))).toMatchObject({ status: 503, code: "payments_no_instructions" });
    } finally { vi.unstubAllEnvs(); mocked.payments.mode = "manual"; mocked.payments.manualInstructions = INSTRUCTIONS; }
    expect(await db.marketOrder.count({ where: { buyerId: buyer } })).toBe(0);

    // Ishlab chiqish/test muhitida (to'lov tizimi sozlanmagan): soxta to'lov.
    mocked.payments.mode = "off";
    try {
      const m = (await createMaterialOrder(buyer, { ...base, key: key() })).order;
      expect(m).toMatchObject({ method: "mock", state: "pay", canMockPay: true, instructions: null, canUploadReceipt: false });
      expect(await fail(createMaterialOrder(buyer, { ids: [w.b1.id], key: key(), expectedTotalUzs: 5000 }))).toMatchObject({ status: 409, code: "open_order", extra: { orderId: m.id } });
      expect(await fail(uploadReceipt(buyer, m.id, { name: "chek.png", bytes: png() }))).toMatchObject({ status: 409 }); // chek bilan to'lanmaydi
      const other = await user("other");
      expect(await fail(mockPayOrder(other, m.id))).toMatchObject({ status: 404 }); // boshqa odamning buyurtmasi

      const before = await stock(w.a1.id);
      const paid = (await mockPayOrder(buyer, m.id)).order;
      expect(paid).toMatchObject({ state: "paid", canMockPay: false });
      expect(paid.items[0]).toMatchObject({ fileId: w.a1.mainFileId, fileName: expect.stringMatching(/\.docx$/) });
      expect(await stock(w.a1.id)).toBe(before + 1);
      expect((await mockPayOrder(buyer, m.id)).order.state).toBe("paid"); // takror: hech narsa o'zgarmaydi
      expect(await stock(w.a1.id)).toBe(before + 1);
      expect(await payOf(m.reference)).toMatchObject({ status: "PAID", provider: "mock", providerRef: `mock-${m.id}` });
    } finally { mocked.payments.mode = "manual"; }
  }, T);

  it("chek bilan to'lov: yuklash, administrator tasdiqlaydi, material ochiladi (yuklab olish, sotuvlar soni, xabar); takror tasdiq hech narsani o'zgartirmaydi", async () => {
    const w = await world(); const buyer = await user("buyer3"); const stranger = await user("stranger3");
    mocked.notify.mockClear();
    const order = (await createMaterialOrder(buyer, { ids: [w.a1.id, w.b1.id], key: key(), expectedTotalUzs: 14000 })).order;
    const pay = await payOf(order.reference);
    const sold = async () => [await stock(w.a1.id), await stock(w.b1.id)];
    expect(await sold()).toEqual([0, 0]);

    // To'lovdan oldin fayl berilmaydi (xaridorga ham, begonaga ham).
    for (const id of [buyer, stranger]) expect(await fail(productFileBytes(who(id), w.a1.mainFileId))).toMatchObject({ status: 404 });

    // Noto'g'ri fayllar rad etiladi; begona odam boshqaning buyurtmasini ko'ra olmaydi va chek yuklay olmaydi.
    expect(await fail(uploadReceipt(buyer, order.id, { name: "chek.txt", bytes: Buffer.from("oddiy matn") }))).toMatchObject({ status: 400 });
    expect(await fail(uploadReceipt(buyer, order.id, { name: "chek.png", bytes: Buffer.from("bu rasm emas, oddiy matn. ".repeat(10)) }))).toMatchObject({ status: 400 });
    expect(await fail(uploadReceipt(buyer, order.id, { name: "katta.png", bytes: Buffer.alloc(RECEIPT_MAX_BYTES + 1, 1) }))).toMatchObject({ status: 400 });
    expect(await fail(uploadReceipt(stranger, order.id, { name: "chek.png", bytes: png() }))).toMatchObject({ status: 404 });
    expect(await fail(myOrder(stranger, order.id))).toMatchObject({ status: 404 });
    expect(await db.paymentReceipt.count({ where: { paymentId: pay.id } })).toBe(0);

    // To'g'ri chek.
    const bytes = png();
    const up = (await uploadReceipt(buyer, order.id, { name: "C:\\fakepath\\mening chekim.PNG", bytes })).order;
    expect(up).toMatchObject({ state: "checking", canCancel: false, canUploadReceipt: true });
    expect(up.receipts).toHaveLength(1);
    expect(up.receipts[0]).toMatchObject({ name: "mening chekim.PNG", status: "PENDING", sizeBytes: bytes.length, rejectReason: null });
    expect([...mem.files.keys()].some((p) => p.startsWith(`receipts/${pay.id}/`) && p.endsWith(".png"))).toBe(true);
    expect(mocked.notify).toHaveBeenCalledWith(adminId, expect.objectContaining({ title: "Yangi chek", href: "/admin/materiallar/buyurtmalar" }));
    expect(await fail(uploadReceipt(buyer, order.id, { name: "boshqa-nom.png", bytes }))).toMatchObject({ status: 409 }); // bir xil fayl ikki marta qabul qilinmaydi
    const got = await receiptFile(up.receipts[0].id);
    expect(Buffer.compare(got.bytes, bytes)).toBe(0);
    expect(got.mime).toBe("image/png");

    // Tekshiruv paytida: fayl yo'q, sotuv hisoblanmagan, buyurtmani bekor qilib bo'lmaydi.
    expect(await fail(productFileBytes(who(buyer), w.a1.mainFileId))).toMatchObject({ status: 404 });
    expect(await sold()).toEqual([0, 0]);
    expect(await fail(cancelMyOrder(buyer, order.id))).toMatchObject({ status: 409, code: "receipt_pending" });

    // Administrator tasdiqlaydi.
    expect(await decideOrder(adminId, order.id, { action: "approve" })).toEqual({ ok: true, already: false });
    const paid = (await myOrder(buyer, order.id)).order;
    expect(paid).toMatchObject({ state: "paid", canCancel: false, canUploadReceipt: false, instructions: null });
    expect(paid.paidAt).not.toBeNull();
    expect(paid.receipts.map((r) => r.status)).toEqual(["APPROVED"]);
    expect(paid.items.map((i) => i.fileId).sort()).toEqual([w.a1.mainFileId, w.b1.mainFileId].sort());
    expect(await sold()).toEqual([1, 1]);
    expect(mocked.notify).toHaveBeenCalledWith(buyer, expect.objectContaining({ title: "To'lov tasdiqlandi", href: `/market/buyurtmalar/${order.id}` }));
    expect(mocked.notify).toHaveBeenCalledWith(sellerA, expect.objectContaining({ title: "Materialingiz sotildi", href: "/market/sotuvchi" }));
    expect(mocked.notify).toHaveBeenCalledWith(sellerB, expect.objectContaining({ title: "Materialingiz sotildi" }));

    // Yuklab olish: faqat to'lagan xaridor; faqat asosiy fayl; har yuklash audit jurnaliga yoziladi.
    const file = await productFileBytes(who(buyer), w.a1.mainFileId);
    expect(Buffer.compare(file.bytes, MAIN_BYTES)).toBe(0);
    expect(await db.auditLog.count({ where: { userId: buyer, action: "materials.download" } })).toBe(1);
    expect(await fail(productFileBytes(who(stranger), w.a1.mainFileId))).toMatchObject({ status: 404 });
    expect(await fail(productFileBytes(who(buyer), w.a1.previewFileId))).toMatchObject({ status: 404 }); // namuna fayli bu yo'l bilan berilmaydi

    // Takror tasdiq (ikki marta bosish) hech narsani o'zgartirmaydi; to'langan buyurtmada rad etiladigan chek yo'q.
    expect(await decideOrder(adminId, order.id, { action: "approve" })).toEqual({ ok: true, already: true });
    expect(await sold()).toEqual([1, 1]);
    expect(await fail(decideOrder(adminId, order.id, { action: "reject", reason: "keyinroq rad etish" }))).toMatchObject({ status: 409 });

    // Sotib olingan material: savatchada "owned", qayta buyurtma berilmaydi, sahifada "sotib olingan".
    expect((await quoteCart({ id: buyer }, [w.a1.id, w.a2.id])).lines.map((l) => l.state)).toEqual(["owned", "ok"]);
    expect(await fail(createMaterialOrder(buyer, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 }))).toMatchObject({ status: 409, code: "cart_changed" });
    expect(await productPage(w.a1.slug, who(buyer))).toMatchObject({ owned: true, purchasable: false });
    expect(await productPage(w.a2.slug, who(buyer))).toMatchObject({ owned: false, purchasable: true });
    expect(await productPage(w.a1.slug, who(stranger))).toMatchObject({ owned: false, purchasable: true });

    // Material keyin sotuvdan olinsa (qoralama) fayl yopiladi, qaytarilsa ochiladi; buyurtmasi bor material hech qachon o'chirilmaydi.
    await db.marketProduct.update({ where: { id: w.a1.id }, data: { status: "DRAFT" } });
    expect(await fail(productFileBytes(who(buyer), w.a1.mainFileId))).toMatchObject({ status: 404 });
    expect((await myOrder(buyer, order.id)).order.items.find((i) => i.productId === w.a1.id)).toMatchObject({ fileId: null, slug: null });
    expect(await fail(deleteProduct(sellerA, w.a1.id))).toMatchObject({ status: 409, code: "has_orders" });
    expect(await db.marketProduct.count({ where: { id: w.a1.id } })).toBe(1);
    await db.marketProduct.update({ where: { id: w.a1.id }, data: { status: "ON_SALE" } });
    expect(Buffer.compare((await productFileBytes(who(buyer), w.a1.mainFileId)).bytes, MAIN_BYTES)).toBe(0);
  }, T);

  it("bir xil chek parallel yuklansa: bitta qator qoladi, ikkinchisi 409 oladi va birinchisining fayli ombordan o'chib ketmaydi", async () => {
    const w = await world(); const buyer = await user("buyer3b");
    const order = (await createMaterialOrder(buyer, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 })).order;
    const twin = png();
    const par = await Promise.allSettled([
      uploadReceipt(buyer, order.id, { name: "juft-1.png", bytes: twin }),
      uploadReceipt(buyer, order.id, { name: "juft-2.png", bytes: twin }),
    ]);
    expect(par.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = par.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    expect((lost?.reason as { status?: number } | undefined)?.status).toBe(409);
    const rows = await db.paymentReceipt.findMany({ where: { paymentId: (await payOf(order.reference)).id } });
    expect(rows).toHaveLength(1);
    expect(mem.files.has(rows[0].storagePath)).toBe(true);
    expect(Buffer.compare((await receiptFile(rows[0].id)).bytes, twin)).toBe(0);
  }, T);

  it("chek rad etilsa: sabab xaridorga ko'rinadi, buyurtma ochiq qoladi; yangi chek yuklanadi va tasdiqlanadi", async () => {
    const w = await world(); const buyer = await user("buyer4");
    mocked.notify.mockClear();
    const order = (await createMaterialOrder(buyer, { ids: [w.a2.id], key: key(), expectedTotalUzs: 7000 })).order;
    expect(await fail(decideOrder(adminId, order.id, { action: "reject", reason: "Summa mos kelmadi" }))).toMatchObject({ status: 409 }); // hali chek yo'q

    await uploadReceipt(buyer, order.id, { name: "birinchi.jpg", bytes: jpg() });
    expect(await decideOrder(adminId, order.id, { action: "reject", reason: "Summa mos kelmadi" })).toEqual({ ok: true, already: false });
    const after = (await myOrder(buyer, order.id)).order;
    expect(after).toMatchObject({ state: "pay", canCancel: true, canUploadReceipt: true });
    expect(after.receipts).toHaveLength(1);
    expect(after.receipts[0]).toMatchObject({ status: "REJECTED", rejectReason: "Summa mos kelmadi" });
    expect(mocked.notify).toHaveBeenCalledWith(buyer, expect.objectContaining({ title: "Chekingiz rad etildi", href: `/market/buyurtmalar/${order.id}` }));
    expect(await stock(w.a2.id)).toBe(0);
    expect(await fail(decideOrder(adminId, order.id, { action: "reject", reason: "yana rad etish" }))).toMatchObject({ status: 409 }); // kutilayotgan chek qolmagan

    await uploadReceipt(buyer, order.id, { name: "ikkinchi.png", bytes: png() });
    expect((await myOrder(buyer, order.id)).order.state).toBe("checking");
    expect(await decideOrder(adminId, order.id, { action: "approve" })).toEqual({ ok: true, already: false });
    const done = (await myOrder(buyer, order.id)).order;
    expect(done.state).toBe("paid");
    expect(done.receipts.map((r) => r.status)).toEqual(["REJECTED", "APPROVED"]);
    expect(await stock(w.a2.id)).toBe(1);
  }, T);

  it("bekor qilish va chegaralar: begona ko'rmaydi; cheklar soni cheklangan; chek tekshiruvda bekor qilib bo'lmaydi; bekordan keyin yangi buyurtma; admin bekor qilsa cheklar yopiladi", async () => {
    const w = await world(); const buyer = await user("buyer5"); const stranger = await user("stranger5");
    const o1 = (await createMaterialOrder(buyer, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 })).order;
    expect(await fail(cancelMyOrder(stranger, o1.id))).toMatchObject({ status: 404 });
    expect(await fail(mockPayOrder(stranger, o1.id))).toMatchObject({ status: 404 });
    expect((await myOrders(stranger)).orders).toEqual([]);

    // Cheklar soni chegaralangan (5 ta).
    const pay1 = await payOf(o1.reference);
    await db.paymentReceipt.createMany({
      data: Array.from({ length: 5 }, (_, i) => ({ paymentId: pay1.id, uploaderId: buyer, storagePath: `receipts/${pay1.id}/x${i}.png`, originalName: `x${i}.png`, mime: "image/png", sizeBytes: 200, sha256: `${tag}${i}`.padEnd(64, "0"), status: "REJECTED", rejectReason: "sinov" })),
    });
    expect(await fail(uploadReceipt(buyer, o1.id, { name: "oltinchi.png", bytes: png() }))).toMatchObject({ status: 409 });
    expect((await myOrder(buyer, o1.id)).order).toMatchObject({ canUploadReceipt: false, canCancel: true });

    // Xaridor bekor qiladi: yopiladi, chek yuklab bo'lmaydi, takror bekor qilib bo'lmaydi.
    const canceled = (await cancelMyOrder(buyer, o1.id)).order;
    expect(canceled).toMatchObject({ state: "canceled", canCancel: false, canUploadReceipt: false });
    expect(await fail(uploadReceipt(buyer, o1.id, { name: "chek.png", bytes: png() }))).toMatchObject({ status: 409 });
    expect(await fail(cancelMyOrder(buyer, o1.id))).toMatchObject({ status: 409 });
    expect(await fail(decideOrder(adminId, o1.id, { action: "approve" }))).toMatchObject({ status: 409 }); // bekor qilingan buyurtmani tasdiqlab bo'lmaydi

    // Bekordan keyin yangi buyurtma mumkin. Chek tekshiruvda bo'lsa xaridor bekor qila olmaydi; rad etilgach qila oladi.
    const o2 = (await createMaterialOrder(buyer, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 })).order;
    expect(o2.id).not.toBe(o1.id);
    await uploadReceipt(buyer, o2.id, { name: "chek.png", bytes: png() });
    expect(await fail(cancelMyOrder(buyer, o2.id))).toMatchObject({ status: 409, code: "receipt_pending" });
    await decideOrder(adminId, o2.id, { action: "reject", reason: "Chek o'qilmayapti" });
    expect((await cancelMyOrder(buyer, o2.id)).order.state).toBe("canceled");

    // Administrator bekor qilsa kutilayotgan cheklar navbatda qolmaydi (rad etiladi).
    const o3 = (await createMaterialOrder(buyer, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 })).order;
    await uploadReceipt(buyer, o3.id, { name: "chek.png", bytes: png() });
    await cancelPayment((await payOf(o3.reference)).id, { userId: adminId, admin: true });
    const c3 = (await myOrder(buyer, o3.id)).order;
    expect(c3.state).toBe("canceled");
    expect(c3.receipts.map((r) => [r.status, r.rejectReason])).toEqual([["REJECTED", "Buyurtma bekor qilindi."]]);
    expect(await stock(w.a1.id)).toBe(0);
  }, T);

  it("muddat: o'tgan buyurtma yopiladi, yangisi berilishi mumkin; kech kelgan chek tekshiruvga tushadi; chek tekshiruvdagi buyurtma muddati o'tsa ham yopilmaydi", async () => {
    const w = await world(); const buyer = await user("buyer6"); const late = await user("late6");
    const past = () => new Date(Date.now() - 60_000);
    const o1 = (await createMaterialOrder(buyer, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 })).order;
    await db.marketOrder.update({ where: { id: o1.id }, data: { expiresAt: past() } });
    const expired = (await myOrder(buyer, o1.id)).order;
    expect(expired).toMatchObject({ state: "expired", canCancel: false, canUploadReceipt: true });
    expect((await payOf(o1.reference)).status).toBe("EXPIRED");

    const o2 = await createMaterialOrder(buyer, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 }); // muddati o'tgan buyurtma "ochiq" hisoblanmaydi
    expect(o2.created).toBe(true);

    // Pulni o'tkazib, chekni kech yuklagan xaridor: to'lov tekshiruvga (REVIEW) o'tadi, admin tasdiqlaydi.
    const lateUp = (await uploadReceipt(buyer, o1.id, { name: "kech.png", bytes: png() })).order;
    expect(lateUp.state).toBe("review");
    expect((await payOf(o1.reference)).status).toBe("REVIEW");
    expect(await decideOrder(adminId, o1.id, { action: "approve" })).toEqual({ ok: true, already: false });
    expect((await myOrder(buyer, o1.id)).order).toMatchObject({ state: "paid", receipts: [expect.objectContaining({ status: "APPROVED" })] });
    expect(await stock(w.a1.id)).toBe(1);

    // Chek tekshiruvda turgan buyurtma muddati o'tsa ham yopilmaydi (administrator hal qiladi) va ochiq hisoblanadi.
    const o3 = (await createMaterialOrder(late, { ids: [w.a2.id], key: key(), expectedTotalUzs: 7000 })).order;
    await uploadReceipt(late, o3.id, { name: "chek.png", bytes: png() });
    await db.marketOrder.update({ where: { id: o3.id }, data: { expiresAt: past() } });
    expect((await myOrder(late, o3.id)).order.state).toBe("checking");
    expect((await payOf(o3.reference)).status).toBe("PENDING");
    expect(await fail(createMaterialOrder(late, { ids: [w.b1.id], key: key(), expectedTotalUzs: 5000 }))).toMatchObject({ status: 409, code: "open_order", extra: { orderId: o3.id } });
  }, T);

  it("bepul material: buyurtma darhol to'langan, to'lov tizimi kerak emas; sotuvlar soni oshadi; qayta olinmaydi", async () => {
    const w = await world(); const buyer = await user("buyer7");
    mocked.payments.mode = "off"; mocked.payments.manualInstructions = "";
    vi.stubEnv("NODE_ENV", "production"); // to'lov tizimi yo'q ishlab chiqarishda ham bepul buyurtma ishlaydi
    try {
      const before = await stock(w.free.id);
      const r = await createMaterialOrder(buyer, { ids: [w.free.id], key: key(), expectedTotalUzs: 0 });
      expect(r.created).toBe(true);
      expect(r.order).toMatchObject({ state: "paid", method: "free", totalUzs: 0, canCancel: false, canUploadReceipt: false, canMockPay: false, instructions: null });
      expect(r.order.items[0]).toMatchObject({ fileId: w.free.mainFileId, priceUzs: 0 });
      expect(await payOf(r.order.reference)).toMatchObject({ status: "PAID", provider: "free", amount: 0 });
      expect(await stock(w.free.id)).toBe(before + 1);
      expect(Buffer.compare((await productFileBytes(who(buyer), w.free.mainFileId)).bytes, MAIN_BYTES)).toBe(0);
      expect((await quoteCart({ id: buyer }, [w.free.id, w.a1.id])).lines.map((l) => l.state)).toEqual(["owned", "ok"]);
      expect(await fail(createMaterialOrder(buyer, { ids: [w.free.id], key: key(), expectedTotalUzs: 0 }))).toMatchObject({ status: 409, code: "cart_changed" });
      expect(await stock(w.free.id)).toBe(before + 1);
    } finally { vi.unstubAllEnvs(); mocked.payments.mode = "manual"; mocked.payments.manualInstructions = INSTRUCTIONS; }
  }, T);

  it("to'lov qaytarilsa: yuklab olish yopiladi, sotuvlar soni kamayadi, material qayta sotib olinadi; qaytarilganni tasdiqlab bo'lmaydi", async () => {
    const w = await world(); const buyer = await user("buyer8");
    mocked.notify.mockClear();
    const order = (await createMaterialOrder(buyer, { ids: [w.a1.id, w.b1.id], key: key(), expectedTotalUzs: 14000 })).order;
    await uploadReceipt(buyer, order.id, { name: "chek.png", bytes: png() });
    await decideOrder(adminId, order.id, { action: "approve" });
    const sold = async () => [await stock(w.a1.id), await stock(w.b1.id)];
    expect(await sold()).toEqual([1, 1]);

    const pay = await payOf(order.reference);
    expect(await refundPayment(pay.id, adminId)).toEqual({ ok: true });
    const after = (await myOrder(buyer, order.id)).order;
    expect(after.state).toBe("refunded");
    expect(after.items.every((i) => i.fileId === null)).toBe(true);
    expect(await fail(productFileBytes(who(buyer), w.a1.mainFileId))).toMatchObject({ status: 404 });
    expect(await sold()).toEqual([0, 0]);
    expect((await quoteCart({ id: buyer }, [w.a1.id])).lines[0].state).toBe("ok");
    expect(mocked.notify).toHaveBeenCalledWith(buyer, expect.objectContaining({ title: "To'lov qaytarildi", href: "/market/buyurtmalar" }));
    expect(await fail(decideOrder(adminId, order.id, { action: "approve" }))).toMatchObject({ status: 409 });
    expect(await fail(refundPayment(pay.id, adminId))).toMatchObject({ status: 409 });
    expect(await sold()).toEqual([0, 0]);
  }, T);

  it("admin ro'yxati: tekshirishni kutayotgan cheklar, takror chek belgisi, filtrlar", async (ctx) => {
    // Ro'yxat so'rovi butun bazadagi muddati o'tgan buyurtmalarni EXPIRED qiladi: haqiqiy buyurtmalar bo'lsa ularga tegmaymiz.
    const real = await db.marketOrder.count({ where: { buyer: { email: { not: { startsWith: "realdb-test-" } } } } });
    if (real > 0) ctx.skip("Bazada haqiqiy buyurtmalar bor: admin ro'yxatini sinash ularga tegishi mumkin.");

    const w = await world(); const b1 = await user("buyerA9"); const b2 = await user("buyerB9"); const b3 = await user("buyerC9");
    const o1 = (await createMaterialOrder(b1, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 })).order;
    const o2 = (await createMaterialOrder(b2, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 })).order;
    const o3 = (await createMaterialOrder(b3, { ids: [w.a1.id], key: key(), expectedTotalUzs: 9000 })).order; // chek yo'q
    const same = png();
    await uploadReceipt(b1, o1.id, { name: "chek.png", bytes: same });
    await uploadReceipt(b2, o2.id, { name: "chek.png", bytes: same }); // bir xil fayl boshqa xaridordan: qabul qilinadi, lekin admin ko'radi

    const attention = await adminOrders("attention");
    const m1 = attention.orders.find((o) => o.id === o1.id)!; const m2 = attention.orders.find((o) => o.id === o2.id)!;
    expect(m1).toMatchObject({ state: "checking", canApprove: true, canReject: true, buyer: expect.stringContaining("__TEST__") });
    expect(m1.receipts[0]).toMatchObject({ status: "PENDING", mime: "image/png", elsewhere: 1 });
    expect(m2.receipts[0].elsewhere).toBe(1);
    expect(attention.attention).toBeGreaterThanOrEqual(2);
    expect(attention.orders.some((o) => o.id === o3.id)).toBe(false); // cheki yo'q buyurtma "kutayotganlar"da emas

    const all = await adminOrders("all");
    expect(all.orders.find((o) => o.id === o3.id)).toMatchObject({ state: "pay", canApprove: true, canReject: false });
    expect(all.total).toBeGreaterThanOrEqual(3);
    expect(all.pages).toBeGreaterThanOrEqual(1);

    expect((await adminOrders("paid")).orders.some((o) => o.id === o1.id)).toBe(false);
    await decideOrder(adminId, o1.id, { action: "approve" });
    expect((await adminOrders("paid")).orders.some((o) => o.id === o1.id)).toBe(true);
    expect((await adminOrders("attention")).orders.some((o) => o.id === o1.id)).toBe(false); // hal qilindi
  }, T);
});

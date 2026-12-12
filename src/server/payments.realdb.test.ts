import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { signBody } from "./paymentlogic";
import { INFRA_RETRY, raceWithRetry, withInfraRetry } from "./realdb-util";

/**
 * HAQIQIY BAZADA sinov (foydalanuvchi ruxsati bilan). Faqat REAL_DB_TESTS=1 va DATABASE_URL bo'lganda ishlaydi, aks holda o'tkazib yuboriladi.
 * Ishga tushirish: `npm run test:realdb` (avval .env.local ga DATABASE_URL qo'yilgan bo'lishi kerak).
 *
 * Xavfsizlik qoidalari:
 * - faqat shu sinov yaratgan qatorlar ishlatiladi: email "realdb-test-<belgi>-...@example.invalid", kurs nomi "__TEST__ kurs <belgi>";
 * - oxirida (xato bo'lsa ham) hammasi o'chiriladi: foydalanuvchilar (to'lov, kirish, bildirishnoma ular bilan birga ketadi), audit yozuvlari, webhook xabarlari;
 * - bildirishnomalar soxtalashtirilgan: haqiqiy adminlarga xabar bormaydi; to'lov sozlamasi (SiteSetting) o'qilmaydi va o'zgartirilmaydi;
 * - haqiqiy pul, haqiqiy provayder va haqiqiy foydalanuvchilar ishtirok etmaydi.
 */
const ON = process.env.REAL_DB_TESTS === "1" && Boolean(process.env.DATABASE_URL);
const T = 180_000;

vi.mock("./notify", () => ({ notify: vi.fn(async () => {}) }));
vi.mock("./settings", () => ({ getSetting: vi.fn(async () => ({ mode: "manual", manualInstructions: "sinov", minPriceUzs: 0 })) }));

import { cancelPayment, confirmPayment, createOrder, handleWebhook, refundPayment } from "./payments";

const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let seq = 0; // har chaqiruvda yangi qiymat: test tarmoq xatosidan keyin qayta yuritilsa (realdb-util.ts), oldingi urinish qoldig'i bilan to'qnashmaydi
const mail = (n: string) => `realdb-test-${tag}-${n}-${++seq}@example.invalid`;
const secret = `whsec-${tag}`;
const eid = (n: string) => `realdb-${tag}-${n}-${++seq}`;
const body = (o: Record<string, unknown>) => JSON.stringify({ status: "paid", ...o });
const send = (raw: string) => handleWebhook(raw, signBody(secret, raw));

describe.skipIf(!ON)("to'lov oqimi: HAQIQIY BAZA (sinov foydalanuvchilari, oxirida o'chiriladi)", { retry: INFRA_RETRY }, () => {
  let course = "";
  const buyer = async (n: string) => (await db.user.create({ data: { email: mail(n), name: "__TEST__ xaridor" } })).id;
  const order = async (userId: string) => {
    const r = await createOrder(userId, { kind: "COURSE", courseId: course });
    if (r.free) throw new Error("sinov kursi pullik bo'lishi kerak");
    return r.payment;
  };
  const status = async (id: string) => (await db.payment.findUnique({ where: { id }, select: { status: true } }))?.status;
  const access = (userId: string) => db.courseAccess.count({ where: { userId, courseId: course } });

  async function cleanup() {
    const users = await db.user.findMany({ where: { email: { startsWith: `realdb-test-${tag}-` } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    const pays = await db.payment.findMany({ where: { userId: { in: ids } }, select: { id: true } });
    for (const p of pays) await db.auditLog.deleteMany({ where: { meta: { path: ["paymentId"], equals: p.id } } });
    await db.auditLog.deleteMany({ where: { userId: { in: ids } } });
    await db.webhookEvent.deleteMany({ where: { provider: "webhook", eventId: { startsWith: `realdb-${tag}-` } } });
    await db.user.deleteMany({ where: { id: { in: ids } } }); // to'lov, kurs, kirish, obuna, bildirishnoma ular bilan birga o'chadi
    await db.course.deleteMany({ where: { title: { startsWith: `__TEST__ kurs ${tag}` } } });
  }

  beforeAll(async () => {
    process.env.PAYMENT_WEBHOOK_SECRET = secret;
    console.info("Haqiqiy baza serveri:", new URL(process.env.DATABASE_URL!).host);
    await withInfraRetry(async () => { // tarmoq xatosida qayta: har urinishda yangi muallif; ortiqchasi tozalashda o'chadi
      const author = await db.user.create({ data: { email: mail("author"), name: "__TEST__ muallif" } });
      course = (await db.course.create({ data: { authorId: author.id, title: `__TEST__ kurs ${tag}`, priceUzs: 5000, status: "APPROVED", approvedAt: new Date() } })).id;
    });
  }, T);
  afterAll(() => withInfraRetry(cleanup), T);

  it("buyurtma PENDING, kirish yo'q; to'g'ri 'paid' tasdiqlaydi, takroriy xabar ikkinchi marta kirish bermaydi", async () => {
    const u = await buyer("b1");
    const p = await order(u);
    expect(p).toMatchObject({ amount: 5000, status: "PENDING" });
    expect(await access(u)).toBe(0);
    const raw = body({ eventId: eid("1"), reference: p.reference, amount: 5000 });
    expect(await send(raw)).toEqual({ ok: true });
    expect(await send(raw)).toEqual({ duplicate: true });
    expect(await status(p.id)).toBe("PAID");
    expect(await access(u)).toBe(1);
  }, T);

  it("bir vaqtda 6 ta 'paid' xabari: kirish bir marta beriladi, xato chiqmaydi", async () => {
    // Tarmoq xatosi (pooler: P1001/P1017) chiqqan urinish yaroqsiz: yangi buyurtma bilan qaytadan; mantiqiy xato darhol xato (realdb-util.ts).
    const { ctx, results, attempts } = await raceWithRetry(async (n) => {
      const u = await buyer(`b2-${n}`);
      const p = await order(u);
      await Promise.all(Array.from({ length: 6 }, () => db.$queryRaw`select 1`)); // ulanishlar oldindan ochiladi
      return { ctx: { u, p }, results: await Promise.allSettled(Array.from({ length: 6 }, (_, i) => send(body({ eventId: eid(`par${n}-${i}`), reference: p.reference, amount: 5000 })))) };
    });
    console.info(`6 ta parallel 'paid': ${attempts}-urinishda toza natija`);
    expect(results.filter((x): x is PromiseRejectedResult => x.status === "rejected").map((x) => String((x.reason as Error)?.message).slice(-120))).toEqual([]); // xato chiqmaydi
    expect(await status(ctx.p.id)).toBe("PAID");
    expect(await access(ctx.u)).toBe(1);
  }, T * 2);

  it("bekor qilingan buyurtmaga kech kelgan 'paid': REVIEW, kirish yo'q; foydalanuvchi bekor qila olmaydi; admin tasdiqlasa kirish bir marta ochiladi", async () => {
    const u = await buyer("b3");
    const p = await order(u);
    await cancelPayment(p.id, { userId: u, admin: false });
    expect(await status(p.id)).toBe("CANCELED");
    expect(await send(body({ eventId: eid("late"), reference: p.reference, amount: 5000 }))).toEqual({ ok: true });
    expect(await status(p.id)).toBe("REVIEW");
    expect(await access(u)).toBe(0);
    await expect(cancelPayment(p.id, { userId: u, admin: false })).rejects.toMatchObject({ status: 409 });
    expect((await confirmPayment(p.id, { adminId: "realdb-admin" })).already).toBe(false);
    expect((await confirmPayment(p.id, { adminId: "realdb-admin" })).already).toBe(true);
    expect(await status(p.id)).toBe("PAID");
    expect(await access(u)).toBe(1);
  }, T);

  it("summa mos kelmasa REVIEW, kirish yo'q; 'failed' xabari uni o'zgartirmaydi; admin bekor qila oladi", async () => {
    const u = await buyer("b4");
    const p = await order(u);
    expect(await send(body({ eventId: eid("mis"), reference: p.reference, amount: 1 }))).toEqual({ ok: true });
    expect(await status(p.id)).toBe("REVIEW");
    await send(body({ eventId: eid("fail"), status: "failed", reference: p.reference, amount: 1 }));
    expect(await status(p.id)).toBe("REVIEW");
    expect(await access(u)).toBe(0);
    await cancelPayment(p.id, { userId: "realdb-admin", admin: true });
    expect(await status(p.id)).toBe("CANCELED");
  }, T);

  it("qaytarish: to'langan to'lov REFUNDED bo'ladi va kirish olib tashlanadi", async () => {
    const u = await buyer("b5");
    const p = await order(u);
    await confirmPayment(p.id, { adminId: "realdb-admin" });
    expect(await access(u)).toBe(1);
    await refundPayment(p.id, "realdb-admin");
    expect(await status(p.id)).toBe("REFUNDED");
    expect(await access(u)).toBe(0);
  }, T);
});

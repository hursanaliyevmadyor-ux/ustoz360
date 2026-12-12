import type { PrismaClient } from "@prisma/client";

/**
 * Haqiqiy baza sinovlari uchun yordamchi (faqat `*.realdb.test.ts` ishlatadi).
 * Bu kompyuterdan Supabase pooler'ga ulanish ba'zan uziladi yoki ochilmaydi (P1001, P1017, P2024...): ko'pincha bir paytda
 * bir nechta yangi ulanish ochilganda yoki ulanish uzoq bekor turib qolganda. Bu ilova xatosi emas, shuning uchun:
 *  - testlar faqat TARMOQ xatosida qayta yuritiladi (`INFRA_RETRY`), har urinish yangi ma'lumot bilan;
 *  - tozalash (`withInfraRetry`) tarmoq xatosida qayta uriniladi, shunda bazada sinov qoldig'i qolmaydi;
 *  - mantiqiy xato (kutilmagan holat kodi, ikkita muvaffaqiyat, noto'g'ri holat) qayta yuritilmaydi: darhol xato bo'ladi.
 */
const INFRA_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);
const INFRA_TEXT = /Can't reach database server|closed the connection|Timed out fetching a new connection|Timed out during query execution/i;

/** Prisma ulanish/tarmoq xatosimi (ilova mantig'iga aloqasi yo'q). */
export function isInfraError(e: unknown): boolean {
  const x = e as { code?: unknown; message?: unknown } | null;
  return INFRA_CODES.has(String(x?.code ?? "")) || INFRA_TEXT.test(String(x?.message ?? e));
}

/** Vitest `retry` sozlamasi: faqat tarmoq xatosida testni yangidan yuritadi (xato matni bo'yicha). */
export const INFRA_RETRY = { count: 3, delay: 3000, condition: new RegExp(`${INFRA_TEXT.source}|\\bP(?:1001|1002|1008|1017|2024)\\b`, "i") } as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Idempotent amalni (masalan, tozalash) tarmoq xatosida qayta urinib bajaradi; boshqa xato darhol tashlanadi. */
export async function withInfraRetry<T>(fn: () => Promise<T>, tries = 5, delayMs = 2000): Promise<T> {
  for (let n = 1; ; n++) {
    try { return await fn(); } catch (e) {
      if (n >= tries || !isInfraError(e)) throw e;
      await sleep(delayMs * n);
    }
  }
}

export type RaceAttempt<C> = { ctx: C; results: PromiseSettledResult<unknown>[] };

/**
 * `attempt(n)` yangi ma'lumot yaratib, parallel so'rovlarni yuboradi va natijalarini qaytaradi. Natijalar orasida tarmoq xatosi bo'lsa,
 * urinish `tries` martagacha qaytadan yuritiladi; oxirgi urinish natijasi (va nechanchi urinish ekani) qaytariladi.
 */
export async function raceWithRetry<C>(attempt: (n: number) => Promise<RaceAttempt<C>>, tries = 4): Promise<RaceAttempt<C> & { attempts: number }> {
  for (let n = 1; ; n++) {
    const r = await attempt(n);
    if (n >= tries || !r.results.some((x) => x.status === "rejected" && isInfraError(x.reason))) return { ...r, attempts: n };
  }
}

/**
 * Oldingi uzilib qolgan sinovlardan qolgan SINOV qatorlarini tozalaydi (faqat `olderThanMs` dan eski: boshqa ishlayotgan sinovga tegmaydi).
 * Faqat email'i "realdb-test-…@example.invalid" bo'lgan foydalanuvchilar va ularga bog'liq mahsulot/audit yozuvlari o'chiriladi.
 */
export async function sweepStale(db: PrismaClient, olderThanMs = 3_600_000): Promise<number> {
  const users = await db.user.findMany({ where: { email: { startsWith: "realdb-test-", endsWith: "@example.invalid" }, createdAt: { lt: new Date(Date.now() - olderThanMs) } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  if (!ids.length) return 0;
  await deleteTestOrders(db, ids);
  await db.marketProduct.deleteMany({ where: { sellerId: { in: ids } } });
  await db.auditLog.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  return ids.length;
}

/**
 * Sinov foydalanuvchilarining buyurtma qoldiqlarini o'chiradi. Tartib muhim (bog'lanishlar Restrict): avval buyurtmalar (qatorlari kaskad bilan),
 * keyin cheklar, so'ng to'lovlar. To'lov tasdiqlanganda provayder nomidan yozilgan audit qatori (userId bo'sh) to'lov id'si bo'yicha topiladi.
 * Mahsulotlarni (sotuvchiga Restrict) va foydalanuvchilarni o'chirishdan OLDIN chaqiring.
 */
export async function deleteTestOrders(db: PrismaClient, userIds: string[]): Promise<void> {
  if (!userIds.length) return;
  const payments = await db.payment.findMany({ where: { userId: { in: userIds } }, select: { id: true } });
  const paymentIds = payments.map((p) => p.id);
  try {
    await db.marketOrder.deleteMany({ where: { buyerId: { in: userIds } } });
    await db.paymentReceipt.deleteMany({ where: { paymentId: { in: paymentIds } } });
  } catch (e) {
    // Buyurtma jadvallari hali bazaga qo'llanmagan (migratsiya oldidan): o'chiriladigan qator ham yo'q.
    if ((e as { code?: unknown } | null)?.code !== "P2021") throw e;
  }
  for (const id of paymentIds) await db.auditLog.deleteMany({ where: { userId: null, meta: { path: ["paymentId"], equals: id } } });
  await db.payment.deleteMany({ where: { id: { in: paymentIds } } });
}

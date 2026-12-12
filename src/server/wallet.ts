import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { ApiError } from "./auth";
import { audit } from "./audit";
import { db } from "./db";
import { notify } from "./notify";
import { getSetting } from "./settings";
import { checkHold, grantSchema, isService, priceToCharge, SERVICES, type ServiceKey } from "./walletlogic";

/** USTOZ HAMYON: UC hisob daftari xizmati. Qoidalar: walletlogic.ts, docs/MARKET.md 18-bo'lim. */
type Tx = Prisma.TransactionClient;
const lock = (tx: Tx, userId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"coin:" + userId}))`;
const balanceIn = async (tx: Tx | typeof db, userId: string) => (await tx.coinLedger.aggregate({ where: { userId }, _sum: { delta: true } }))._sum.delta ?? 0;
const TX = { maxWait: 15000, timeout: 60000 };

export async function walletOverview(userId: string) {
  const [w, balance, rows] = await Promise.all([getSetting("wallet"), balanceIn(db, userId), db.coinLedger.findMany({ where: { userId, type: { not: "COMMIT" } }, orderBy: { createdAt: "desc" }, take: 30 })]);
  return {
    enabled: w.enabled, balance,
    services: SERVICES.map((s) => ({ key: s.key, label: s.label, price: w.prices[s.key] })),
    history: rows.map((r) => ({ id: r.id, type: r.type, delta: r.delta, service: r.service, note: r.note, createdAt: r.createdAt.toISOString() })),
  };
}

/**
 * Xizmatlar uchun (ichki, API emas): UC ni band qiladi. Narx serverdagi sozlamadan. Keyin xizmat muvaffaqiyatli bo'lsa commitHold, bo'lmasa releaseHold.
 * Qaytadi: holdId.
 */
export async function holdCoins(userId: string, service: ServiceKey, ref?: string) {
  if (!isService(service)) throw new ApiError(400, "Noma'lum xizmat.");
  const w = await getSetting("wallet");
  const id = randomUUID();
  await db.$transaction(async (tx) => {
    await lock(tx, userId);
    const c = checkHold({ enabled: w.enabled, price: w.prices[service], balance: await balanceIn(tx, userId) });
    if (!c.ok) throw new ApiError(c.status, c.message, c.code);
    await tx.coinLedger.create({ data: { id, userId, delta: -c.price, type: "HOLD", holdId: id, service, ref: ref?.slice(0, 120) } });
  }, TX);
  return id;
}

async function resolveHold(holdId: string, type: "COMMIT" | "RELEASE") {
  const hold = await db.coinLedger.findUnique({ where: { id: holdId } });
  if (!hold || hold.type !== "HOLD") throw new ApiError(404, "Band qilingan UC topilmadi.");
  try {
    await db.$transaction(async (tx) => {
      await lock(tx, hold.userId);
      await tx.coinLedger.create({ data: { id: randomUUID(), userId: hold.userId, delta: type === "RELEASE" ? -hold.delta : 0, type, holdId, service: hold.service, ref: hold.ref } });
    }, TX);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ApiError(409, "Bu band allaqachon yakunlangan.", "resolved");
    throw e;
  }
}
/** Xizmat bajarildi: UC sarflangan deb yakunlanadi. */
export const commitHold = (holdId: string) => resolveHold(holdId, "COMMIT");
/** Xizmat bajarilmadi: UC qaytariladi. */
export const releaseHold = (holdId: string) => resolveHold(holdId, "RELEASE");

/**
 * Xizmatni UC evaziga bajaradi. Hamyon yopiq yoki xizmatga narx qo'yilmagan bo'lsa `fn` oddiy (bepul) ishlaydi.
 * Narx bo'lsa: UC band qilinadi (yetmasa 402), `fn` muvaffaqiyatli bo'lsa (xato tashlamasa va `isOk` true bersa) yakunlanadi, aks holda UC qaytariladi.
 */
export async function chargeFor<T>(userId: string, service: ServiceKey, fn: () => Promise<T>, opts: { ref?: string; isOk?: (r: T) => boolean } = {}): Promise<T> {
  const w = await getSetting("wallet");
  if (priceToCharge(w.enabled, w.prices[service]) == null) return fn();
  const holdId = await holdCoins(userId, service, opts.ref);
  let r: T;
  try { r = await fn(); } catch (e) { await releaseHold(holdId).catch((x) => console.error("release", holdId, (x as Error).message)); throw e; }
  if (opts.isOk && !opts.isOk(r)) { await releaseHold(holdId).catch((x) => console.error("release", holdId, (x as Error).message)); return r; }
  await commitHold(holdId).catch((x) => console.error("commit", holdId, (x as Error).message));
  return r;
}

// ---------- admin ----------

export async function adminWallet() {
  const [w, rows] = await Promise.all([getSetting("wallet"), db.coinLedger.findMany({ where: { type: { not: "COMMIT" } }, orderBy: { createdAt: "desc" }, take: 40, include: { user: { select: { email: true } } } })]);
  return {
    enabled: w.enabled, prices: w.prices, services: SERVICES,
    recent: rows.map((r) => ({ id: r.id, email: r.user.email, type: r.type, delta: r.delta, service: r.service, note: r.note, createdAt: r.createdAt.toISOString() })),
  };
}

export async function grantCoins(adminId: string, input: unknown) {
  const b = grantSchema.parse(input);
  const user = await db.user.findUnique({ where: { email: b.email }, select: { id: true } });
  if (!user) throw new ApiError(404, "Bunday email bilan foydalanuvchi topilmadi.");
  const id = randomUUID();
  await db.$transaction(async (tx) => { await lock(tx, user.id); await tx.coinLedger.create({ data: { id, userId: user.id, delta: b.amountUc, type: "GRANT", note: b.note, createdBy: adminId } }); }, TX);
  await audit(adminId, "wallet.grant", { ledgerId: id, amountUc: b.amountUc });
  await notify(user.id, { kind: "payment", title: "UstCoin qo'shildi", text: `Hisobingizga ${b.amountUc} UC qo'shildi.`, href: "/market/hamyon" });
  return { id };
}
import { Prisma } from "@prisma/client";
import { ApiError } from "./auth";
import { audit } from "./audit";
import { db } from "./db";
import { adminIds, requireSeller } from "./materials";
import { notify } from "./notify";
import { balanceOf, canPay, checkRequest, payoutDecisionSchema, payoutRequestSchema, RESERVING, type PayoutDecision, type PayoutRequest } from "./payoutlogic";
import { getSetting } from "./settings";

/** Sotuvchiga pul chiqarish (qo'lda, admin orqali). Qoidalar: payoutlogic.ts, docs/MARKET.md 17-bo'lim. */
const PAGE = 30;
type Tx = Prisma.TransactionClient;

/** Sotuvchining to'langan pullik savdolaridan hisoblangan ulushi (qotirilgan qiymatlar) va band qilingan so'rovlar summasi. */
async function totals(tx: Tx | typeof db, sellerId: string, excludeId?: string) {
  const e = await tx.$queryRaw<{ s: bigint | null }[]>`
    SELECT COALESCE(SUM(i."sellerShareUzs"), 0)::bigint AS s FROM "MarketOrderItem" i
    JOIN "MarketOrder" o ON o."id" = i."orderId" JOIN "Payment" p ON p."id" = o."paymentId"
    WHERE i."sellerId" = ${sellerId} AND p."status" = 'PAID' AND i."unitPriceUzs" > 0`;
  const r = await tx.sellerPayout.aggregate({ where: { sellerId, status: { in: RESERVING }, ...(excludeId && { id: { not: excludeId } }) }, _sum: { amountUzs: true } });
  const paid = await tx.sellerPayout.aggregate({ where: { sellerId, status: "PAID", ...(excludeId && { id: { not: excludeId } }) }, _sum: { amountUzs: true } });
  return { earnedUzs: Number(e[0]?.s ?? 0), reservedUzs: r._sum.amountUzs ?? 0, paidUzs: paid._sum.amountUzs ?? 0 };
}

export async function payoutOverview(userId: string) {
  await requireSeller(userId);
  const [mat, t, list] = await Promise.all([getSetting("materials"), totals(db, userId), db.sellerPayout.findMany({ where: { sellerId: userId }, orderBy: { createdAt: "desc" }, take: 20 })]);
  const { availableUzs, debtUzs } = balanceOf(t.earnedUzs, t.reservedUzs);
  const open = list.find((p) => p.status === "REQUESTED") ?? null;
  return {
    enabled: mat.payoutsEnabled, minUzs: mat.minPayoutUzs, earnedUzs: t.earnedUzs, paidOutUzs: t.paidUzs, availableUzs, debtUzs, openId: open?.id ?? null,
    payouts: list.map((p) => ({ id: p.id, amountUzs: p.amountUzs, status: p.status, destination: p.destination, rejectReason: p.rejectReason, reference: p.reference, createdAt: p.createdAt.toISOString(), processedAt: p.processedAt?.toISOString() ?? null })),
  };
}

export async function requestPayout(userId: string, input: unknown) {
  const body: PayoutRequest = payoutRequestSchema.parse(input);
  const shop = await requireSeller(userId);
  const mat = await getSetting("materials");
  let id: string;
  try {
    id = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"payout:" + userId}))`;
      const t = await totals(tx, userId);
      const c = checkRequest({ enabled: mat.payoutsEnabled, minUzs: mat.minPayoutUzs, amountUzs: body.amountUzs, earnedUzs: t.earnedUzs, reservedUzs: t.reservedUzs });
      if (!c.ok) throw new ApiError(409, c.message, c.code);
      const open = await tx.sellerPayout.findFirst({ where: { sellerId: userId, status: "REQUESTED" }, select: { id: true } });
      if (open) throw new ApiError(409, "Sizda kutilayotgan so'rov bor: u hal bo'lgunicha yangisini yuborib bo'lmaydi.", "open_request", { payoutId: open.id });
      return (await tx.sellerPayout.create({ data: { sellerId: userId, amountUzs: body.amountUzs, destination: body.destination }, select: { id: true } })).id;
    }, { maxWait: 15000, timeout: 60000 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ApiError(409, "Sizda kutilayotgan so'rov bor.", "open_request");
    throw e;
  }
  await audit(userId, "materials.payout_request", { payoutId: id, amountUzs: body.amountUzs });
  await Promise.all((await adminIds()).map((a) => notify(a, { kind: "payment", title: "Pul chiqarish so'rovi", text: `${shop.shopName}: ${body.amountUzs.toLocaleString("uz-UZ")} so'm.`, href: "/admin/materiallar/tolovlar" })));
  return { id };
}

export async function cancelPayout(userId: string, id: string) {
  const r = await db.sellerPayout.updateMany({ where: { id, sellerId: userId, status: "REQUESTED" }, data: { status: "CANCELED", processedAt: new Date() } });
  if (r.count === 0) throw new ApiError(409, "So'rovni bekor qilib bo'lmaydi (topilmadi yoki allaqachon hal bo'lgan).", "not_open");
  await audit(userId, "materials.payout_cancel", { payoutId: id });
  return { ok: true };
}

// ---------- admin ----------

export async function adminPayouts(filter: "open" | "all", page: number) {
  const where: Prisma.SellerPayoutWhereInput = filter === "open" ? { status: "REQUESTED" } : {};
  const [rows, total, openCount] = await Promise.all([
    db.sellerPayout.findMany({ where, orderBy: { createdAt: filter === "open" ? "asc" : "desc" }, skip: (Math.max(1, page) - 1) * PAGE, take: PAGE, include: { seller: { select: { email: true, sellerApplication: { select: { shopName: true } } } } } }),
    db.sellerPayout.count({ where }), db.sellerPayout.count({ where: { status: "REQUESTED" } }),
  ]);
  const withBalance = await Promise.all(rows.map(async (p) => ({ p, t: p.status === "REQUESTED" ? await totals(db, p.sellerId, p.id) : null })));
  return {
    total, page, pages: Math.max(1, Math.ceil(total / PAGE)), open: openCount,
    payouts: withBalance.map(({ p, t }) => ({
      id: p.id, shop: p.seller.sellerApplication?.shopName ?? "Sotuvchi", email: p.seller.email, amountUzs: p.amountUzs, status: p.status, destination: p.destination,
      rejectReason: p.rejectReason, reference: p.reference, createdAt: p.createdAt.toISOString(), processedAt: p.processedAt?.toISOString() ?? null,
      /** So'rovdan keyingi holat: sotuvchi ulushi hozir ham yetadimi (qaytarish bo'lgan bo'lishi mumkin). */
      coveredNow: t ? canPay(t.earnedUzs, t.paidUzs, p.amountUzs) : null,
    })),
  };
}

export async function decidePayout(adminId: string, id: string, input: unknown) {
  const d: PayoutDecision = payoutDecisionSchema.parse(input);
  const cur = await db.sellerPayout.findUnique({ where: { id }, select: { sellerId: true, amountUzs: true, status: true } });
  if (!cur) throw new ApiError(404, "So'rov topilmadi.");
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"payout:" + cur.sellerId}))`;
    if (d.action === "pay") {
      const t = await totals(tx, cur.sellerId, id);
      if (!canPay(t.earnedUzs, t.paidUzs, cur.amountUzs)) throw new ApiError(409, "Sotuvchi ulushi yetmaydi (savdo qaytarilgan bo'lishi mumkin). So'rovni rad eting.", "not_covered");
    }
    const data = d.action === "pay"
      ? { status: "PAID", reference: d.reference || null, processedBy: adminId, processedAt: new Date() }
      : { status: "REJECTED", rejectReason: d.reason, processedBy: adminId, processedAt: new Date() };
    const r = await tx.sellerPayout.updateMany({ where: { id, status: "REQUESTED" }, data });
    if (r.count === 0) throw new ApiError(409, "So'rov allaqachon hal bo'lgan.", "not_open");
  }, { maxWait: 15000, timeout: 60000 });
  await audit(adminId, d.action === "pay" ? "materials.payout_paid" : "materials.payout_rejected", { payoutId: id, amountUzs: cur.amountUzs });
  await notify(cur.sellerId, d.action === "pay"
    ? { kind: "payment", title: "Pul o'tkazildi", text: `${cur.amountUzs.toLocaleString("uz-UZ")} so'm sizga to'langan deb belgilandi.`, href: "/market/sotuvchi" }
    : { kind: "payment", title: "Pul chiqarish so'rovi rad etildi", text: d.reason, href: "/market/sotuvchi" });
  return { ok: true };
}
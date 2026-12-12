import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { notify } from "./notify";

/**
 * USTOZ MARKET, Materiallar: to'lov tasdiqlanganda / qaytarilganda buyurtmaga bog'liq amallar. payments.ts (to'lov xizmati) va materialorders.ts
 * (buyurtma xizmati) shu yerdan foydalanadi: o'zaro import aylanmasin deb alohida fayl.
 * Huquq (yuklab olish) alohida yoziladigan "ruxsat" emas: u to'lov holatidan (PAID) olinadi, shuning uchun qaytarilgan to'lovda o'zi yopiladi.
 */

/**
 * Tranzaksiya ichida: to'lov PAID bo'ldi. Sotuvlar soni oshadi, kutilayotgan cheklar tasdiqlangan deb belgilanadi.
 * Sotuvlar sonini `updatedAt` ga tegmasdan oshiramiz (sotuv materialni "yangilangan" qilib ko'rsatmasin).
 */
export async function grantMaterialOrder(tx: Prisma.TransactionClient, paymentId: string, reviewerId: string | null) {
  const order = await tx.marketOrder.findUnique({ where: { paymentId }, select: { id: true, items: { select: { productId: true } } } });
  if (!order) return null;
  for (const it of order.items) await tx.$executeRaw`UPDATE "MarketProduct" SET "salesCount" = "salesCount" + 1 WHERE "id" = ${it.productId}`;
  await tx.paymentReceipt.updateMany({ where: { paymentId, status: "PENDING" }, data: { status: "APPROVED", reviewedBy: reviewerId, reviewedAt: new Date() } });
  return order.id;
}

/** Tranzaksiya ichida: to'lov qaytarildi. Sotuvlar soni kamayadi (noldan pastga tushmaydi); yuklab olish huquqi to'lov holatidan o'zi yopiladi. */
export async function revokeMaterialOrder(tx: Prisma.TransactionClient, paymentId: string) {
  const order = await tx.marketOrder.findUnique({ where: { paymentId }, select: { id: true, items: { select: { productId: true } } } });
  if (!order) return null;
  for (const it of order.items) await tx.$executeRaw`UPDATE "MarketProduct" SET "salesCount" = GREATEST("salesCount" - 1, 0) WHERE "id" = ${it.productId}`;
  return order.id;
}

const list = (titles: string[]) => (titles.length <= 1 ? `«${titles[0] ?? "Material"}»` : `«${titles[0]}» va yana ${titles.length - 1} ta`);

/** To'lov tasdiqlangandan keyin: xaridorga va har bir sotuvchiga xabar. Xabar yuborilmasa asosiy amal buzilmaydi (notify xatoni yutadi). */
export async function notifyMaterialPaid(paymentId: string, buyerId: string, opts: { notifySellers: boolean } = { notifySellers: true }) {
  const order = await db.marketOrder.findUnique({ where: { paymentId }, select: { id: true, items: { select: { sellerId: true, title: true } } } });
  if (!order) return;
  await notify(buyerId, { kind: "payment", title: "To'lov tasdiqlandi", text: `${list(order.items.map((i) => i.title))}: materiallarni yuklab olishingiz mumkin.`, href: `/market/buyurtmalar/${order.id}` });
  if (!opts.notifySellers) return;
  const bySeller = new Map<string, string[]>();
  for (const i of order.items) bySeller.set(i.sellerId, [...(bySeller.get(i.sellerId) ?? []), i.title]);
  await Promise.all([...bySeller].map(([sellerId, titles]) => notify(sellerId, { kind: "market", title: "Materialingiz sotildi", text: `${list(titles)} sotib olindi.`, href: "/market/sotuvchi" })));
}

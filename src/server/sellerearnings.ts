import { db } from "./db";
import { summarizeEarnings } from "./earningslogic";
import { requireSeller } from "./materials";

/**
 * Sotuvchining hisoblangan daromadi (faqat o'qish). Faqat o'zining materiallari bo'yicha qatorlar; xaridorning shaxsiy ma'lumoti olinmaydi.
 * Pul bu yerda TO'LANMAYDI: to'lov (payout) tartibi tasdiqlanmagan (docs/MARKET.md, 8-bo'lim).
 */
const MAX_ROWS = 5000;

export async function sellerEarnings(userId: string) {
  const shop = await requireSeller(userId);
  const items = await db.marketOrderItem.findMany({
    where: { sellerId: userId },
    select: {
      productId: true, title: true, unitPriceUzs: true, platformShareUzs: true, sellerShareUzs: true,
      order: { select: { createdAt: true, payment: { select: { status: true, paidAt: true } } } },
    },
    orderBy: { order: { createdAt: "desc" } },
    take: MAX_ROWS + 1,
  });
  const truncated = items.length > MAX_ROWS;
  const rows = items.slice(0, MAX_ROWS).map((i) => ({
    productId: i.productId, title: i.title, unitPriceUzs: i.unitPriceUzs, platformShareUzs: i.platformShareUzs, sellerShareUzs: i.sellerShareUzs,
    paymentStatus: i.order.payment.status, paidAt: i.order.payment.paidAt?.toISOString() ?? null, createdAt: i.order.createdAt.toISOString(),
  }));
  return { shopName: shop.shopName, earnings: summarizeEarnings(rows), truncated };
}

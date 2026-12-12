/**
 * USTOZ MARKET, sotuvchi daromadi: toza hisob (bazaga tegmaydi, testlanadi).
 *
 * Manba faqat buyurtma qatorlari: narx, platforma va sotuvchi ulushi buyurtma paytida QOTIRILGAN (komissiya keyin o'zgarsa ham eski hisob o'zgarmaydi),
 * holat esa to'lovdan olinadi. Alohida daftar jadvali yo'q: bitta haqiqat manbai. Xaridorning shaxsiy ma'lumoti chiqarilmaydi.
 * Bu bosqichda pul sotuvchiga TO'LANMAYDI va to'lov (payout) tartibi tasdiqlanmagan: bu yerda faqat hisoblangan daromad ko'rsatiladi.
 */
export type EarningRow = {
  productId: string; title: string; unitPriceUzs: number; platformShareUzs: number; sellerShareUzs: number;
  paymentStatus: string; paidAt: string | null; createdAt: string;
};
export type ProductEarning = { productId: string; title: string; sales: number; sellerUzs: number };
export type RecentSale = { productId: string; title: string; at: string; priceUzs: number; sellerUzs: number };
export type Earnings = {
  /** To'langan (PAID) pullik buyurtmalar bo'yicha sotuvchi ulushi, sotuvchiga hisoblangan. */
  confirmedUzs: number; confirmedCount: number;
  /** Shu savdolarning umumiy narxi va platforma ulushi (grossUzs = platformUzs + confirmedUzs). */
  grossUzs: number; platformUzs: number;
  /** To'langan bepul yuklab olishlar soni (pul yo'q). */
  freeCount: number;
  /** To'lovi hali tasdiqlanmagan (kutilmoqda yoki tekshiruvda) buyurtmalar: kelajakdagi, kafolatsiz. */
  pendingUzs: number; pendingCount: number;
  /** Qaytarilgan (REFUNDED) savdolar: daromaddan chiqarilgan. */
  refundedUzs: number; refundedCount: number;
  byProduct: ProductEarning[]; recent: RecentSale[];
};

const PENDING = new Set(["PENDING", "REVIEW"]);
export const RECENT_LIMIT = 20;
export const BY_PRODUCT_LIMIT = 50;

export function summarizeEarnings(rows: EarningRow[]): Earnings {
  const e: Earnings = { confirmedUzs: 0, confirmedCount: 0, grossUzs: 0, platformUzs: 0, freeCount: 0, pendingUzs: 0, pendingCount: 0, refundedUzs: 0, refundedCount: 0, byProduct: [], recent: [] };
  const per = new Map<string, ProductEarning>();
  const paid: RecentSale[] = [];
  for (const r of rows) {
    if (r.paymentStatus === "PAID") {
      if (r.unitPriceUzs === 0) { e.freeCount++; continue; }
      e.confirmedUzs += r.sellerShareUzs; e.confirmedCount++; e.grossUzs += r.unitPriceUzs; e.platformUzs += r.platformShareUzs;
      const p = per.get(r.productId) ?? { productId: r.productId, title: r.title, sales: 0, sellerUzs: 0 };
      p.sales++; p.sellerUzs += r.sellerShareUzs; per.set(r.productId, p);
      paid.push({ productId: r.productId, title: r.title, at: r.paidAt ?? r.createdAt, priceUzs: r.unitPriceUzs, sellerUzs: r.sellerShareUzs });
    } else if (PENDING.has(r.paymentStatus)) {
      if (r.unitPriceUzs > 0) { e.pendingUzs += r.sellerShareUzs; e.pendingCount++; }
    } else if (r.paymentStatus === "REFUNDED") {
      if (r.unitPriceUzs > 0) { e.refundedUzs += r.sellerShareUzs; e.refundedCount++; }
    }
    // FAILED, CANCELED, EXPIRED va boshqalar hisobga olinmaydi.
  }
  e.byProduct = [...per.values()].sort((a, b) => b.sellerUzs - a.sellerUzs || b.sales - a.sales || a.title.localeCompare(b.title)).slice(0, BY_PRODUCT_LIMIT);
  e.recent = paid.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, RECENT_LIMIT);
  return e;
}

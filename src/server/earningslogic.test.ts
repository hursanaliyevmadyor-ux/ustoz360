import { describe, expect, it } from "vitest";
import { BY_PRODUCT_LIMIT, RECENT_LIMIT, summarizeEarnings, type EarningRow } from "./earningslogic";
import { splitSale } from "./marketmoney";

let n = 0;
const row = (o: Partial<EarningRow> & { price?: number; bps?: number } = {}): EarningRow => {
  const price = o.price ?? 10_000;
  const s = splitSale(price, o.bps ?? 1500);
  n++;
  return {
    productId: o.productId ?? "p1", title: o.title ?? "Material 1", unitPriceUzs: price, platformShareUzs: s.platformUzs, sellerShareUzs: s.sellerUzs,
    paymentStatus: o.paymentStatus ?? "PAID", paidAt: o.paidAt === undefined ? `2026-12-${String(10 + (n % 15)).padStart(2, "0")}T10:00:00.000Z` : o.paidAt, createdAt: o.createdAt ?? "2026-12-01T10:00:00.000Z",
  };
};

describe("sotuvchi daromadi", () => {
  it("bo'sh ro'yxat: hamma nol", () => {
    expect(summarizeEarnings([])).toEqual({ confirmedUzs: 0, confirmedCount: 0, grossUzs: 0, platformUzs: 0, freeCount: 0, pendingUzs: 0, pendingCount: 0, refundedUzs: 0, refundedCount: 0, byProduct: [], recent: [] });
  });

  it("faqat to'langan savdo daromadga qo'shiladi; yig'indi: umumiy = platforma + sotuvchi", () => {
    const e = summarizeEarnings([row({ price: 10_000 }), row({ price: 12_345 })]);
    expect(e.confirmedCount).toBe(2);
    expect(e.grossUzs).toBe(22_345);
    expect(e.platformUzs + e.confirmedUzs).toBe(e.grossUzs);
    expect(e.confirmedUzs).toBe(8_500 + (12_345 - Math.floor((12_345 * 1500) / 10_000)));
  });

  it("holatlar: kutilayotgan alohida, qaytarilgan alohida, bekor/xato/muddati o'tgan hisobga olinmaydi", () => {
    const e = summarizeEarnings([
      row({ paymentStatus: "PAID", price: 10_000 }), row({ paymentStatus: "PENDING", price: 20_000 }), row({ paymentStatus: "REVIEW", price: 30_000 }),
      row({ paymentStatus: "REFUNDED", price: 40_000 }), row({ paymentStatus: "CANCELED" }), row({ paymentStatus: "EXPIRED" }), row({ paymentStatus: "FAILED" }),
    ]);
    expect(e.confirmedUzs).toBe(8_500);
    expect(e.pendingCount).toBe(2);
    expect(e.pendingUzs).toBe(17_000 + 25_500);
    expect(e.refundedCount).toBe(1);
    expect(e.refundedUzs).toBe(34_000);
    expect(e.grossUzs).toBe(10_000);
  });

  it("bepul yuklab olish pulga ta'sir qilmaydi, faqat sanaladi", () => {
    const e = summarizeEarnings([row({ price: 0 }), row({ price: 0, productId: "p2" }), row({ price: 10_000 })]);
    expect(e.freeCount).toBe(2);
    expect(e.confirmedCount).toBe(1);
    expect(e.byProduct.map((p) => p.productId)).toEqual(["p1"]);
  });

  it("komissiya buyurtma paytida qotirilgan: har qator o'z foizi bilan hisoblanadi", () => {
    const e = summarizeEarnings([row({ price: 10_000, bps: 1500 }), row({ price: 10_000, bps: 2000 })]);
    expect(e.confirmedUzs).toBe(8_500 + 8_000);
    expect(e.platformUzs).toBe(1_500 + 2_000);
  });

  it("materiallar bo'yicha: ko'p daromaddan kamiga; teng bo'lsa ko'p savdo, keyin nom", () => {
    const e = summarizeEarnings([
      row({ productId: "a", title: "A", price: 10_000 }), row({ productId: "b", title: "B", price: 30_000 }), row({ productId: "a", title: "A", price: 10_000 }),
      row({ productId: "c", title: "C", price: 20_000 }),
    ]);
    // b: 25 500; a va c teng (17 000), lekin a ning savdosi ko'p.
    expect(e.byProduct.map((p) => [p.productId, p.sales, p.sellerUzs])).toEqual([["b", 1, 25_500], ["a", 2, 17_000], ["c", 1, 17_000]]);
  });

  it("so'nggi savdolar: yangisi birinchi, chegaralangan; to'lov sanasi yo'q bo'lsa buyurtma sanasi olinadi", () => {
    const rows = Array.from({ length: RECENT_LIMIT + 5 }, (_, i) => row({ productId: `p${i}`, paidAt: `2026-11-${String(i + 1).padStart(2, "0")}T00:00:00.000Z` }));
    const e = summarizeEarnings(rows);
    expect(e.recent).toHaveLength(RECENT_LIMIT);
    expect(e.recent[0].at > e.recent[1].at).toBe(true);
    const e2 = summarizeEarnings([row({ paidAt: null, createdAt: "2026-12-05T00:00:00.000Z" })]);
    expect(e2.recent[0].at).toBe("2026-12-05T00:00:00.000Z");
  });

  it("materiallar ro'yxati chegarasi", () => {
    const rows = Array.from({ length: BY_PRODUCT_LIMIT + 10 }, (_, i) => row({ productId: `p${i}`, title: `M${i}` }));
    expect(summarizeEarnings(rows).byProduct).toHaveLength(BY_PRODUCT_LIMIT);
  });

  it("natijada xaridor haqida hech narsa yo'q", () => {
    const e = summarizeEarnings([row()]);
    expect(JSON.stringify(e)).not.toMatch(/buyer|email|userId/i);
  });
});

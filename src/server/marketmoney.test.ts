import { describe, expect, it } from "vitest";
import { DEFAULT_COMMISSION_BPS, MAX_AMOUNT_UZS, coinsForUzs, reverseSplit, splitSale, uzsForCoins } from "./marketmoney";

describe("splitSale (15% komissiya)", () => {
  it("100 000 so'm: platforma 15 000, sotuvchi 85 000", () => {
    expect(splitSale(100_000)).toEqual({ amountUzs: 100_000, commissionBps: 1500, platformUzs: 15_000, sellerUzs: 85_000 });
  });

  it("toq summada yig'indi doim summaga teng, platforma ulushi pastga yaxlitlanadi", () => {
    const s = splitSale(1001); // 15% = 150,15
    expect(s.platformUzs).toBe(150);
    expect(s.sellerUzs).toBe(851);
    expect(s.platformUzs + s.sellerUzs).toBe(1001);
  });

  it("0 so'm: ikkala ulush 0", () => {
    expect(splitSale(0)).toMatchObject({ platformUzs: 0, sellerUzs: 0 });
  });

  it("1 dan 20 000 gacha har bir summada: yig'indi teng, ulushlar manfiy emas, platforma 15% dan oshmaydi", () => {
    for (let a = 1; a <= 20_000; a++) {
      const s = splitSale(a);
      expect(s.platformUzs + s.sellerUzs).toBe(a);
      expect(s.platformUzs).toBeGreaterThanOrEqual(0);
      expect(s.sellerUzs).toBeGreaterThanOrEqual(0);
      expect(s.platformUzs * 10_000).toBeLessThanOrEqual(a * DEFAULT_COMMISSION_BPS);
    }
  });

  it("komissiya o'zgarsa yangi hisob o'zgaradi, avval qayd etilgan hisob o'zgarmaydi", () => {
    const eski = splitSale(100_000, 1500);
    const yangi = splitSale(100_000, 2000);
    expect(yangi.platformUzs).toBe(20_000);
    expect(eski).toEqual({ amountUzs: 100_000, commissionBps: 1500, platformUzs: 15_000, sellerUzs: 85_000 });
  });

  it("eng katta ruxsat etilgan summada ham aniq (float xatosiz)", () => {
    const s = splitSale(MAX_AMOUNT_UZS);
    expect(s.platformUzs).toBe(15_000_000_000);
    expect(s.platformUzs + s.sellerUzs).toBe(MAX_AMOUNT_UZS);
  });

  it("noto'g'ri kiritishni rad etadi", () => {
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, MAX_AMOUNT_UZS + 1, "100" as unknown as number]) {
      expect(() => splitSale(bad)).toThrow(RangeError);
    }
    for (const bad of [-1, 10_001, 12.5, Number.NaN]) expect(() => splitSale(1000, bad)).toThrow(RangeError);
  });
});

describe("reverseSplit (qaytarish)", () => {
  it("asl bilan yig'indisi nol, asl yozuv o'zgarmaydi", () => {
    const s = splitSale(85_500);
    const copy = { ...s };
    const r = reverseSplit(s);
    expect(r.platformUzs + s.platformUzs).toBe(0);
    expect(r.sellerUzs + s.sellerUzs).toBe(0);
    expect(s).toEqual(copy);
  });

  it("0 ulushda manfiy nol chiqmaydi", () => {
    expect(Object.is(reverseSplit(splitSale(0)).platformUzs, 0)).toBe(true);
  });
});

describe("UstCoin: 1 UC = 100 so'm", () => {
  it("tasdiqlangan misollar", () => {
    expect(coinsForUzs(10_000)).toBe(100);
    expect(coinsForUzs(25_000)).toBe(250);
    expect(coinsForUzs(50_000)).toBe(500);
    expect(coinsForUzs(100_000)).toBe(1000);
  });

  it("100 so'mga bo'linmaydigan summa jimgina yaxlitlanmaydi, xato beradi", () => {
    expect(() => coinsForUzs(25_001)).toThrow(RangeError);
    expect(() => coinsForUzs(99)).toThrow(RangeError);
  });

  it("noto'g'ri kiritishni rad etadi", () => {
    for (const bad of [-100, 1.5, Number.NaN]) expect(() => coinsForUzs(bad)).toThrow(RangeError);
    for (const bad of [-1, 2.5, Number.NaN, MAX_AMOUNT_UZS]) expect(() => uzsForCoins(bad)).toThrow(RangeError);
  });

  it("UC dan so'mga va orqaga aylanma aniq", () => {
    for (const uc of [0, 1, 100, 250, 1000, 123_456]) expect(coinsForUzs(uzsForCoins(uc))).toBe(uc);
  });
});

import { describe, expect, it } from "vitest";
import { ADMIN_LIST_STATUSES, PRODUCT_ACTIONS, PRODUCT_STATUSES } from "../server/productlogic";
import { ADMIN_STATUS_FILTERS, fmtSize, isPriceApproved, parseTags, priceRule, priceSplit, PRODUCT_STATUS, shownPrice, statusLabel } from "./market-products";

describe("material holatlari", () => {
  it("serverdagi har bir holat uchun yorliq va rang bor", () => {
    for (const s of PRODUCT_STATUSES) { expect(PRODUCT_STATUS[s]?.t, s).toBeTruthy(); expect(PRODUCT_STATUS[s]?.v, s).toBeTruthy(); }
    expect(Object.keys(PRODUCT_STATUS).sort()).toEqual([...PRODUCT_STATUSES].sort());
  });
  it("noma'lum holat o'zi ko'rsatiladi", () => { expect(statusLabel("ON_SALE")).toBe("Sotuvda"); expect(statusLabel("YANGI")).toBe("YANGI"); });
  it("admin filtri qoralamasiz va serverdagi ro'yxat bilan bir xil", () => {
    expect([...ADMIN_STATUS_FILTERS].sort()).toEqual([...ADMIN_LIST_STATUSES].sort());
    expect(ADMIN_STATUS_FILTERS[0]).toBe("REVIEW");
  });
});

describe("narx tasdiqlangan holatlar", () => {
  it("holat o'tishlariga mos: tasdiqlashdan keyingi holatlar tasdiqlangan, qolganlari faqat taklif", () => {
    expect(PRODUCT_STATUSES.filter((s) => isPriceApproved(s))).toEqual(["APPROVED", "ON_SALE", "SUSPENDED"]);
    for (const a of ["approve", "publish", "unpublish", "suspend", "restore"] as const) expect(isPriceApproved(PRODUCT_ACTIONS[a].to), a).toBe(true);
    for (const a of ["submit", "withdraw", "reopen", "changes", "reject"] as const) expect(isPriceApproved(PRODUCT_ACTIONS[a].to), a).toBe(false);
  });
  it("shownPrice: tasdiqlangan bo'lsa sotuv narxi, aks holda sotuvchi taklifi", () => {
    const p = { priceUzs: 9000, proposedPriceUzs: 12000 };
    expect(shownPrice({ ...p, status: "ON_SALE" })).toBe(9000);
    expect(shownPrice({ ...p, status: "REVIEW" })).toBe(12000);
    expect(shownPrice({ ...p, status: "NOMA'LUM" })).toBe(12000);
  });
});

describe("fmtSize", () => {
  it.each([[0, "0 bayt"], [1023, "1023 bayt"], [1024, "1 KB"], [1536, "2 KB"], [340_000, "332 KB"], [1_048_576, "1 MB"], [1_572_864, "1,5 MB"], [4 * 1_048_576, "4 MB"], [200 * 1_048_576, "200 MB"]])("%i → %s", (n, s) => expect(fmtSize(n)).toBe(s));
  it("noto'g'ri qiymat chiziqcha bilan", () => { expect(fmtSize(-1)).toBe("—"); expect(fmtSize(NaN)).toBe("—"); });
});

describe("parseTags", () => {
  it("vergul, nuqtali vergul va yangi qator bilan ajratadi, bo'shlarini tashlaydi", () => {
    expect(parseTags("nazorat, test;  5-sinf\nchorak ,, ")).toEqual(["nazorat", "test", "5-sinf", "chorak"]);
    expect(parseTags("   ")).toEqual([]);
  });
});

describe("priceRule", () => {
  it("eng kam narx bo'lmasa uni tilga olmaydi", () => {
    expect(priceRule({ minPriceUzs: 0, maxPriceUzs: 10_000_000 })).toBe("Bepul bo'lsa 0. Ko'pi bilan 10 000 000 so'm.");
  });
  it("eng kam narx bo'lsa ikkala chegarani aytadi", () => {
    expect(priceRule({ minPriceUzs: 5000, maxPriceUzs: 10_000_000 })).toBe("Bepul bo'lsa 0. Pullik bo'lsa kamida 5 000 so'm, ko'pi bilan 10 000 000 so'm.");
  });
});

describe("priceSplit", () => {
  it("komissiya server bilan bir xil hisoblanadi", () => {
    expect(priceSplit(12000, 1500)).toEqual({ amountUzs: 12000, commissionBps: 1500, platformUzs: 1800, sellerUzs: 10200 });
    expect(priceSplit(999, 1500)).toMatchObject({ platformUzs: 149, sellerUzs: 850 }); // 149,85 pastga
  });
  it("bepul, kasr yoki noto'g'ri narx uchun bo'lish yo'q", () => {
    for (const p of [0, -5, 1.5, NaN, Infinity]) expect(priceSplit(p, 1500), String(p)).toBeNull();
  });
});

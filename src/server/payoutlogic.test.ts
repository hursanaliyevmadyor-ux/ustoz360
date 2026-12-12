import { describe, expect, it } from "vitest";
import { balanceOf, canPay, canTransition, checkRequest, payoutDecisionSchema, payoutRequestSchema } from "./payoutlogic";

const base = { enabled: true, minUzs: 10_000, amountUzs: 50_000, earnedUzs: 100_000, reservedUzs: 20_000 };
describe("payoutlogic", () => {
  it("balans manfiy bo'lmaydi, qarz alohida", () => {
    expect(balanceOf(100, 30)).toEqual({ availableUzs: 70, debtUzs: 0 });
    expect(balanceOf(100, 130)).toEqual({ availableUzs: 0, debtUzs: 30 });
  });
  it("so'rov tekshiruvi", () => {
    expect(checkRequest(base).ok).toBe(true);
    expect(checkRequest({ ...base, enabled: false })).toMatchObject({ ok: false, code: "closed" });
    expect(checkRequest({ ...base, amountUzs: 9_999 })).toMatchObject({ code: "below_min" });
    expect(checkRequest({ ...base, amountUzs: 80_001 })).toMatchObject({ code: "over_balance" });
    expect(checkRequest({ ...base, amountUzs: 80_000 }).ok).toBe(true);
    expect(checkRequest({ ...base, reservedUzs: 120_000 })).toMatchObject({ code: "debt" });
  });
  it("sxema: butun, musbat, manzil shart", () => {
    expect(payoutRequestSchema.safeParse({ amountUzs: 1000, destination: "Uzcard 8600 ...1234" }).success).toBe(true);
    expect(payoutRequestSchema.safeParse({ amountUzs: 0, destination: "Uzcard 1234" }).success).toBe(false);
    expect(payoutRequestSchema.safeParse({ amountUzs: 10.5, destination: "Uzcard 1234" }).success).toBe(false);
    expect(payoutRequestSchema.safeParse({ amountUzs: 1000, destination: "abc" }).success).toBe(false);
  });
  it("qaror: rad etishda sabab shart", () => {
    expect(payoutDecisionSchema.safeParse({ action: "reject" }).success).toBe(false);
    expect(payoutDecisionSchema.safeParse({ action: "reject", reason: "Rekvizit noto'g'ri" }).success).toBe(true);
    expect(payoutDecisionSchema.safeParse({ action: "pay" }).success).toBe(true);
  });
  it("holat o'tishlari faqat REQUESTED dan", () => {
    expect(canTransition("REQUESTED", "PAID")).toBe(true);
    expect(canTransition("PAID", "REJECTED")).toBe(false);
    expect(canTransition("CANCELED", "PAID")).toBe(false);
  });
  it("to'lashda ulush yetishi", () => {
    expect(canPay(100, 40, 60)).toBe(true);
    expect(canPay(100, 41, 60)).toBe(false);
  });
});
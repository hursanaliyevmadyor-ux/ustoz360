import { describe, expect, it } from "vitest";
import { checkHold, grantSchema, isService, priceToCharge } from "./walletlogic";

describe("walletlogic", () => {
  it("band qilish tekshiruvi", () => {
    expect(checkHold({ enabled: true, price: 5, balance: 10 })).toEqual({ ok: true, price: 5 });
    expect(checkHold({ enabled: false, price: 5, balance: 10 })).toMatchObject({ ok: false, code: "closed" });
    expect(checkHold({ enabled: true, price: null, balance: 10 })).toMatchObject({ ok: false, code: "no_price" });
    expect(checkHold({ enabled: true, price: 5, balance: 4 })).toMatchObject({ ok: false, code: "insufficient", status: 402 });
    expect(checkHold({ enabled: true, price: 5, balance: 5 }).ok).toBe(true);
  });
  it("pullik xizmat: faqat hamyon yoqiq va narx bor bo'lsa", () => {
    expect(priceToCharge(true, 5)).toBe(5);
    expect(priceToCharge(false, 5)).toBeNull();
    expect(priceToCharge(true, null)).toBeNull();
  });
  it("xizmat kaliti", () => { expect(isService("darsyor")).toBe(true); expect(isService("x")).toBe(false); });
  it("grant sxemasi", () => {
    expect(grantSchema.safeParse({ email: "A@b.uz", amountUc: 10, note: "Sovg'a" }).success).toBe(true);
    expect(grantSchema.safeParse({ email: "a@b.uz", amountUc: 0, note: "Sovg'a" }).success).toBe(false);
    expect(grantSchema.safeParse({ email: "a@b.uz", amountUc: 1.5, note: "Sovg'a" }).success).toBe(false);
    expect(grantSchema.safeParse({ email: "xato", amountUc: 5, note: "Sovg'a" }).success).toBe(false);
  });
});
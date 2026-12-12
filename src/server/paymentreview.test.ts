import { describe, expect, it } from "vitest";
import { PAYMENT_STATUSES, canTransition, decideWebhook } from "./paymentlogic";

describe("to'lov holat o'tishlari", () => {
  it("to'langan faqat qaytarilishi mumkin", () => {
    expect(canTransition("PAID", "REFUNDED")).toBe(true);
    for (const to of PAYMENT_STATUSES.filter((s) => s !== "REFUNDED")) expect(canTransition("PAID", to)).toBe(false);
    expect(canTransition("REFUNDED", "PAID")).toBe(false);
  });

  it("yopilgan buyurtma (FAILED, CANCELED, EXPIRED) to'g'ridan-to'g'ri PAID ga o'tmaydi, faqat tekshiruvga (REVIEW) tushadi", () => {
    for (const from of ["FAILED", "CANCELED", "EXPIRED"]) {
      expect(canTransition(from, "REVIEW")).toBe(true);
      expect(canTransition(from, "PAID")).toBe(false);
    }
  });

  it("kutilayotgan buyurtma tasdiqlanishi, rad etilishi, bekor bo'lishi, muddati tugashi yoki tekshiruvga tushishi mumkin", () => {
    for (const to of ["PAID", "FAILED", "CANCELED", "EXPIRED", "REVIEW"]) expect(canTransition("PENDING", to)).toBe(true);
    expect(canTransition("PENDING", "REFUNDED")).toBe(false);
  });

  it("tekshiruvdagi to'lovni admin tasdiqlaydi, rad etadi yoki bekor qiladi; qaytarib bo'lmaydi", () => {
    for (const to of ["PAID", "FAILED", "CANCELED"]) expect(canTransition("REVIEW", to)).toBe(true);
    expect(canTransition("REVIEW", "REFUNDED")).toBe(false);
  });

  it("noma'lum holatdan o'tish yo'q", () => {
    expect(canTransition("???", "PAID")).toBe(false);
  });
});

describe("decideWebhook (provayder xabariga qaror)", () => {
  it("kutilayotgan buyurtma + to'liq mos summa: tasdiqlash", () => {
    expect(decideWebhook("PENDING", "paid", true)).toEqual({ action: "confirm" });
  });

  it("kutilayotgan buyurtma + summa mos emas: kirish ochilmaydi, tekshiruvga", () => {
    expect(decideWebhook("PENDING", "paid", false)).toEqual({ action: "review", reason: "amount_mismatch" });
  });

  it("yopilgan buyurtmaga kech kelgan to'lov: tekshiruvga (summa mos bo'lsa ham kirish avtomatik ochilmaydi)", () => {
    for (const s of ["FAILED", "CANCELED", "EXPIRED"]) {
      expect(decideWebhook(s, "paid", true)).toEqual({ action: "review", reason: "late_payment" });
      expect(decideWebhook(s, "paid", false)).toEqual({ action: "review", reason: "late_payment_amount_mismatch" });
    }
  });

  it("allaqachon to'langan, tekshiruvdagi, qaytarilgan yoki noma'lum holatda 'paid' xabari hech narsani o'zgartirmaydi", () => {
    for (const s of ["PAID", "REVIEW", "REFUNDED", "NOMALUM"]) {
      expect(decideWebhook(s, "paid", true)).toEqual({ action: "ignore" });
      expect(decideWebhook(s, "paid", false)).toEqual({ action: "ignore" });
    }
  });

  it("'failed' xabari faqat kutilayotgan buyurtmani yopadi", () => {
    expect(decideWebhook("PENDING", "failed", true)).toEqual({ action: "fail" });
    for (const s of ["PAID", "REVIEW", "FAILED", "CANCELED", "EXPIRED", "REFUNDED"]) expect(decideWebhook(s, "failed", true)).toEqual({ action: "ignore" });
  });
});

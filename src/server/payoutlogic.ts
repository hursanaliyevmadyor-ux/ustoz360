import { z } from "zod";
import { MAX_AMOUNT_UZS } from "./marketmoney";

/**
 * USTOZ MARKET, sotuvchiga pul chiqarish (5b): toza mantiq (bazaga tegmaydi, testlanadi).
 * Tartib (foydalanuvchi qarori, 2026-12-12): qo'lda. Sotuvchi so'rov yuboradi, admin pulni o'zi o'tkazib "to'landi" deb belgilaydi.
 * Balans = to'langan (PAID) pullik buyurtma qatorlaridagi sotuvchi ulushi - (REQUESTED + PAID) so'rovlar summasi. Qaytarilgan savdo (REFUNDED) o'zi chiqib ketadi.
 * Qaytarish payoutdan keyin bo'lsa balans manfiy bo'lishi mumkin: ko'rsatishda 0 deb olinadi, qarz alohida ko'rinadi, yangi so'rov bloklanadi.
 */
export const PAYOUT_STATUSES = ["REQUESTED", "PAID", "REJECTED", "CANCELED"] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];
/** Balansdan band qiladigan holatlar. */
export const RESERVING: PayoutStatus[] = ["REQUESTED", "PAID"];

export const payoutRequestSchema = z.object({
  amountUzs: z.number().int("Summa butun so'm bo'lishi kerak.").positive("Summa noldan katta bo'lishi kerak.").max(MAX_AMOUNT_UZS),
  destination: z.string().trim().min(5, "Pul qayerga o'tkazilishini yozing (kamida 5 belgi).").max(200, "Ko'pi bilan 200 belgi."),
});
export type PayoutRequest = z.infer<typeof payoutRequestSchema>;

export const payoutDecisionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pay"), reference: z.string().trim().max(120).optional() }),
  z.object({ action: z.literal("reject"), reason: z.string().trim().min(5, "Sabab kamida 5 belgi.").max(300, "Sabab ko'pi bilan 300 belgi.") }),
]);
export type PayoutDecision = z.infer<typeof payoutDecisionSchema>;

/** Yechib olish mumkin bo'lgan summa (manfiy bo'lmaydi) va qarz (qaytarishdan keyin). */
export function balanceOf(earnedUzs: number, reservedUzs: number) {
  const raw = earnedUzs - reservedUzs;
  return { availableUzs: Math.max(0, raw), debtUzs: Math.max(0, -raw) };
}

export type RequestCheck = { ok: true } | { ok: false; code: "closed" | "below_min" | "over_balance" | "debt"; message: string };
export function checkRequest(o: { enabled: boolean; minUzs: number; amountUzs: number; earnedUzs: number; reservedUzs: number }): RequestCheck {
  if (!o.enabled) return { ok: false, code: "closed", message: "Pul chiqarish hozircha yopiq." };
  const { availableUzs, debtUzs } = balanceOf(o.earnedUzs, o.reservedUzs);
  if (debtUzs > 0) return { ok: false, code: "debt", message: "Qaytarilgan savdolar tufayli balans manfiy: yangi so'rov yuborib bo'lmaydi." };
  if (o.amountUzs < o.minUzs) return { ok: false, code: "below_min", message: `Eng kam summa ${o.minUzs.toLocaleString("uz-UZ")} so'm.` };
  if (o.amountUzs > availableUzs) return { ok: false, code: "over_balance", message: "Summa mavjud balansdan katta." };
  return { ok: true };
}

/** Admin "to'landi" deganda: boshqa to'langan so'rovlardan keyin ham sotuvchi ulushi yetishi kerak (so'rovdan keyin savdo qaytarilgan bo'lishi mumkin). */
export const canPay = (earnedUzs: number, paidOtherUzs: number, amountUzs: number) => earnedUzs - paidOtherUzs >= amountUzs;

const NEXT: Record<PayoutStatus, PayoutStatus[]> = { REQUESTED: ["PAID", "REJECTED", "CANCELED"], PAID: [], REJECTED: [], CANCELED: [] };
export const canTransition = (from: string, to: PayoutStatus) => (NEXT[from as PayoutStatus] ?? []).includes(to);

export const PAYOUT_LABEL: Record<PayoutStatus, string> = { REQUESTED: "Kutilmoqda", PAID: "To'langan", REJECTED: "Rad etilgan", CANCELED: "Bekor qilingan" };
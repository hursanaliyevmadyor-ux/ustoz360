import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** To'lov xizmatining toza qismi: bazaga tegmaydi, test qilinadi. */

// Chalkash belgilarsiz (0/O, 1/I yo'q): foydalanuvchi bank izohiga yozadi.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function makeReference(): string {
  const b = randomBytes(8);
  let s = "";
  for (let i = 0; i < 8; i++) s += ALPHABET[b[i] % ALPHABET.length];
  return `U360-${s}`;
}

export const signBody = (secret: string, raw: string) => createHmac("sha256", secret).update(raw).digest("hex");

/** Webhook imzosi: HMAC-SHA256(maxfiy kalit, xom matn), vaqt bo'yicha farqlanmaydigan taqqoslash. */
export function verifySignature(secret: string, raw: string, signature: string | null | undefined): boolean {
  if (!secret || !signature) return false;
  const a = Buffer.from(signBody(secret, raw), "hex");
  let b: Buffer;
  try { b = Buffer.from(signature.trim().toLowerCase().replace(/^sha256=/, ""), "hex"); } catch { return false; }
  return a.length === b.length && timingSafeEqual(a, b);
}

export const webhookEventSchema = z.object({
  eventId: z.string().min(1).max(100),
  reference: z.string().min(3).max(40),
  amount: z.number().int().min(0),
  status: z.enum(["paid", "failed"]),
  providerRef: z.string().min(1).max(100).optional(),
});
export type WebhookEventInput = z.infer<typeof webhookEventSchema>;

/**
 * PENDING: kutilmoqda | REVIEW: qo'shimcha tekshiruvda (noaniq yoki kech kelgan to'lov: kirish OCHILMAYDI, admin pulni tekshiradi)
 * PAID: tasdiqlandi | FAILED: provayder rad etdi | CANCELED: bekor qilindi | EXPIRED: muddati tugadi | REFUNDED: qaytarildi
 */
export const PAYMENT_STATUSES = ["PENDING", "REVIEW", "PAID", "FAILED", "CANCELED", "EXPIRED", "REFUNDED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * Holat o'tishlari. To'langan to'lov faqat qaytarilishi (REFUNDED) mumkin. FAILED/CANCELED/EXPIRED dan to'g'ridan-to'g'ri
 * PAID ga o'tib bo'lmaydi: yopilgan buyurtmaga pul kelsa, u avval REVIEW ga tushadi va kirishni admin pulni tekshirib ochadi.
 */
const NEXT: Record<PaymentStatus, PaymentStatus[]> = {
  PENDING: ["PAID", "FAILED", "CANCELED", "EXPIRED", "REVIEW"],
  REVIEW: ["PAID", "FAILED", "CANCELED"],
  PAID: ["REFUNDED"],
  FAILED: ["REVIEW"], CANCELED: ["REVIEW"], EXPIRED: ["REVIEW"],
  REFUNDED: [],
};
export const canTransition = (from: string, to: string) => (NEXT[from as PaymentStatus] ?? []).includes(to as PaymentStatus);

export type WebhookDecision = { action: "confirm" | "fail" | "review" | "ignore"; reason?: "amount_mismatch" | "late_payment" | "late_payment_amount_mismatch" };

/**
 * Provayder xabariga nima qilish kerakligi (toza qaror, bazaga tegmaydi).
 * Qoida: "to'landi" deyilsa-yu, buyurtma kutilayotgan (PENDING) va summa to'liq mos bo'lmasa yoki buyurtma allaqachon yopilgan bo'lsa,
 * kirish avtomatik OCHILMAYDI: to'lov REVIEW ga tushadi va admin haqiqiy tushumni tekshiradi. Noma'lum holatda ham kirish ochilmaydi.
 */
export function decideWebhook(current: string, event: "paid" | "failed", amountMatches: boolean): WebhookDecision {
  if (event === "failed") return current === "PENDING" ? { action: "fail" } : { action: "ignore" };
  switch (current) {
    case "PENDING": return amountMatches ? { action: "confirm" } : { action: "review", reason: "amount_mismatch" };
    case "FAILED": case "CANCELED": case "EXPIRED": return { action: "review", reason: amountMatches ? "late_payment" : "late_payment_amount_mismatch" };
    default: return { action: "ignore" }; // PAID (takror), REVIEW (admin hal qiladi), REFUNDED, noma'lum
  }
}

export const checkoutUrl = (template: string, p: { reference: string; amount: number }) =>
  template.replace(/\{reference\}/g, encodeURIComponent(p.reference)).replace(/\{amount\}/g, String(p.amount));

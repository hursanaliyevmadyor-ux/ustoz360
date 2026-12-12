import { z } from "zod";

/**
 * USTOZ HAMYON: UstCoin (UC) toza mantiq (bazaga tegmaydi, testlanadi). 1 UC = 100 so'm; UC market xaridiga ishlatilmaydi va o'tkazilmaydi.
 * Daftar turlari: GRANT (+), HOLD (-), RELEASE (+), COMMIT (0). Balans = delta yig'indisi (band qilingan UC allaqachon ayirilgan).
 */
export const SERVICES = [
  { key: "ai_lesson", label: "AI dars ishlanmasi" },
  { key: "exam_sim", label: "Imtihon simulyatori" },
  { key: "diagnostics", label: "Diagnostika" },
  { key: "darsyor", label: "DARSYOR" },
] as const;
export type ServiceKey = (typeof SERVICES)[number]["key"];
export const SERVICE_KEYS = SERVICES.map((s) => s.key) as ServiceKey[];
export const serviceLabel = (k: string | null) => SERVICES.find((s) => s.key === k)?.label ?? k ?? "";
export const isService = (k: unknown): k is ServiceKey => typeof k === "string" && (SERVICE_KEYS as string[]).includes(k);

/** Xizmat pullimi? Hamyon yopiq yoki narx qo'yilmagan bo'lsa xizmat avvalgidek BEPUL (UC olinmaydi): hamyonni yoqish mavjud xizmatlarni buzmasin. */
export const priceToCharge = (enabled: boolean, price: number | null | undefined): number | null => (enabled && price != null ? price : null);

export const grantSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email noto'g'ri."),
  amountUc: z.number().int("UC butun son bo'lishi kerak.").min(1, "Kamida 1 UC.").max(1_000_000, "Ko'pi bilan 1 000 000 UC."),
  note: z.string().trim().min(3, "Izoh kamida 3 belgi.").max(200),
});

export type HoldCheck = { ok: true; price: number } | { ok: false; status: number; code: "closed" | "no_price" | "insufficient"; message: string };
/** Xizmat uchun UC band qilishdan oldingi tekshiruv. Narx admin belgilagan bo'lishi shart (null = yopiq). */
export function checkHold(o: { enabled: boolean; price: number | null | undefined; balance: number }): HoldCheck {
  if (!o.enabled) return { ok: false, status: 503, code: "closed", message: "UstCoin hamyoni hozircha yopiq." };
  if (o.price == null) return { ok: false, status: 503, code: "no_price", message: "Bu xizmat uchun UC narxi belgilanmagan." };
  if (o.balance < o.price) return { ok: false, status: 402, code: "insufficient", message: `UC yetarli emas: kerak ${o.price}, sizda ${o.balance}.` };
  return { ok: true, price: o.price };
}
import { z } from "zod";
import { CART_MAX } from "../lib/market-cart"; // nisbiy yo'l: vitest'da "@/" taxallusi sozlanmagan

/**
 * USTOZ MARKET, Materiallar: mahsulot sahifasi va savatcha qoidalari. Toza mantiq: bazaga va omborga tegmaydi, testlanadi.
 *
 * Material "ommaga ochiq" bo'lishi uchun uchta shart birga: bo'lim yoqilgan (materials.enabled), holat ON_SALE va sotuvchi huquqi
 * tasdiqlangan (APPROVED). Ochiq bo'lmasa sahifani faqat egasi va (qoralamadan tashqari) admin ko'radi; boshqalarga u mavjud emasdek (404).
 */
export { CART_MAX };

export type Viewer = { id: string | null; isAdmin: boolean };
export type SaleFacts = { status: string; sellerId: string; sellerApproved: boolean; sectionEnabled: boolean };

export const isOpenForSale = (p: SaleFacts) => p.sectionEnabled && p.status === "ON_SALE" && p.sellerApproved;

export type PageAccess = "public" | "owner" | "admin";

/** Sahifani kim ko'ra oladi: ochiq material hammaga; ochiq bo'lmasa egasi va admin (admin qoralamani ko'rmaydi); qolganlarga null (404). */
export function pageAccess(p: SaleFacts, v: Viewer): PageAccess | null {
  if (isOpenForSale(p)) return "public";
  if (v.id && p.sellerId === v.id) return "owner";
  if (v.isAdmin && p.status !== "DRAFT") return "admin";
  return null;
}

/**
 * Savatchadagi qator: sotib olish mumkin (ok), o'z materiali (own), allaqachon sotib olingan (owned) yoki sotuvda emas / yo'q (unavailable).
 * Sotib olingan material hozir sotuvdan olingan bo'lsa ham "owned" bo'lib qoladi (xaridor uni buyurtmalaridan yuklab oladi).
 */
export type LineState = "ok" | "own" | "owned" | "unavailable";

export function lineState(p: SaleFacts | null, viewerId: string, owned = false): LineState {
  if (!p) return "unavailable";
  if (owned) return "owned";
  if (!isOpenForSale(p)) return "unavailable";
  return p.sellerId === viewerId ? "own" : "ok";
}

/** Savatcha so'rovi: faqat id'lar (narx va nomga ishonilmaydi). Takrorlar `uniqueIds` bilan olib tashlanadi. */
export const cartInput = z.object({
  ids: z.array(z.string().trim().min(8, "Material noto'g'ri").max(40, "Material noto'g'ri")).max(CART_MAX, `Savatchada ko'pi bilan ${CART_MAX} ta material bo'lishi mumkin`),
});
export const uniqueIds = (ids: string[]) => [...new Set(ids)];

/** Jami to'lanadigan summa: faqat sotib olish mumkin (ok) qatorlar; narx serverdan. */
export const sumPayable = (lines: { state: LineState; priceUzs?: number }[]) => lines.reduce((s, l) => s + (l.state === "ok" ? (l.priceUzs ?? 0) : 0), 0);

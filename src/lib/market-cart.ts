/**
 * USTOZ MARKET, Materiallar: savatcha. Ro'yxat foydalanuvchining brauzerida saqlanadi (faqat material id va nomi), shuning uchun
 * bazaga yozuv ketmaydi. Narx, mavjudlik va jami summa HAR DOIM serverda tekshiriladi: bu yerdagi ma'lumotga ishonilmaydi.
 * Toza mantiq: brauzer va serverga bog'liq emas, testlanadi (nisbiy importlar: vitest'da "@/" taxallusi sozlanmagan).
 */

/** Savatchadagi materiallarning eng ko'pi. Har material bir marta qo'shiladi (elektron fayl, miqdor tushunchasi yo'q). */
export const CART_MAX = 30;

export type CartEntry = { id: string; title: string };

/** Material id'si (cuid) va shunga o'xshash qisqa belgilar; boshqa narsa savatchaga tushmaydi. */
const ID = /^[A-Za-z0-9_-]{8,40}$/;
const TITLE_MAX = 120;

/** Har foydalanuvchining savatchasi alohida: bir brauzerda ikki akkaunt almashsa, ro'yxatlar aralashmaydi. */
export const cartKey = (userId: string) => `u360-market-cart:${userId}`;

function clean(v: unknown): CartEntry | null {
  if (!v || typeof v !== "object") return null;
  const { id, title } = v as { id?: unknown; title?: unknown };
  if (typeof id !== "string" || !ID.test(id)) return null;
  return { id, title: typeof title === "string" ? title.trim().slice(0, TITLE_MAX) : "" };
}

/** Saqlangan matndan ro'yxat: buzilgan yozuv, noto'g'ri id va takrorlar tashlanadi, hajm CART_MAX bilan cheklanadi. */
export function parseCart(raw: string | null | undefined): CartEntry[] {
  if (!raw) return [];
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: CartEntry[] = [];
  for (const v of data) {
    const e = clean(v);
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id); out.push(e);
    if (out.length >= CART_MAX) break;
  }
  return out;
}

export const serializeCart = (items: CartEntry[]) => JSON.stringify(items.map(({ id, title }) => ({ id, title })));

export type AddResult = "added" | "exists" | "full" | "invalid";

/** Qo'shish: ro'yxatni o'zgartirmaydi, yangisini va natijani qaytaradi. */
export function addToCart(items: CartEntry[], entry: CartEntry): { items: CartEntry[]; result: AddResult } {
  const e = clean(entry);
  if (!e) return { items, result: "invalid" };
  if (items.some((i) => i.id === e.id)) return { items, result: "exists" };
  if (items.length >= CART_MAX) return { items, result: "full" };
  return { items: [...items, e], result: "added" };
}

export const removeFromCart = (items: CartEntry[], id: string) => items.filter((i) => i.id !== id);

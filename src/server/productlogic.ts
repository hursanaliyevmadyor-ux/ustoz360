import { z } from "zod";
import { normalizeSearch } from "./materiallogic";

/**
 * USTOZ MARKET, Materiallar: mahsulot (material) holatlari va qoidalari. Toza mantiq: bazaga va omborga tegmaydi, testlanadi.
 *
 * Holatlar: DRAFT (qoralama) → REVIEW (tekshiruvda) → APPROVED (admin narxni tasdiqladi) → ON_SALE (sotuvda).
 * Admin REVIEW dan CHANGES (o'zgartirish so'raladi; sotuvchi tuzatib qayta yuboradi) yoki REJECTED (rad, yakuniy) ga o'tkazishi mumkin.
 * APPROVED va ON_SALE ni admin SUSPENDED (to'xtatilgan) qila oladi; tiklansa APPROVED bo'ladi (sotuvga sotuvchi o'zi qayta chiqaradi).
 * Tasdiqlangan mazmun qulflanadi: o'zgartirish uchun sotuvchi "reopen" (APPROVED → DRAFT) qiladi va qayta tekshiruvdan o'tadi.
 */
export const PRODUCT_STATUSES = ["DRAFT", "REVIEW", "CHANGES", "APPROVED", "ON_SALE", "REJECTED", "SUSPENDED"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export type ProductAction = "submit" | "withdraw" | "publish" | "unpublish" | "reopen" | "approve" | "changes" | "reject" | "suspend" | "restore";
export const SELLER_ACTIONS = ["submit", "withdraw", "publish", "unpublish", "reopen"] as const;

/** Har amal qaysi holatlardan qaysi holatga o'tkazadi va uni kim bajaradi. Yagona manba: holat o'tishlari shundan chiqadi. */
export const PRODUCT_ACTIONS: Record<ProductAction, { from: readonly ProductStatus[]; to: ProductStatus; by: "seller" | "admin" }> = {
  submit: { from: ["DRAFT", "CHANGES"], to: "REVIEW", by: "seller" },
  withdraw: { from: ["REVIEW"], to: "DRAFT", by: "seller" },
  publish: { from: ["APPROVED"], to: "ON_SALE", by: "seller" },
  unpublish: { from: ["ON_SALE"], to: "APPROVED", by: "seller" },
  reopen: { from: ["APPROVED"], to: "DRAFT", by: "seller" },
  approve: { from: ["REVIEW"], to: "APPROVED", by: "admin" },
  changes: { from: ["REVIEW"], to: "CHANGES", by: "admin" },
  reject: { from: ["REVIEW"], to: "REJECTED", by: "admin" },
  suspend: { from: ["APPROVED", "ON_SALE"], to: "SUSPENDED", by: "admin" },
  restore: { from: ["SUSPENDED"], to: "APPROVED", by: "admin" },
};

export const canProductTransition = (from: string, to: string) => Object.values(PRODUCT_ACTIONS).some((a) => a.to === to && (a.from as readonly string[]).includes(from));

/** Sotuvchi mazmunini va fayllarini faqat shu holatlarda o'zgartiradi. */
export const EDITABLE: readonly ProductStatus[] = ["DRAFT", "CHANGES"];
/** O'chirish faqat sotuv bo'lmagan va ommaga chiqmagan holatlarda (hozircha buyurtmalar yo'q; keyin xaridi bor mahsulot o'chirilmaydi). */
export const DELETABLE: readonly ProductStatus[] = ["DRAFT", "CHANGES", "REJECTED"];
/** Admin ro'yxatida qoralamalar ko'rinmaydi: ular hali yuborilmagan. */
export const ADMIN_LIST_STATUSES: readonly ProductStatus[] = PRODUCT_STATUSES.filter((s) => s !== "DRAFT");

// ---------- chegaralar (texnik; biznes qarori emas, kerak bo'lsa o'zgartiriladi) ----------
/** Bitta materialning eng yuqori narxi: kiritish xatosi (qo'shimcha nol) va son to'lib ketishidan saqlaydi. */
export const MAX_PRICE_UZS = 10_000_000;
export const MAX_PRODUCTS_PER_SELLER = 100;
/** Bitta sotuvchining ombordagi fayllari umumiy hajmi (bepul ombor hajmini himoyalash uchun). */
export const MAX_SELLER_BYTES = 200 * 1024 * 1024;
export const MIN_DESCRIPTION_CHARS = 20;
export const MAX_TAGS = 8;

export const fmtUzs = (n: number) => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** Narx qoidasi: butun so'm, 0 = bepul; pullik bo'lsa eng kam narxdan past emas va yuqori chegaradan oshmaydi. Xato matni yoki null. */
export function validatePrice(price: number, minPriceUzs: number): string | null {
  if (!Number.isSafeInteger(price) || price < 0) return "Narx butun va manfiy bo'lmagan so'm bo'lsin.";
  if (price > MAX_PRICE_UZS) return `Narx ${fmtUzs(MAX_PRICE_UZS)} so'mdan oshmasin.`;
  if (price > 0 && price < minPriceUzs) return `Pullik material narxi kamida ${fmtUzs(minPriceUzs)} so'm bo'lsin (bepul uchun 0).`;
  return null;
}

// ---------- kiruvchi ma'lumot ----------
const optionalText = (max: number) => z.string().trim().max(max, `Ko'pi bilan ${max} belgi bo'lsin`).optional().transform((v) => (v ? v : null));

/** Teglar: bo'shlari tashlanadi, bir xil (katta-kichik harfsiz) teglar bittaga keltiriladi. */
export function dedupeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const v = t.trim().replace(/\s+/g, " ");
    const k = v.toLowerCase();
    if (!v || seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

export const productInput = z.object({
  title: z.string().trim().min(3, "Nom kamida 3 belgi bo'lsin").max(120, "Nom 120 belgidan oshmasin"),
  description: z.string().trim().max(2000, "Tavsif 2000 belgidan oshmasin").default(""),
  categoryId: z.string().trim().min(1, "Kategoriyani tanlang").max(60, "Kategoriya noto'g'ri"),
  subject: optionalText(60),
  grade: optionalText(30),
  topic: optionalText(120),
  tags: z.array(z.string().trim().max(30, "Teg 30 belgidan oshmasin")).max(MAX_TAGS, `Teglar ${MAX_TAGS} tadan oshmasin`).default([]).transform(dedupeTags),
  proposedPriceUzs: z.number().int("Narx butun son bo'lsin").min(0, "Narx manfiy bo'lmasin").max(MAX_PRICE_UZS, `Narx ${fmtUzs(MAX_PRICE_UZS)} so'mdan oshmasin`),
});
export type ProductInput = z.infer<typeof productInput>;

export const productActionInput = z.object({ action: z.enum(SELLER_ACTIONS) });

const reason = z.string().trim().min(3, "Sababni yozing (kamida 3 belgi)").max(300, "Sabab 300 belgidan oshmasin");
/** Admin qarori. `approve` da narx berilmasa sotuvchi taklif qilgan narx tasdiqlanadi. */
export const productReviewInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), priceUzs: z.number().int("Narx butun son bo'lsin").min(0, "Narx manfiy bo'lmasin").max(MAX_PRICE_UZS, `Narx ${fmtUzs(MAX_PRICE_UZS)} so'mdan oshmasin`).optional() }),
  z.object({ action: z.literal("changes"), reason }),
  z.object({ action: z.literal("reject"), reason }),
  z.object({ action: z.literal("suspend"), reason }),
  z.object({ action: z.literal("restore") }),
]);
export type ProductReview = z.infer<typeof productReviewInput>;

// ---------- slug va tekshiruv ----------
/** Sarlavhadan URL uchun nom: lotin harf va raqam, tire bilan, ko'pi bilan 8 so'z. */
export function slugify(title: string): string {
  const base = normalizeSearch(title).split(" ").filter(Boolean).slice(0, 8).join("-").slice(0, 60).replace(/-+$/, "");
  return base || "material";
}
/** Noyob slug: `suffix` ni chaqiruvchi beradi (tasodifiy qisqa belgilar), shuning uchun bu funksiya toza va testlanadi. */
export const makeSlug = (title: string, suffix: string) => `${slugify(title)}-${suffix}`;

/** Tekshiruvga yuborishdan oldin nima yetishmasligi (bo'sh ro'yxat = yuborsa bo'ladi). */
export function submitProblems(p: { title: string; description: string; proposedPriceUzs: number; hasMain: boolean }, minPriceUzs: number): string[] {
  const out: string[] = [];
  if (p.title.trim().length < 3) out.push("Nom kamida 3 belgi bo'lsin.");
  if (p.description.trim().length < MIN_DESCRIPTION_CHARS) out.push(`Tavsif kamida ${MIN_DESCRIPTION_CHARS} belgi bo'lsin.`);
  if (!p.hasMain) out.push("Asosiy faylni yuklang.");
  const price = validatePrice(p.proposedPriceUzs, minPriceUzs);
  if (price) out.push(price);
  return out;
}

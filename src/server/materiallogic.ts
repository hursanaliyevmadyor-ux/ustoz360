import { z } from "zod";

/**
 * USTOZ MARKET, Materiallar bo'limi: toza mantiq (bazaga tegmaydi, testlanadi).
 * Sotuvchi arizasi: DRAFT (qoralama) → SUBMITTED (yuborilgan) → REVIEW (tekshiruvda) → APPROVED (tasdiqlangan) yoki REJECTED (rad etilgan).
 * Tasdiqlangan sotuvchi SUSPENDED (to'xtatilgan) bo'lishi va qayta tiklanishi mumkin. Sotish huquqi FAQAT APPROVED holatdan keladi (rolga bog'liq emas).
 */
export const SELLER_STATUSES = ["DRAFT", "SUBMITTED", "REVIEW", "APPROVED", "REJECTED", "SUSPENDED"] as const;
export type SellerStatus = (typeof SELLER_STATUSES)[number];

const NEXT: Record<SellerStatus, SellerStatus[]> = {
  DRAFT: ["SUBMITTED"],
  SUBMITTED: ["REVIEW", "APPROVED", "REJECTED"],
  REVIEW: ["APPROVED", "REJECTED"],
  APPROVED: ["SUSPENDED"],
  REJECTED: ["SUBMITTED"],
  SUSPENDED: ["APPROVED"],
};
export const canSellerTransition = (from: string, to: string) => (NEXT[from as SellerStatus] ?? []).includes(to as SellerStatus);

/** Admin amali va u olib boradigan holat. */
export const REVIEW_TARGET = { start: "REVIEW", approve: "APPROVED", reject: "REJECTED", suspend: "SUSPENDED", restore: "APPROVED" } as const;

/** Sotuvchi qoidalari matni o'zgarsa yangilanadi: rozilik qaysi versiyaga berilgani saqlanadi. */
export const CONSENT_VERSION = "2026-12-03";

export const sellerApplicationInput = z.object({
  shopName: z.string().trim().min(3, "Do'kon nomi kamida 3 belgi bo'lsin").max(60, "Do'kon nomi 60 belgidan oshmasin"),
  about: z.string().trim().max(500, "Tavsif 500 belgidan oshmasin").default(""),
  consent: z.boolean().default(false),
});
export type SellerApplicationInput = z.infer<typeof sellerApplicationInput>;

const reason = z.string().trim().min(3, "Sababni yozing (kamida 3 belgi)").max(300, "Sabab 300 belgidan oshmasin");
export const applicationReviewInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("restore") }),
  z.object({ action: z.literal("reject"), reason }),
  z.object({ action: z.literal("suspend"), reason }),
]);
export type ApplicationReview = z.infer<typeof applicationReviewInput>;

/** Katalog so'rovi (hammasi ixtiyoriy). */
export const catalogQueryInput = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(120).optional(),
  sub: z.string().trim().max(160).optional(),
  subject: z.string().trim().max(60).optional(),
  grade: z.string().trim().max(30).optional(),
  format: z.string().trim().max(10).optional(),
  price: z.enum(["free", "paid"]).optional(),
  sort: z.enum(["new", "asc", "desc"]).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export type CatalogQuery = z.infer<typeof catalogQueryInput>;

// ---------- qidiruv: apostrof, lotin va kirill farqlari ----------

const CYR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o", қ: "q", ғ: "g", ҳ: "h",
};

/**
 * Qidiruv uchun matnni bir xil ko'rinishga keltiradi: kichik harf, apostrof variantlari (' ‘ ’ ʻ ʼ ` ´) olib tashlanadi
 * (o'qish = o‘qish = oqish), kirill lotinga o'giriladi, belgilar bo'shliqqa almashtiriladi. Saqlashda ham, qidirishda ham shu funksiya ishlatiladi.
 */
export function normalizeSearch(text: string): string {
  const lower = text.toLowerCase().replace(/[ʻʼ‘’`´']/g, "");
  const latin = Array.from(lower, (ch) => CYR[ch] ?? ch).join("");
  return latin.replace(/[^a-z0-9\s]+/g, " ").replace(/\s+/g, " ").trim();
}

/** So'rovdagi so'zlar (takrorsiz, ko'pi bilan `max` ta). */
export const searchTokens = (q: string, max = 6) => Array.from(new Set(normalizeSearch(q).split(" ").filter(Boolean))).slice(0, max);

/** Mahsulotning qidiruv matni: boshida bo'shliq bor, shunda so'z boshi bo'yicha (prefiks) moslashtiriladi. */
export function searchDocument(p: { title: string; description?: string; subject?: string | null; grade?: string | null; topic?: string | null; tags?: string[]; category?: string; subcategory?: string }) {
  const parts = [p.title, p.subject, p.grade, p.topic, ...(p.tags ?? []), p.category, p.subcategory, (p.description ?? "").slice(0, 1000)].filter((x): x is string => !!x);
  return " " + normalizeSearch(parts.join(" "));
}

/** Har bir so'z qidiruv matnida so'z boshida bo'lishi shart (hammasi birga: AND). */
export const searchWhere = (tokens: string[]) => tokens.map((t) => ({ searchText: { contains: " " + t } }));

import { splitSale } from "../server/marketmoney"; // nisbiy yo'l: vitest'da "@/" taxallusi sozlanmagan
import { fmtUzs } from "./plans";

/** USTOZ MARKET, Materiallar: sotuvchi va admin sahifalari uchun umumiy turlar va yordamchilar (toza mantiq, testlanadi). */
export type Tone = "neutral" | "blue" | "amber" | "success" | "danger";

/** Material holatlari: yorliq va rang. Holatlar ro'yxati server tomonida (productlogic.ts), mosligi testda tekshiriladi. */
export const PRODUCT_STATUS: Record<string, { t: string; v: Tone }> = {
  DRAFT: { t: "Qoralama", v: "neutral" },
  REVIEW: { t: "Tekshiruvda", v: "amber" },
  CHANGES: { t: "O'zgartirish so'ralgan", v: "amber" },
  APPROVED: { t: "Tasdiqlangan", v: "blue" },
  ON_SALE: { t: "Sotuvda", v: "success" },
  REJECTED: { t: "Rad etilgan", v: "danger" },
  SUSPENDED: { t: "To'xtatilgan", v: "danger" },
};
export const statusLabel = (s: string) => PRODUCT_STATUS[s]?.t ?? s;

/** Admin narxni tasdiqlagandan keyingi holatlar: ularda `priceUzs` haqiqiy sotuv narxi; qolganlarida (qoralama, tekshiruvda, o'zgartirish so'ralgan, rad) faqat sotuvchi taklifi (`proposedPriceUzs`) bor. */
const PRICE_APPROVED: readonly string[] = ["APPROVED", "ON_SALE", "SUSPENDED"];
export const isPriceApproved = (status: string) => PRICE_APPROVED.includes(status);
/** Material narxi ko'rinishda: tasdiqlangan bo'lsa sotuv narxi, aks holda sotuvchi taklifi. */
export const shownPrice = (p: { status: string; priceUzs: number; proposedPriceUzs: number }) => (isPriceApproved(p.status) ? p.priceUzs : p.proposedPriceUzs);

export const FILE_ROLE_LABEL = { MAIN: "Asosiy fayl", PREVIEW: "Ochiq namuna", COVER: "Muqova rasmi" } as const;

export type ProductFileView = { id: string; role: "MAIN" | "PREVIEW" | "COVER"; version: number; name: string; mime: string; sizeBytes: number; pageCount: number | null };
export type SellerProduct = {
  id: string; slug: string; title: string; description: string; categoryId: string; category: string;
  subject: string | null; grade: string | null; topic: string | null; tags: string[]; format: string; pageCount: number | null;
  proposedPriceUzs: number; priceUzs: number; status: string; rejectReason: string | null;
  publishedAt: string | null; createdAt: string; updatedAt: string; files: ProductFileView[];
};
export type Limits = { maxMb: number; commissionBps: number; minPriceUzs: number; maxPriceUzs: number; maxProducts: number; minDescription: number };

/** Fayl hajmi odam o'qiydigan ko'rinishda (locale'ga bog'liq emas: o'nli belgi doim vergul). */
export function fmtSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} bayt`;
  if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
  return `${String(Math.round(bytes / 104857.6) / 10).replace(".", ",")} MB`;
}

/** Vergul, nuqtali vergul yoki yangi qator bilan ajratilgan teglar. Takror va hajm qoidalarini server tekshiradi. */
export const parseTags = (text: string): string[] => text.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean);

/** Narxning platforma va sotuvchi ulushi (server bilan bir xil yaxlitlash). Narx butun va noldan katta bo'lmasa null (bepul: bo'lish yo'q). */
export function priceSplit(priceUzs: number, commissionBps: number) {
  if (!Number.isSafeInteger(priceUzs) || priceUzs <= 0) return null;
  return splitSale(priceUzs, commissionBps);
}

/** Narx qoidasi matni (sotuvchi va admin shakllarida): eng kam narx 0 bo'lsa uni tilga olmaydi. */
export const priceRule = (l: Pick<Limits, "minPriceUzs" | "maxPriceUzs">) =>
  `Bepul bo'lsa 0. ${l.minPriceUzs > 0 ? `Pullik bo'lsa kamida ${fmtUzs(l.minPriceUzs)}, ko'pi bilan ${fmtUzs(l.maxPriceUzs)}.` : `Ko'pi bilan ${fmtUzs(l.maxPriceUzs)}.`}`;

/** Admin ro'yxatidagi holat filtri: birinchisi — odatiy (tekshiruvni kutayotganlar). */
export const ADMIN_STATUS_FILTERS = ["REVIEW", "CHANGES", "APPROVED", "ON_SALE", "REJECTED", "SUSPENDED"] as const;

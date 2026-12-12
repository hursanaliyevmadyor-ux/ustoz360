import { z } from "zod";
import { CART_MAX } from "../lib/market-cart"; // nisbiy yo'llar: vitest'da "@/" taxallusi sozlanmagan
import { MAX_RECEIPTS_PER_ORDER, RECEIPT_MAX_BYTES, type OrderState, type PayMethod } from "../lib/market-orders";
import { splitSale } from "./marketmoney";
import { inspectProductFile } from "./productfile";

/**
 * USTOZ MARKET, Materiallar: buyurtma va to'lov qoidalari. Toza mantiq: bazaga va omborga tegmaydi, testlanadi.
 *
 * Asosiy qoidalar:
 *  - Narx, mavjudlik va jami summa HAR DOIM serverda bazadan olinadi; brauzer faqat id'lar va ko'rgan summasini (tekshirish uchun) yuboradi.
 *  - Sotuvchi ulushi va komissiya buyurtma qatoriga buyurtma paytida qotiriladi (keyin sozlama o'zgarsa, eski hisob o'zgarmaydi).
 *  - Buyurtma holati alohida saqlanmaydi: to'lov holati (Payment.status) va chek tekshiruvidan hosil qilinadi.
 *  - Soxta (mock) to'lov faqat ishlab chiqish va test muhitida bor; ishlab chiqarishda (production) hech qachon ishlamaydi.
 *  - To'lov rekvizitlari va qoidalarini admin yozadi: ular kodda o'ylab topilmaydi (ko'rsatma bo'sh bo'lsa, chek bilan to'lash yopiq).
 */

// ---------- chegaralar (texnik standartlar; biznes qarori emas, kerak bo'lsa o'zgartiriladi) ----------
/** To'lanmagan buyurtma shuncha soatdan keyin muddati tugagan hisoblanadi (chek yuborilgan bo'lsa tugamaydi: admin hal qiladi). */
export const ORDER_TTL_HOURS = 24;
export const orderExpiry = (now: Date) => new Date(now.getTime() + ORDER_TTL_HOURS * 3_600_000);
/** Payment.amount butun son (Int4) ustuni: undan oshmasin. */
export const MAX_ORDER_TOTAL_UZS = 2_000_000_000;

// ---------- to'lov usulini tanlash ----------
export type ProviderMode = "off" | "manual" | "provider";

/**
 * Soxta to'lov faqat "development" va "test" muhitida. Ishlab chiqarishda (production, Vercel'ning preview'lari ham) hech qachon.
 * Ruxsat ro'yxati: noma'lum yoki bo'sh NODE_ENV ham yopiq hisoblanadi.
 */
export const mockPaymentsAllowed = (nodeEnv: string | undefined) => nodeEnv === "development" || nodeEnv === "test";

export type ProviderChoice = { ok: true; provider: PayMethod } | { ok: false; status: number; code: string; message: string };

/**
 * Buyurtma qaysi usulda to'lanadi (muhit va admin sozlamasiga qarab bitta usul):
 * bepul → free | admin "manual" va ko'rsatma yozilgan → manual (chek) | admin "provider" va kalitlar ulangan → webhook |
 * boshqa hollarda ishlab chiqish muhitida → mock, ishlab chiqarishda → xato (to'lov tizimi ulanmagan).
 */
export function chooseProvider(i: { totalUzs: number; mode: ProviderMode; manualInstructions: string; webhookReady: boolean; nodeEnv: string | undefined }): ProviderChoice {
  if (i.totalUzs <= 0) return { ok: true, provider: "free" };
  if (i.mode === "manual") {
    if (!i.manualInstructions.trim()) return { ok: false, status: 503, code: "payments_no_instructions", message: "To'lov rekvizitlari hali kiritilmagan: administrator ularni sozlamalarda ko'rsatgach buyurtma berish mumkin bo'ladi." };
    return { ok: true, provider: "manual" };
  }
  if (i.mode === "provider" && i.webhookReady) return { ok: true, provider: "webhook" };
  if (mockPaymentsAllowed(i.nodeEnv)) return { ok: true, provider: "mock" };
  return { ok: false, status: 503, code: "payments_off", message: "To'lov tizimi hali ulanmagan." };
}

// ---------- buyurtma qatorlari ----------
export type OrderLine = { productId: string; sellerId: string; title: string; priceUzs: number };
export type OrderItemDraft = { productId: string; sellerId: string; title: string; unitPriceUzs: number; commissionBps: number; platformShareUzs: number; sellerShareUzs: number };

/** Savatchadagi sotib olinadigan qatorlardan buyurtma qatorlari: har birida komissiya va ulush qotiriladi (yig'indi doim narxga teng). */
export function buildOrderItems(lines: OrderLine[], commissionBps: number): { items: OrderItemDraft[]; totalUzs: number } {
  const items = lines.map((l) => {
    const s = splitSale(l.priceUzs, commissionBps);
    return { productId: l.productId, sellerId: l.sellerId, title: l.title, unitPriceUzs: s.amountUzs, commissionBps: s.commissionBps, platformShareUzs: s.platformUzs, sellerShareUzs: s.sellerUzs };
  });
  const totalUzs = items.reduce((n, i) => n + i.unitPriceUzs, 0);
  if (totalUzs > MAX_ORDER_TOTAL_UZS) throw new RangeError("Buyurtma summasi juda katta.");
  return { items, totalUzs };
}

/** To'lov yozuvidagi qisqa nom (to'lovlar ro'yxatida ko'rinadi). */
export function orderTitle(titles: string[]): string {
  const t = (titles[0] ?? "Material").trim().slice(0, 80);
  return titles.length <= 1 ? `«${t}»` : `«${t}» va yana ${titles.length - 1} ta`;
}

/** Kiruvchi so'rov: faqat id'lar va ko'rilgan summa (tekshirish uchun). `key`: bir xil so'rov qayta kelsa ikkinchi buyurtma yaratilmaydi. */
const PRODUCT_ID = z.string().trim().min(8, "Material noto'g'ri").max(40, "Material noto'g'ri");
export const orderKey = z.string().trim().regex(/^[A-Za-z0-9_-]{8,64}$/, "Buyurtma kaliti noto'g'ri");
export const createOrderInput = z.object({
  ids: z.array(PRODUCT_ID).min(1, "Savatcha bo'sh").max(CART_MAX, `Savatchada ko'pi bilan ${CART_MAX} ta material bo'lishi mumkin`),
  key: orderKey,
  expectedTotalUzs: z.number().int("Summa butun son bo'lsin").min(0, "Summa noto'g'ri").max(MAX_ORDER_TOTAL_UZS, "Summa noto'g'ri"),
});
export type CreateOrderInput = z.infer<typeof createOrderInput>;

// ---------- holat ----------
/**
 * Buyurtmaning foydalanuvchiga ko'rinadigan holati. Kutilayotgan (PENDING) to'lov: chek bor bo'lsa "checking", muddati o'tgan bo'lsa "expired",
 * aks holda "pay". Noma'lum to'lov holati "review" (to'lanmagan va to'langan deb ham hisoblanmaydi).
 */
export function orderState(i: { paymentStatus: string; expiresAt: Date; pendingReceipts: number }, now: Date): OrderState {
  switch (i.paymentStatus) {
    case "PAID": return "paid";
    case "REFUNDED": return "refunded";
    case "CANCELED": return "canceled";
    case "FAILED": return "failed";
    case "EXPIRED": return "expired";
    case "PENDING":
      if (i.pendingReceipts > 0) return "checking";
      return i.expiresAt.getTime() <= now.getTime() ? "expired" : "pay";
    default: return "review";
  }
}

/** Bazada ham EXPIRED qilinishi kerakmi: kutilayotgan, muddati o'tgan va tekshiruvda cheki yo'q. */
export const shouldExpire = (i: { paymentStatus: string; expiresAt: Date; pendingReceipts: number }, now: Date) =>
  i.paymentStatus === "PENDING" && i.pendingReceipts === 0 && i.expiresAt.getTime() <= now.getTime();

/** Yuklab olish: to'langan buyurtma va material tekshirilgan holatda (APPROVED, ON_SALE). Qoralama/tekshiruvdagi yoki to'xtatilgan fayl xaridorga berilmaydi. */
export const canBuyerDownload = (paymentStatus: string, productStatus: string) => paymentStatus === "PAID" && (productStatus === "APPROVED" || productStatus === "ON_SALE");

// ---------- chek ----------
export type ReceiptPlan = { allowed: true; moveToReview: boolean } | { allowed: false; message: string };

/**
 * Chek yuklash mumkinmi. Faqat chek bilan to'lanadigan buyurtma. Muddati tugagan (EXPIRED) buyurtmaga ham yuklanadi: pul o'tkazib bo'lgan
 * xaridor yo'qolmasin; bu holda to'lov "tekshiruvga" (REVIEW) o'tadi va admin pulni tekshirib hal qiladi.
 */
export function receiptUploadPlan(paymentStatus: string, method: PayMethod): ReceiptPlan {
  if (method !== "manual") return { allowed: false, message: "Bu buyurtmaga chek yuklanmaydi." };
  switch (paymentStatus) {
    case "PENDING": case "REVIEW": return { allowed: true, moveToReview: false };
    case "EXPIRED": return { allowed: true, moveToReview: true };
    case "PAID": case "REFUNDED": return { allowed: false, message: "Buyurtma allaqachon to'langan." };
    default: return { allowed: false, message: "Buyurtma yopilgan: yangisini yarating." };
  }
}

/** Foydalanuvchi va sahifa uchun: qaysi tugmalar ishlaydi (server shu qoidani qayta tekshiradi). */
export function orderActions(i: { state: OrderState; method: PayMethod; paymentStatus: string; receiptCount: number; nodeEnv: string | undefined }) {
  const plan = receiptUploadPlan(i.paymentStatus, i.method);
  return {
    canCancel: i.state === "pay",
    canUploadReceipt: plan.allowed && i.receiptCount < MAX_RECEIPTS_PER_ORDER,
    canMockPay: i.method === "mock" && i.state === "pay" && mockPaymentsAllowed(i.nodeEnv),
  };
}

export type ReceiptCheck = { ok: true; ext: "jpg" | "png" | "pdf"; mime: string } | { ok: false; error: string };
const MB = 1024 * 1024;
const MIN_IMAGE_BYTES = 100;
const MIME = { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" } as const;
const startsWith = (b: Uint8Array, sig: number[]) => b.length >= sig.length && sig.every((v, i) => b[i] === v);

/**
 * Chekni tekshiradi: JPG, PNG yoki PDF; kengaytma emas, fayl ichidagi belgi haqiqiy tur bilan mos kelishi shart. PDF uchun materiallardagi
 * tekshiruv ishlatiladi (skript va ilova bo'lsa rad etiladi). Tur (mime) har doim aniqlangan haqiqiy turdan olinadi, mijoz yuborganidan emas.
 */
export function inspectReceipt(name: string, bytes: Uint8Array, maxBytes: number = RECEIPT_MAX_BYTES): ReceiptCheck {
  const fail = (error: string): ReceiptCheck => ({ ok: false, error });
  const raw = /\.([A-Za-z0-9]+)$/.exec(name)?.[1].toLowerCase() ?? "";
  const ext = raw === "jpg" || raw === "jpeg" ? "jpg" : raw === "png" ? "png" : raw === "pdf" ? "pdf" : null;
  if (!ext) return fail("Chek faqat rasm (JPG, PNG) yoki PDF bo'lishi kerak.");
  if (bytes.length === 0) return fail("Fayl bo'sh.");
  if (bytes.length > maxBytes) return fail(`Fayl ${Math.floor(maxBytes / MB)} MB dan oshmasin.`);
  if (ext === "pdf") {
    const r = inspectProductFile("PREVIEW", name, bytes, maxBytes);
    return r.ok ? { ok: true, ext, mime: MIME.pdf } : fail(r.error);
  }
  if (bytes.length < MIN_IMAGE_BYTES) return fail("Fayl buzilgan yoki rasm emas.");
  const real = startsWith(bytes, [0xff, 0xd8, 0xff]) ? "jpg" : startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ? "png" : null;
  if (real !== ext) return fail("Fayl haqiqiy rasm emas yoki kengaytmasi mos emas.");
  return { ok: true, ext, mime: MIME[ext] };
}

/** Ombordagi yo'l serverda tuziladi (mijoz yuborgan nomga ishonilmaydi). */
export const receiptPath = (paymentId: string, sha256: string, ext: string) => `receipts/${paymentId}/${sha256.slice(0, 16)}.${ext}`;

// ---------- admin qarori ----------
export const receiptDecisionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("reject"), reason: z.string().trim().min(5, "Sababni yozing (kamida 5 belgi)").max(300, "Sabab 300 belgidan oshmasin") }),
]);
export type ReceiptDecision = z.infer<typeof receiptDecisionInput>;

export type ApprovePlan = { action: "confirm" | "review_then_confirm" | "already" } | { action: "refuse"; message: string };

/**
 * Admin chekni tasdiqlasa: kutilayotgan/tekshiruvdagi to'lov to'g'ridan-to'g'ri tasdiqlanadi; muddati tugagan to'lov avval tekshiruvga
 * (REVIEW), keyin tasdiqqa o'tadi (to'lov holatlar mashinasi shuni talab qiladi); to'langan bo'lsa takror amal hech narsa qilmaydi;
 * bekor qilingan, rad etilgan va qaytarilgan buyurtma tasdiqlanmaydi.
 */
export function approvePlan(paymentStatus: string): ApprovePlan {
  switch (paymentStatus) {
    case "PENDING": case "REVIEW": return { action: "confirm" };
    case "EXPIRED": return { action: "review_then_confirm" };
    case "PAID": return { action: "already" };
    default: return { action: "refuse", message: "Bu buyurtmani tasdiqlab bo'lmaydi (yopilgan yoki qaytarilgan)." };
  }
}

export type RejectPlan = { ok: true; paymentTo: "FAILED" | null } | { ok: false; message: string };

/**
 * Admin chekni rad etsa: kutilayotgan buyurtma kutilayotganicha qoladi (xaridor yangi chek yuklay oladi); tekshiruvdagi (kech kelgan)
 * to'lov rad etiladi (FAILED). To'langan yoki yopilgan buyurtmada rad etadigan chek yo'q.
 */
export function rejectPlan(paymentStatus: string): RejectPlan {
  switch (paymentStatus) {
    case "PENDING": case "EXPIRED": return { ok: true, paymentTo: null };
    case "REVIEW": return { ok: true, paymentTo: "FAILED" };
    default: return { ok: false, message: "Bu buyurtmada rad etiladigan chek yo'q." };
  }
}

/** Admin ro'yxati: "attention" = chek tekshirishni kutayotgan va noaniq to'lovlar; "paid" = to'langanlar; "all" = hammasi. */
export const ADMIN_ORDER_FILTERS = ["attention", "paid", "all"] as const;
export type AdminOrderFilter = (typeof ADMIN_ORDER_FILTERS)[number];
export const adminOrderFilter = (v: string | null | undefined): AdminOrderFilter => ((ADMIN_ORDER_FILTERS as readonly string[]).includes(v ?? "") ? (v as AdminOrderFilter) : "attention");

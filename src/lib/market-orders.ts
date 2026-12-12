/**
 * USTOZ MARKET, Materiallar: buyurtma ko'rinishi (brauzer va server uchun umumiy, toza). Server hech narsani import qilmaydigan fayl:
 * shuning uchun sahifalar ham, testlar ham undan bemalol foydalanadi (nisbiy importlar: vitest'da "@/" taxallusi sozlanmagan).
 *
 * Buyurtma holati alohida saqlanmaydi: u to'lov holatidan (Payment.status) va chek tekshiruvidan hosil qilinadi (bitta haqiqat manbai).
 */

/** pay: to'lov kutilmoqda | checking: chek yuborilgan, admin tekshiryapti | review: to'lov xabari noaniq, admin tekshiryapti | paid: to'langan */
export type OrderState = "pay" | "checking" | "review" | "paid" | "canceled" | "expired" | "failed" | "refunded";

/** free: bepul (to'lov kerak emas) | mock: soxta to'lov (faqat ishlab chiqish muhiti) | manual: chek yuklash | webhook: provayder havolasi */
export type PayMethod = "free" | "mock" | "manual" | "webhook";

export const ORDER_STATE_LABEL: Record<OrderState, string> = {
  pay: "To'lov kutilmoqda",
  checking: "Chek tekshirilmoqda",
  review: "To'lov tekshirilmoqda",
  paid: "To'langan",
  canceled: "Bekor qilingan",
  expired: "Muddati tugagan",
  failed: "To'lov rad etilgan",
  refunded: "Qaytarilgan",
};

/** Badge variantlari bilan bir xil nomlar. */
export type OrderTone = "neutral" | "blue" | "amber" | "success" | "danger";
export const ORDER_STATE_TONE: Record<OrderState, OrderTone> = {
  pay: "blue", checking: "amber", review: "amber", paid: "success", canceled: "neutral", expired: "neutral", failed: "danger", refunded: "neutral",
};

/**
 * Buyurtma kaliti (idempotentlik): bir xil so'rov qayta yuborilsa (tarmoq uzilishi, ikki marta bosish) ikkinchi buyurtma yaratilmaydi.
 * Server talabi: 8–64 belgi, faqat harf, raqam, "-" va "_".
 */
export function newOrderKey(): string {
  const c = typeof globalThis !== "undefined" ? (globalThis as { crypto?: { randomUUID?: () => string } }).crypto : undefined;
  return c?.randomUUID ? c.randomUUID() : `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export type ReceiptStatus = "PENDING" | "APPROVED" | "REJECTED";
export const RECEIPT_LABEL: Record<ReceiptStatus, string> = { PENDING: "Tekshiruvda", APPROVED: "Tasdiqlangan", REJECTED: "Rad etilgan" };

export const PAY_METHOD_LABEL: Record<PayMethod, string> = {
  free: "Bepul",
  mock: "Soxta to'lov (sinov)",
  manual: "Bank o'tkazmasi (chek bilan)",
  webhook: "Onlayn to'lov",
};

/** Chek (to'lov kvitansiyasi) yuklash chegaralari: server ham, forma ham shundan foydalanadi. */
export const RECEIPT_MAX_BYTES = 4 * 1024 * 1024;
export const MAX_RECEIPTS_PER_ORDER = 5;
/** Brauzerdagi fayl tanlagich uchun. Haqiqiy tekshiruv serverda (fayl ichidagi belgi bo'yicha). */
export const RECEIPT_ACCEPT = "image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf";

export type OrderItemView = {
  productId: string;
  /** Faqat material hozir sotuvda bo'lsa (sahifasi ochiq bo'lsa); aks holda null. */
  slug: string | null;
  title: string;
  priceUzs: number;
  format: string | null;
  sizeBytes: number | null;
  /** Yuklab olish: faqat to'langan buyurtmada va material tekshirilgan holatda; aks holda null. */
  fileId: string | null;
  fileName: string | null;
};

export type ReceiptView = { id: string; name: string; sizeBytes: number; status: ReceiptStatus; rejectReason: string | null; createdAt: string };

export type OrderView = {
  id: string;
  /** Foydalanuvchiga ko'rsatiladigan kod: bank izohiga yoziladi. */
  reference: string;
  state: OrderState;
  method: PayMethod;
  totalUzs: number;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  items: OrderItemView[];
  receipts: ReceiptView[];
  /** Admin yozgan to'lov ko'rsatmasi (rekvizitlar): faqat chek bilan to'lanadigan, to'lov kutilayotgan buyurtmada. */
  instructions: string | null;
  checkoutUrl: string | null;
  canCancel: boolean;
  canUploadReceipt: boolean;
  canMockPay: boolean;
};

/** Admin ko'rinishi: chek fayli turi va "shu fayl boshqa buyurtmalarda ham bor" soni (takror chek belgisi). */
export type AdminReceiptView = ReceiptView & { mime: string; elsewhere: number };
export type AdminOrderView = Omit<OrderView, "receipts"> & {
  receipts: AdminReceiptView[];
  buyer: string;
  /** Faqat chek bilan to'lanadigan buyurtmani shu sahifadan tasdiqlaydi/rad etadi. */
  canApprove: boolean;
  canReject: boolean;
};

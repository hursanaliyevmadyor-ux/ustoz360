/**
 * USTOZ MARKET va USTOZ HAMYON: pul hisobining toza qismi (bazaga tegmaydi, testlanadi).
 * Qoidalar: hamma summa BUTUN so'mda (UZS), kasr yo'q, floating point ishlatilmaydi.
 * 1 UC = 100 so'm. Komissiya bps da (1 bps = 0,01%): 15% = 1500.
 */
export const UC_UZS = 100;
export const DEFAULT_COMMISSION_BPS = 1500;
/** summa * bps xavfsiz butun son bo'lib qolishi uchun yuqori chegara (100 mlrd so'm). */
export const MAX_AMOUNT_UZS = 100_000_000_000;

const isMoney = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= MAX_AMOUNT_UZS;

export type Split = { amountUzs: number; commissionBps: number; platformUzs: number; sellerUzs: number };

/**
 * Savdo summasini platforma va sotuvchi ulushiga bo'ladi. Yig'indi doim summaga teng.
 * Yaxlitlash qoidasi (tasdiqlanishi kerak): platforma ulushi so'mgacha PASTGA yaxlitlanadi, qoldiq sotuvchiga qoladi.
 * Natija buyurtma satrida o'sha paytdagi komissiya bilan saqlanadi: keyin sozlama o'zgarsa, eski hisob o'zgarmaydi.
 */
export function splitSale(amountUzs: number, commissionBps: number = DEFAULT_COMMISSION_BPS): Split {
  if (!isMoney(amountUzs)) throw new RangeError("Summa butun va manfiy bo'lmagan so'm bo'lishi kerak.");
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 10_000) throw new RangeError("Komissiya 0 dan 10000 bps gacha butun son bo'lishi kerak.");
  const gross = amountUzs * commissionBps; // butun va xavfsiz (MAX_AMOUNT_UZS * 10_000 < 2^53)
  const platformUzs = (gross - (gross % 10_000)) / 10_000; // pastga yaxlitlash, float xatosiz
  return { amountUzs, commissionBps, platformUzs, sellerUzs: amountUzs - platformUzs };
}

/** Qaytarish: asl savdoning qarama-qarshi yozuvi (asl bilan yig'indisi nolga teng). Asl yozuv o'zgartirilmaydi. */
export const reverseSplit = (s: Split) => ({ platformUzs: 0 - s.platformUzs, sellerUzs: 0 - s.sellerUzs });

/** So'mni UC ga: faqat 100 so'mga bo'linadigan summa (qolgan hollarda xato: jimgina yaxlitlanmaydi). */
export function coinsForUzs(uzs: number): number {
  if (!isMoney(uzs)) throw new RangeError("Summa butun va manfiy bo'lmagan so'm bo'lishi kerak.");
  if (uzs % UC_UZS !== 0) throw new RangeError("UstCoin uchun summa 100 so'mga bo'linishi kerak.");
  return uzs / UC_UZS;
}

/** UC ni so'mga (ko'rsatish va hisob uchun). */
export function uzsForCoins(uc: number): number {
  if (!Number.isSafeInteger(uc) || uc < 0 || uc * UC_UZS > MAX_AMOUNT_UZS) throw new RangeError("UstCoin miqdori butun va manfiy bo'lmagan son bo'lishi kerak.");
  return uc * UC_UZS;
}

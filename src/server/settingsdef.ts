import { z } from "zod";

/**
 * Admin boshqaradigan sozlamalar. MAXFIY KALITLAR (API kalit, parol, webhook siri) bu yerda yo'q va bo'lmaydi:
 * ular faqat muhit o'zgaruvchilarida turadi, admin panel ularni faqat "ulangan / ulanmagan" holatida ko'rsatadi.
 */
const money = z.number().int().min(0).max(1_000_000_000);

export const settingSchemas = {
  general: z.object({
    siteName: z.string().trim().min(1).max(60),
    supportContact: z.string().trim().max(200),
  }),
  modules: z.object({
    ai: z.boolean(), darsyor: z.boolean(), toifa: z.boolean(), market: z.boolean(), sinf: z.boolean(), bilimxona: z.boolean(), bepul: z.boolean(),
  }),
  ai: z.object({
    enabled: z.boolean(),
    freeEnabled: z.boolean(),
    /** null: muhit o'zgaruvchisidagi (yoki standart) qiymat ishlatiladi. */
    dailyLimit: z.number().int().min(1).max(10_000).nullable(),
    freeDailyLimit: z.number().int().min(1).max(10_000).nullable(),
    /** Internetdan qidirib javob berish: har foydalanuvchiga kunlik limit (bepul qidiruv kvotalari tugab qolmasligi uchun). */
    webDailyLimit: z.number().int().min(1).max(200),
    /** Yangi/rasmiy ma'lumot yoki tayyor material so'ralganda AI o'zi internetdan qidiradi (aks holda faqat "Internetdan qidirish" tugmasi bilan). */
    webAuto: z.boolean(),
    perMinute: z.number().int().min(1).max(120),
    /** Narx (USD / 1 mln token), xarajatni taxmin qilish uchun. 0: hisoblanmaydi. */
    priceInPerMTok: z.number().min(0).max(1000),
    priceOutPerMTok: z.number().min(0).max(1000),
    /** AI Bilim markazi (docs/KNOWLEDGE-HUB.md): off: ishlatilmaydi | shadow: faqat o'lchanadi (topildi/topilmadi, ehtiyoj), javobga ta'sir yo'q | on: tasdiqlangan bilim javobga qo'llanadi. */
    hubMode: z.enum(["off", "shadow", "on"]),
    /** Bepul xizmatlar roli: kalit "free1".."free10" (FREE_LLM, FREE_LLM2_... slotlari). Bo'sh: hamma xizmat tabiiy tartibda. */
    providerRoles: z.record(z.string().regex(/^free([1-9]|10)$/), z.enum(["primary", "fallback", "verifier", "disabled"])),
  }),
  payments: z.object({
    /** off: to'lov yo'q | manual: bank o'tkazmasi, admin tasdiqlaydi | provider: Click/Payme (kalitlar ulangach) */
    mode: z.enum(["off", "manual", "provider"]),
    manualInstructions: z.string().trim().max(1000),
    minPriceUzs: money,
  }),
  /**
   * Materiallar bozori (docs/MARKET.md): sotuvchi arizasi va material katalogi. Standart: YOPIQ. Huquqiy qoidalar va to'lov tayyor bo'lgach admin yoqadi.
   * commissionBps: platforma ulushi (1500 = 15%); har buyurtma qatoriga alohida saqlanadi, shuning uchun keyin o'zgarsa eski buyurtmalar o'zgarmaydi.
   * maxFileMb: bitta fayl hajmi (Vercel serverga yuklash chegarasi ~4 MB; kattaroq fayl uchun to'g'ridan-to'g'ri saqlashga yuklash keyingi bosqichda).
   */
  materials: z.object({
    enabled: z.boolean(),
    commissionBps: z.number().int().min(0).max(5000),
    minPriceUzs: money,
    maxFileMb: z.number().int().min(1).max(50),
    /** Sotuvchiga pul chiqarish (qo'lda). Standart yopiq; eng kam summani admin belgilaydi (kodda tayyor qiymat yo'q). */
    payoutsEnabled: z.boolean(),
    minPayoutUzs: z.number().int().min(1).max(1_000_000_000),
  }),
  /** USTOZ HAMYON: UC xizmatlari. Narx null = xizmat bepul (UC olinmaydi). Standart: hamma null (kodda tayyor narx yo'q: narxni admin belgilaydi). */
  wallet: z.object({
    enabled: z.boolean(),
    prices: z.object({
      ai_lesson: z.number().int().min(1).max(100_000).nullable(), exam_sim: z.number().int().min(1).max(100_000).nullable(),
      diagnostics: z.number().int().min(1).max(100_000).nullable(), darsyor: z.number().int().min(1).max(100_000).nullable(),
    }),
  }),
  content: z.object({
    aiDisclaimer: z.string().trim().max(300),
    policy: z.string().trim().max(4000),
  }),
  notifications: z.object({
    enabled: z.boolean(),
    seminarAnnouncements: z.boolean(),
  }),
  /**
   * Ustozlar reytingi (docs/REYTING.md). Vaznlar mahsulot taklifi: ilmiy tasdiqlangan universal formula emas, admin o'zgartira oladi.
   * Reyting standartlashtirilgan ko'rsatkichga asoslanadi: imtihon kamida `minParticipants` ta ishtirokchi topshirgandan keyingina taqqoslanadi.
   */
  ranking: z.object({
    enabled: z.boolean(),
    /** Reyting yo'nalishlari: kalit Profile.targetExam va Exam.directionKey bilan mos. */
    directions: z.array(z.object({ key: z.string().regex(/^[A-Z][A-Z0-9_]{1,29}$/, "Kalit katta lotin harflari, raqam va _ dan iborat bo'lsin"), label: z.string().trim().min(2).max(40) })).min(1).max(12),
    examWeight: z.number().int().min(0).max(100),
    diagWeight: z.number().int().min(0).max(100),
    /** Bir imtihon uchun hisoblanadigan urinishlar soni (birinchi N ta urinishdan eng yaxshisi). */
    maxAttempts: z.number().int().min(1).max(10),
    /** Imtihon yoki diagnostika taqqoslanishi uchun kerakli ishtirokchilar soni (aks holda adolatsiz o'rin hisoblanmaydi). */
    minParticipants: z.number().int().min(2).max(500),
    /** Reytingga kirish uchun kerakli yakunlangan diagnostikalar soni (oxirgi 3 tasi o'rtacha olinadi). */
    minDiagnostics: z.number().int().min(0).max(10),
    /** Mavsum boshlanishi (YYYY-MM-DD) yoki bo'sh: shundan oldingi natijalar hisoblanmaydi. */
    seasonStart: z.string().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Sana noto'g'ri"),
  }),
  /** Bosh sahifadagi yangiliklar va e'lonlar (admin boshqaradi). Havola: sayt ichidagi yo'l yoki https. */
  announcements: z.object({
    items: z.array(z.object({
      id: z.string().trim().min(1).max(40),
      title: z.string().trim().min(1, "Sarlavha bo'sh bo'lmasin").max(120),
      text: z.string().trim().max(500),
      href: z.string().trim().max(300).refine((v) => !v || /^\/(?!\/)/.test(v) || /^https:\/\/\S+$/i.test(v), "Havola «/» (sayt ichida) yoki https:// bilan boshlansin"),
      active: z.boolean(),
      /** Tugash sanasi (YYYY-MM-DD) yoki bo'sh. */
      until: z.string().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Sana noto'g'ri"),
    })).max(10, "Ko'pi bilan 10 ta e'lon"),
  }),
} as const;

export type SettingKey = keyof typeof settingSchemas;
export type SettingsMap = { [K in SettingKey]: z.infer<(typeof settingSchemas)[K]> };
export const SETTING_KEYS = Object.keys(settingSchemas) as SettingKey[];

export const SETTING_DEFAULTS: SettingsMap = {
  general: { siteName: "USTOZ 360", supportContact: "" },
  modules: { ai: true, darsyor: true, toifa: true, market: true, sinf: true, bilimxona: true, bepul: true },
  ai: { enabled: true, freeEnabled: true, dailyLimit: null, freeDailyLimit: null, webDailyLimit: 5, webAuto: true, perMinute: 6, priceInPerMTok: 0, priceOutPerMTok: 0, hubMode: "off", providerRoles: {} },
  payments: { mode: "off", manualInstructions: "", minPriceUzs: 0 },
  materials: { enabled: false, commissionBps: 1500, minPriceUzs: 0, maxFileMb: 4, payoutsEnabled: false, minPayoutUzs: 1 },
  wallet: { enabled: false, prices: { ai_lesson: null, exam_sim: null, diagnostics: null, darsyor: null } },
  content: { aiDisclaimer: "AI matni noto'g'ri bo'lishi mumkin: ishlatishdan oldin tekshiring.", policy: "" },
  notifications: { enabled: true, seminarAnnouncements: true },
  announcements: { items: [] },
  ranking: {
    enabled: true,
    directions: [{ key: "ATTESTATSIYA", label: "Attestatsiya" }, { key: "MILLIY_SERTIFIKAT", label: "Milliy sertifikat" }],
    examWeight: 70, diagWeight: 30, maxAttempts: 3, minParticipants: 5, minDiagnostics: 1, seasonStart: "",
  },
};

export type Announcement = SettingsMap["announcements"]["items"][number];
/** Foydalanuvchiga ko'rinadigan e'lonlar: faol va muddati o'tmagan (sana "YYYY-MM-DD", O'zbekiston vaqti bilan). */
export const visibleAnnouncements = (items: Announcement[], today: string) => items.filter((a) => a.active && (!a.until || a.until >= today));

/** Saqlangan qiymatni standart bilan birlashtiradi: noto'g'ri yoki eskirgan qiymat standartga qaytadi (sahifa buzilmaydi). */
export function mergeSetting<K extends SettingKey>(key: K, stored: unknown): SettingsMap[K] {
  const base = SETTING_DEFAULTS[key];
  if (stored == null || typeof stored !== "object") return base;
  const parsed = settingSchemas[key].safeParse({ ...base, ...(stored as object) });
  return (parsed.success ? parsed.data : base) as SettingsMap[K];
}

import type { Prisma } from "@prisma/client";
import { ApiError } from "./auth";
import { audit } from "./audit";
import { db } from "./db";
import { CONSENT_VERSION, REVIEW_TARGET, SELLER_STATUSES, canSellerTransition, searchTokens, searchWhere, type ApplicationReview, type CatalogQuery, type SellerApplicationInput } from "./materiallogic";
import { notify } from "./notify";
import { getSetting, setSetting } from "./settings";

/**
 * USTOZ MARKET, Materiallar bo'limi (docs/MARKET.md): kategoriyalar, katalog, sotuvchi arizasi va admin qarori.
 * Mavjud kurs-Market (`market.ts`) bilan aralashmaydi. Bo'lim sozlamalarda yopiq (materials.enabled=false) bo'lib turadi.
 */
const PAGE_SIZE = 24;

/** Adminlar (bildirishnoma uchun). */
export async function adminIds() {
  const rows = await db.userRole.findMany({ where: { role: { in: ["ADMIN", "SUPERADMIN"] } }, select: { userId: true }, distinct: ["userId"] });
  return rows.map((r) => r.userId);
}

// ---------- kategoriyalar va katalog ----------

/** Ikki darajali daraxt. `all: true` admin uchun (yashirinlar ham). */
export async function categoryTree(opts: { all?: boolean } = {}) {
  const rows = await db.marketCategory.findMany({ where: opts.all ? {} : { active: true }, orderBy: [{ position: "asc" }, { name: "asc" }] });
  return rows.filter((c) => !c.parentId).map((t) => ({
    id: t.id, slug: t.slug, name: t.name, active: t.active,
    children: rows.filter((c) => c.parentId === t.id).map((c) => ({ id: c.id, slug: c.slug, name: c.name, active: c.active })),
  }));
}

export type CatalogCard = { id: string; slug: string; title: string; description: string; subject: string | null; grade: string | null; format: string; pageCount: number | null; priceUzs: number; category: string; seller: string; hasCover: boolean };

/** Katalog kartasi uchun kerakli maydonlar (katalog va "o'xshash materiallar" umumiy foydalanadi). */
export const cardInclude = { category: { select: { name: true } }, files: { where: { role: "COVER" }, select: { id: true } }, seller: { select: { sellerApplication: { select: { shopName: true } } } } } satisfies Prisma.MarketProductInclude;
export const cardOf = (p: Prisma.MarketProductGetPayload<{ include: typeof cardInclude }>): CatalogCard => ({
  id: p.id, slug: p.slug, title: p.title, description: p.description.slice(0, 200), subject: p.subject, grade: p.grade, format: p.format, pageCount: p.pageCount,
  // Sotuvchining shaxsiy ismi ko'rsatilmaydi: faqat u o'zi tanlagan do'kon nomi.
  priceUzs: p.priceUzs, category: p.category.name, seller: p.seller.sellerApplication?.shopName ?? "Sotuvchi",
  hasCover: p.files.length > 0,
});

/** Ochiq katalog: faqat sotuvdagi (ON_SALE) materiallar. Bo'lim yopiq bo'lsa kategoriyalar qaytadi, mahsulot yo'q. */
export async function catalog(q: CatalogQuery) {
  const [mat, categories] = await Promise.all([getSetting("materials"), categoryTree()]);
  const page = q.page ?? 1;
  if (!mat.enabled) return { enabled: false as const, categories, products: [] as CatalogCard[], total: 0, page: 1, pages: 1 };

  const and: Prisma.MarketProductWhereInput[] = searchWhere(searchTokens(q.q ?? ""));
  if (q.sub) and.push({ category: { slug: q.sub } });
  else if (q.category) and.push({ category: { OR: [{ slug: q.category }, { parent: { slug: q.category } }] } });
  if (q.subject) and.push({ subject: q.subject });
  if (q.grade) and.push({ grade: q.grade });
  if (q.format) and.push({ format: q.format });
  if (q.price === "free") and.push({ priceUzs: 0 });
  if (q.price === "paid") and.push({ priceUzs: { gt: 0 } });
  // Sotuvchi huquqi to'xtatilsa (yoki bekor bo'lsa), uning materiallari sotuvdan yashiriladi.
  const where: Prisma.MarketProductWhereInput = { status: "ON_SALE", seller: { sellerApplication: { is: { status: "APPROVED" } } }, AND: and };
  const orderBy: Prisma.MarketProductOrderByWithRelationInput[] = q.sort === "asc" ? [{ priceUzs: "asc" }, { publishedAt: "desc" }] : q.sort === "desc" ? [{ priceUzs: "desc" }, { publishedAt: "desc" }] : [{ publishedAt: "desc" }, { createdAt: "desc" }];

  const [total, rows] = await Promise.all([
    db.marketProduct.count({ where }),
    db.marketProduct.findMany({ where, orderBy, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include: cardInclude }),
  ]);
  const products = rows.map(cardOf);
  return { enabled: true as const, categories, products, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

// ---------- sotuvchi arizasi (foydalanuvchi) ----------

type AppRow = { id: string; shopName: string; about: string; status: string; rejectReason: string | null; consentAt: Date | null; reviewedAt: Date | null; createdAt: Date; updatedAt: Date };
const view = (a: AppRow) => ({
  id: a.id, shopName: a.shopName, about: a.about, status: a.status, rejectReason: a.rejectReason, consent: !!a.consentAt,
  reviewedAt: a.reviewedAt?.toISOString() ?? null, createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString(),
});

export async function myApplication(userId: string) {
  const [a, mat] = await Promise.all([db.sellerApplication.findUnique({ where: { userId } }), getSetting("materials")]);
  return { application: a ? view(a) : null, enabled: mat.enabled };
}

/** Qoralamani saqlaydi. Faqat qoralama (DRAFT) yoki rad etilgan (REJECTED) ariza o'zgartiriladi. */
export async function saveApplication(userId: string, input: SellerApplicationInput) {
  const cur = await db.sellerApplication.findUnique({ where: { userId } });
  if (cur && cur.status !== "DRAFT" && cur.status !== "REJECTED") throw new ApiError(409, "Ariza yuborilgan: uni o'zgartirib bo'lmaydi.");
  // Rozilik vaqti shu versiya uchun bir marta qo'yiladi; qoidalar matni (versiya) o'zgargan bo'lsa qayta rozilik so'raladi.
  const consent = input.consent
    ? { consentAt: cur?.consentAt && cur.consentVersion === CONSENT_VERSION ? cur.consentAt : new Date(), consentVersion: CONSENT_VERSION }
    : { consentAt: null, consentVersion: null };
  const data = { shopName: input.shopName, about: input.about, ...consent };
  const a = cur ? await db.sellerApplication.update({ where: { userId }, data }) : await db.sellerApplication.create({ data: { userId, ...data } });
  return { application: view(a) };
}

export async function submitApplication(userId: string) {
  const a = await db.sellerApplication.findUnique({ where: { userId } });
  if (!a) throw new ApiError(404, "Avval arizani to'ldirib saqlang.");
  if (!canSellerTransition(a.status, "SUBMITTED")) throw new ApiError(409, "Bu ariza allaqachon yuborilgan.");
  if (!a.consentAt) throw new ApiError(400, "Yuborishdan oldin qoidalarga va mualliflik huquqiga rozilik bering.", "consent_required");
  const r = await db.sellerApplication.updateMany({ where: { id: a.id, status: a.status }, data: { status: "SUBMITTED", rejectReason: null } });
  if (!r.count) throw new ApiError(409, "Ariza holati o'zgargan.");
  await audit(userId, "materials.seller_submit", { applicationId: a.id });
  await Promise.all((await adminIds()).map((id) => notify(id, { kind: "market", title: "Sotuvchi arizasi", text: `«${a.shopName}» sotuvchi bo'lishni so'rayapti.`, href: "/admin/sotuvchilar" })));
  return { application: view({ ...a, status: "SUBMITTED", rejectReason: null }) };
}

/** Material sotish huquqi: faqat tasdiqlangan (APPROVED) ariza. Rol yoki brauzerdagi qiymatga tayanilmaydi. */
export async function requireSeller(userId: string) {
  const a = await db.sellerApplication.findUnique({ where: { userId }, select: { status: true, shopName: true } });
  if (a?.status !== "APPROVED") throw new ApiError(403, "Material sotish uchun sotuvchi arizangiz tasdiqlangan bo'lishi kerak.", "not_seller");
  return a;
}

// ---------- admin ----------

export async function adminApplications(status?: string) {
  if (status && !(SELLER_STATUSES as readonly string[]).includes(status)) throw new ApiError(400, "Holat noto'g'ri.");
  const rows = await db.sellerApplication.findMany({ where: status ? { status } : {}, orderBy: { updatedAt: "desc" }, take: 200, include: { user: { select: { name: true, email: true } } } });
  return { applications: rows.map((a) => ({ ...view(a), applicant: a.user.name ?? a.user.email ?? "—", email: a.user.email ?? null })) };
}

const NOTICE: Partial<Record<ApplicationReview["action"], (a: { shopName: string }, reason?: string) => { title: string; text: string }>> = {
  approve: (a) => ({ title: "Sotuvchi arizangiz tasdiqlandi", text: `«${a.shopName}»: endi material yuklash mumkin.` }),
  reject: (a, reason) => ({ title: "Sotuvchi arizangiz rad etildi", text: `«${a.shopName}»: ${reason}` }),
  suspend: (a, reason) => ({ title: "Sotuvchi huquqingiz to'xtatildi", text: `«${a.shopName}»: ${reason}` }),
  restore: (a) => ({ title: "Sotuvchi huquqingiz tiklandi", text: `«${a.shopName}»: yana material yuklashingiz mumkin.` }),
};

export async function reviewApplication(adminId: string, id: string, r: ApplicationReview) {
  const a = await db.sellerApplication.findUnique({ where: { id } });
  if (!a) throw new ApiError(404, "Ariza topilmadi.");
  const to = REVIEW_TARGET[r.action];
  if (!canSellerTransition(a.status, to)) throw new ApiError(409, "Bu holatda bu amalni bajarib bo'lmaydi.");
  const reason = "reason" in r ? r.reason : undefined;
  const res = await db.sellerApplication.updateMany({ where: { id, status: a.status }, data: { status: to, rejectReason: reason ?? null, reviewedBy: adminId, reviewedAt: new Date() } });
  if (!res.count) throw new ApiError(409, "Ariza holati o'zgargan.");
  await audit(adminId, `materials.seller_${r.action}`, { applicationId: id, userId: a.userId, ...(reason && { reason }) });
  const n = NOTICE[r.action]?.(a, reason);
  if (n) await notify(a.userId, { kind: "market", title: n.title, text: n.text, href: "/market/sotuvchi" });
  return { ok: true as const, status: to };
}

/** Materiallar bo'limi sozlamalari (admin). Yoqish: huquqiy va to'lov tekshiruvidan keyin. */
export const materialsSettings = () => getSetting("materials");
export async function setMaterialsEnabled(adminId: string, enabled: boolean) {
  const cur = await getSetting("materials");
  return setSetting("materials", { ...cur, enabled }, adminId);
}

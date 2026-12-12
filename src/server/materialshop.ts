import type { Prisma } from "@prisma/client";
import { isPriceApproved, shownPrice } from "../lib/market-products";
import { ApiError, hasRole } from "./auth";
import { db } from "./db";
import { currentFiles } from "./materialproducts";
import { cardInclude, cardOf, type CatalogCard } from "./materials";
import { getSetting } from "./settings";
import { lineState, pageAccess, sumPayable, uniqueIds, type LineState, type SaleFacts, type Viewer } from "./shoplogic";
import { storage } from "./storage";

/**
 * USTOZ MARKET, Materiallar: xaridor tomoni: mahsulot sahifasi, ochiq namuna (PDF) va savatchani tekshirish (narx va mavjudlik serverdan).
 * Qoidalar (kim ko'radi, qaysi qator sotib olinadi): shoplogic.ts. Sotuvchining shaxsiy ma'lumoti chiqarilmaydi: faqat do'kon nomi.
 * Buyurtma va to'lov keyingi bosqichda: u ham `quoteCart` natijasidan foydalanadi, shuning uchun narx har safar bazadan olinadi.
 */
type Who = { id: string; roles: { role: string }[] } | null;
const viewerOf = (u: Who): Viewer => ({ id: u?.id ?? null, isAdmin: u ? hasRole(u, "ADMIN", "SUPERADMIN") : false });

const include = { category: { include: { parent: true } }, files: true, seller: { select: { sellerApplication: { select: { shopName: true, status: true } } } } } satisfies Prisma.MarketProductInclude;
type Row = Prisma.MarketProductGetPayload<{ include: typeof include }>;

const factsOf = (p: Pick<Row, "status" | "sellerId" | "seller">, sectionEnabled: boolean): SaleFacts => ({
  status: p.status, sellerId: p.sellerId, sellerApproved: p.seller.sellerApplication?.status === "APPROVED", sectionEnabled,
});
const shop = (p: Pick<Row, "seller">) => p.seller.sellerApplication?.shopName ?? "Sotuvchi";

export type ProductPage = Awaited<ReturnType<typeof productPage>>;

/** Foydalanuvchi shu materiallardan qaysilarini allaqachon sotib olgan (to'langan buyurtma). Kutilayotgan buyurtma hisobga olinmaydi. */
export async function ownedProductIds(userId: string, productIds: string[]): Promise<Set<string>> {
  if (!productIds.length) return new Set();
  const rows = await db.marketOrderItem.findMany({ where: { productId: { in: productIds }, order: { buyerId: userId, payment: { status: "PAID" } } }, select: { productId: true } });
  return new Set(rows.map((r) => r.productId));
}

/** Mahsulot sahifasi. Ochiq bo'lmagan materialni begona ko'rmaydi: "yo'q" va "ruxsat yo'q" bir xil javob (404). */
export async function productPage(slug: string, user: Who) {
  const [p, mat] = await Promise.all([db.marketProduct.findUnique({ where: { slug }, include }), getSetting("materials")]);
  const v = viewerOf(user);
  const access = p ? pageAccess(factsOf(p, mat.enabled), v) : null;
  if (!p || !access) throw new ApiError(404, "Material topilmadi.");

  const files = currentFiles(p.files);
  const main = files.find((f) => f.role === "MAIN");
  const preview = files.find((f) => f.role === "PREVIEW");
  const own = v.id === p.sellerId;
  const owned = user ? (await ownedProductIds(user.id, [p.id])).has(p.id) : false;
  const related = access === "public"
    ? (await db.marketProduct.findMany({
      where: { status: "ON_SALE", id: { not: p.id }, categoryId: p.categoryId, seller: { sellerApplication: { is: { status: "APPROVED" } } } },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }], take: 4, include: cardInclude,
    })).map(cardOf)
    : ([] as CatalogCard[]);

  return {
    access, own,
    /** Foydalanuvchi bu materialni allaqachon sotib olgan (to'langan buyurtma): savatga qo'shilmaydi, buyurtmalaridan yuklab oladi. */
    owned,
    /** Savatga qo'shish mumkinmi: ommaga ochiq, o'z materiali emas va hali sotib olinmagan. */
    purchasable: access === "public" && !own && !owned,
    /** Ochiq bo'lmagan ko'rinishda (faqat egasi va admin) holat; ommaga ochiq bo'lsa null. */
    status: access === "public" ? null : p.status,
    sectionEnabled: mat.enabled,
    product: {
      id: p.id, slug: p.slug, title: p.title, description: p.description, subject: p.subject, grade: p.grade, topic: p.topic, tags: p.tags,
      format: p.format, pageCount: p.pageCount, sizeBytes: main?.sizeBytes ?? null,
      // Tasdiqlangan holatlarda yakuniy narx; qolganda sotuvchi taklifi (uni faqat egasi va admin ko'radi).
      priceUzs: shownPrice(p), priceIsProposal: !isPriceApproved(p.status),
      publishedAt: p.publishedAt?.toISOString() ?? null,
      category: { name: p.category.name, slug: p.category.slug, parent: p.category.parent ? { name: p.category.parent.name, slug: p.category.parent.slug } : null },
      seller: shop(p),
      preview: preview ? { pageCount: preview.pageCount, sizeBytes: preview.sizeBytes } : null,
      hasCover: files.some((f) => f.role === "COVER"),
    },
    related,
  };
}

/** Ochiq namuna (PDF): sahifani ko'ra oladigan har kim (kirgan bo'lsa). Asosiy (pullik) fayl bu yo'l bilan hech qachon berilmaydi. */
export async function previewBytes(user: NonNullable<Who>, productId: string) {
  const [p, mat] = await Promise.all([db.marketProduct.findUnique({ where: { id: productId }, include }), getSetting("materials")]);
  const preview = p ? currentFiles(p.files).find((f) => f.role === "PREVIEW") : undefined;
  if (!p || !preview || !pageAccess(factsOf(p, mat.enabled), viewerOf(user))) throw new ApiError(404, "Namuna topilmadi.");
  const st = storage();
  if (!st.configured()) throw new ApiError(503, "Fayl saqlash xizmati ulanmagan.", "storage_unconfigured");
  return { bytes: await st.get(preview.storagePath), name: preview.originalName, mime: preview.mime };
}

/** Muqova rasmi (JPG/PNG): sahifani ko'ra oladigan har kim (kirgan bo'lsa). Qoida namuna bilan bir xil; asosiy fayl bu yo'l bilan berilmaydi. */
export async function coverBytes(user: NonNullable<Who>, productId: string) {
  const [p, mat] = await Promise.all([db.marketProduct.findUnique({ where: { id: productId }, include }), getSetting("materials")]);
  const cover = p ? currentFiles(p.files).find((f) => f.role === "COVER") : undefined;
  if (!p || !cover || !pageAccess(factsOf(p, mat.enabled), viewerOf(user))) throw new ApiError(404, "Rasm topilmadi.");
  const st = storage();
  if (!st.configured()) throw new ApiError(503, "Fayl saqlash xizmati ulanmagan.", "storage_unconfigured");
  return { bytes: await st.get(cover.storagePath), mime: cover.mime };
}

export type CartLine = { id: string; state: LineState; slug?: string; title?: string; seller?: string; category?: string; format?: string; pageCount?: number | null; priceUzs?: number };

/**
 * Savatcha qatorlarini bazadan o'qiydi va har biriga holat beradi. `quoteCart` (ko'rsatish) va buyurtma yaratish (materialorders.ts) shu yerdan
 * foydalanadi: shuning uchun "nima sotib olinadi" qoidasi ikki joyda ikki xil bo'lib qolmaydi.
 */
export async function loadCartRows(user: { id: string }, rawIds: string[]) {
  const ids = uniqueIds(rawIds);
  const [rows, mat, owned] = await Promise.all([
    ids.length ? db.marketProduct.findMany({ where: { id: { in: ids } }, include }) : Promise.resolve([] as Row[]),
    getSetting("materials"),
    ownedProductIds(user.id, ids),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const entries = ids.map((id) => {
    const p = byId.get(id) ?? null;
    return { id, p, state: lineState(p ? factsOf(p, mat.enabled) : null, user.id, owned.has(id)) };
  });
  return { enabled: mat.enabled, commissionBps: mat.commissionBps, entries };
}

/**
 * Savatchani tekshirish: har id bo'yicha holat va narx bazadan. Sotuvda bo'lmagan materialning tafsiloti qaytarilmaydi.
 * Jami faqat sotib olish mumkin qatorlardan. Brauzerdagi ro'yxatga (nom, narx) ishonilmaydi: faqat id'lar olinadi.
 */
export async function quoteCart(user: { id: string }, rawIds: string[]) {
  const { enabled, entries } = await loadCartRows(user, rawIds);
  const lines: CartLine[] = entries.map(({ id, p, state }) => {
    if (!p || state === "unavailable") return { id, state };
    return { id, state, slug: p.slug, title: p.title, seller: shop(p), category: p.category.name, format: p.format, pageCount: p.pageCount, priceUzs: p.priceUzs };
  });
  return { enabled, lines, payableCount: lines.filter((l) => l.state === "ok").length, totalUzs: sumPayable(lines) };
}

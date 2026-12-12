import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { ApiError, hasRole } from "./auth";
import { audit } from "./audit";
import { shownPrice } from "../lib/market-products";
import { db } from "./db";
import { safeFileName } from "./librarylogic";
import { splitSale } from "./marketmoney";
import { searchDocument } from "./materiallogic";
import { adminIds, requireSeller } from "./materials";
import { notify } from "./notify";
import { canBuyerDownload } from "./orderlogic";
import { COVER_MAX_BYTES, inspectCover } from "./coverimage";
import { effectiveMaxBytes, inspectProductFile, sha256Hex, type FileRole } from "./productfile";
import {
  ADMIN_LIST_STATUSES, DELETABLE, EDITABLE, MAX_PRICE_UZS, MAX_PRODUCTS_PER_SELLER, MAX_SELLER_BYTES, MIN_DESCRIPTION_CHARS, PRODUCT_ACTIONS,
  fmtUzs, makeSlug, submitProblems, validatePrice, type ProductAction, type ProductInput, type ProductReview,
} from "./productlogic";
import { getSetting } from "./settings";
import { storage } from "./storage";

/**
 * USTOZ MARKET, Materiallar: sotuvchi materiallari (yaratish, fayl yuklash, tekshiruvga yuborish, sotuvga chiqarish) va admin moderatsiyasi
 * (tasdiqlash + narx, o'zgartirish so'rash, rad etish, to'xtatish). Holatlar va qoidalar: productlogic.ts. Fayl tekshiruvi: productfile.ts.
 * Hamma holat o'zgarishi «compare-and-set» (updateMany + joriy holat sharti) bilan: bir vaqtdagi ikki amaldan faqat bittasi o'tadi.
 */
const ADMIN_PAGE = 30;
const include = { category: { include: { parent: true } }, files: true } satisfies Prisma.MarketProductInclude;
type Row = Prisma.MarketProductGetPayload<{ include: typeof include }>;
type FileRow = Row["files"][number];

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const editable = (s: string) => (EDITABLE as readonly string[]).includes(s);

/** Sotuvchi va admin sahifalariga beriladigan chegaralar va qoidalar. */
async function limits() {
  const m = await getSetting("materials");
  return { maxMb: Math.round(effectiveMaxBytes(m.maxFileMb) / 1048576), commissionBps: m.commissionBps, minPriceUzs: m.minPriceUzs, maxPriceUzs: MAX_PRICE_UZS, maxProducts: MAX_PRODUCTS_PER_SELLER, minDescription: MIN_DESCRIPTION_CHARS };
}

/** Har rol uchun eng yuqori versiya (eski versiyalar yuklashda o'chiriladi, lekin himoya sifatida tanlanadi). */
export function currentFiles(files: FileRow[]): FileRow[] {
  const best = new Map<string, FileRow>();
  for (const f of files) { const c = best.get(f.role); if (!c || f.version > c.version) best.set(f.role, f); }
  return ["MAIN", "PREVIEW", "COVER"].flatMap((r) => best.get(r) ?? []);
}
const fileView = (f: FileRow) => ({ id: f.id, role: f.role as FileRole, version: f.version, name: f.originalName, mime: f.mime, sizeBytes: f.sizeBytes, pageCount: f.pageCount });
export const categoryName = (p: Row) => (p.category.parent ? `${p.category.parent.name} › ${p.category.name}` : p.category.name);

function sellerView(p: Row) {
  return {
    id: p.id, slug: p.slug, title: p.title, description: p.description, categoryId: p.categoryId, category: categoryName(p),
    subject: p.subject, grade: p.grade, topic: p.topic, tags: p.tags, format: p.format, pageCount: p.pageCount,
    proposedPriceUzs: p.proposedPriceUzs, priceUzs: p.priceUzs, status: p.status, rejectReason: p.rejectReason,
    publishedAt: p.publishedAt?.toISOString() ?? null, createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(),
    files: currentFiles(p.files).map(fileView),
  };
}

async function ownProduct(userId: string, id: string) {
  const p = await db.marketProduct.findFirst({ where: { id, sellerId: userId }, include });
  if (!p) throw new ApiError(404, "Material topilmadi.");
  return p;
}

/** Material faqat kichik (ikkinchi daraja) faol kategoriyaga biriktiriladi. */
async function leafCategory(id: string) {
  const c = await db.marketCategory.findUnique({ where: { id }, include: { parent: true } });
  if (!c || !c.active || !c.parent || !c.parent.active) throw new ApiError(400, "Kichik kategoriyani tanlang.");
  return { id: c.id, name: c.name, parentName: c.parent.name };
}

const searchTextFor = (i: ProductInput, c: { name: string; parentName: string }) =>
  searchDocument({ title: i.title, description: i.description, subject: i.subject, grade: i.grade, topic: i.topic, tags: i.tags, category: c.parentName, subcategory: c.name });

const hasMain = (p: Row) => p.files.some((f) => f.role === "MAIN");
const problemsOf = (p: Row, minPriceUzs: number) => submitProblems({ title: p.title, description: p.description, proposedPriceUzs: p.proposedPriceUzs, hasMain: hasMain(p) }, minPriceUzs);

// ---------- sotuvchi ----------

export async function sellerProducts(userId: string) {
  await requireSeller(userId);
  const [rows, lim] = await Promise.all([db.marketProduct.findMany({ where: { sellerId: userId }, orderBy: { updatedAt: "desc" }, include }), limits()]);
  return { products: rows.map(sellerView), limits: lim };
}

export async function sellerProduct(userId: string, id: string) {
  await requireSeller(userId);
  const [p, lim] = await Promise.all([ownProduct(userId, id), limits()]);
  return { product: sellerView(p), limits: lim, problems: problemsOf(p, lim.minPriceUzs) };
}

export async function createProduct(userId: string, input: ProductInput) {
  await requireSeller(userId);
  const [m, cat, count] = await Promise.all([getSetting("materials"), leafCategory(input.categoryId), db.marketProduct.count({ where: { sellerId: userId } })]);
  if (count >= MAX_PRODUCTS_PER_SELLER) throw new ApiError(409, `Materiallar soni ${MAX_PRODUCTS_PER_SELLER} tadan oshmasin: keraksizlarini o'chiring.`);
  const priceError = validatePrice(input.proposedPriceUzs, m.minPriceUzs);
  if (priceError) throw new ApiError(400, priceError);
  let p: Row | null = null;
  for (let attempt = 0; !p; attempt++) {
    try {
      p = await db.marketProduct.create({
        data: {
          sellerId: userId, categoryId: cat.id, slug: makeSlug(input.title, randomBytes(3).toString("hex")), title: input.title, description: input.description,
          subject: input.subject, grade: input.grade, topic: input.topic, tags: input.tags, searchText: searchTextFor(input, cat),
          format: "", proposedPriceUzs: input.proposedPriceUzs, status: "DRAFT",
        },
        include,
      });
    } catch (e) { if (!isUnique(e) || attempt >= 3) throw e; } // slug to'qnashuvi: yangi tasodifiy qo'shimcha bilan qayta
  }
  await audit(userId, "materials.product_create", { productId: p.id });
  return { product: sellerView(p) };
}

/** Faqat qoralama (DRAFT) yoki o'zgartirish so'ralgan (CHANGES) material tahrirlanadi: tasdiqlangan mazmun qulflangan. */
export async function updateProduct(userId: string, id: string, input: ProductInput) {
  await requireSeller(userId);
  const [cur, m, cat] = await Promise.all([ownProduct(userId, id), getSetting("materials"), leafCategory(input.categoryId)]);
  if (!editable(cur.status)) throw new ApiError(409, "Bu holatda materialni tahrirlab bo'lmaydi.");
  const priceError = validatePrice(input.proposedPriceUzs, m.minPriceUzs);
  if (priceError) throw new ApiError(400, priceError);
  const r = await db.marketProduct.updateMany({
    where: { id, sellerId: userId, status: { in: [...EDITABLE] } },
    data: { categoryId: cat.id, title: input.title, description: input.description, subject: input.subject, grade: input.grade, topic: input.topic, tags: { set: input.tags }, searchText: searchTextFor(input, cat), proposedPriceUzs: input.proposedPriceUzs },
  });
  if (!r.count) throw new ApiError(409, "Material holati o'zgargan: sahifani yangilang.");
  return { product: sellerView(await ownProduct(userId, id)) };
}

export async function deleteProduct(userId: string, id: string) {
  await requireSeller(userId);
  const p = await ownProduct(userId, id);
  if (!(DELETABLE as readonly string[]).includes(p.status)) throw new ApiError(409, "Bu holatdagi materialni o'chirib bo'lmaydi: avval uni sotuvdan oling yoki administratorga murojaat qiling.");
  // Buyurtmasi bor material hech qachon o'chirilmaydi (sotuv tarixi va xaridorlarning huquqi saqlanadi), qaysi holatda bo'lmasin.
  if (await db.marketOrderItem.findFirst({ where: { productId: id }, select: { id: true } })) throw new ApiError(409, "Bu material buyurtmalarda bor: uni o'chirib bo'lmaydi.", "has_orders");
  const r = await db.marketProduct.deleteMany({ where: { id, sellerId: userId, status: { in: [...DELETABLE] } } });
  if (!r.count) throw new ApiError(409, "Material holati o'zgargan: sahifani yangilang.");
  await removeObjects(p.files.map((f) => f.storagePath));
  await audit(userId, "materials.product_delete", { productId: id, title: p.title });
  return { ok: true as const };
}

/** Ombordagi fayllarni o'chiradi; xato bo'lsa e'tiborsiz (yetim fayl zararsiz, lekin amal buzilmasin). */
async function removeObjects(paths: string[]) {
  if (!paths.length) return;
  const st = storage();
  if (!st.configured()) return;
  await Promise.all(paths.map((x) => st.remove(x).catch((e) => console.error("storage remove", (e as Error).message))));
}

/**
 * Fayl yuklash (asosiy MAIN yoki ochiq namuna PREVIEW). Server tekshiradi: tur, tarkib, hajm, takror, sotuvchining umumiy hajmi.
 * Yo'l serverda tuziladi (mijoz yuborgan yo'lga ishonilmaydi). Yangi fayl eskisini almashtiradi (faqat oxirgi versiya saqlanadi).
 */
export async function addProductFile(userId: string, productId: string, role: FileRole, file: { name: string; bytes: Uint8Array }) {
  await requireSeller(userId);
  const st = storage();
  if (!st.configured()) throw new ApiError(503, "Fayl saqlash xizmati ulanmagan: yuklash vaqtincha mavjud emas.", "storage_unconfigured");
  const [p, m] = await Promise.all([ownProduct(userId, productId), getSetting("materials")]);
  if (!editable(p.status)) throw new ApiError(409, "Bu holatda faylni o'zgartirib bo'lmaydi: avval materialni tahrirlash uchun oching.");
  // Muqova rasmi (JPG/PNG) hujjatlardan alohida tekshiriladi; keyingi kod ikkalasi uchun bir xil: kengaytma, mime, sahifa soni, ogohlantirishlar.
  let check: { format: string; mime: string; pageCount: number | null; warnings: string[] };
  if (role === "COVER") {
    const c = inspectCover(file.name, file.bytes, Math.min(COVER_MAX_BYTES, effectiveMaxBytes(m.maxFileMb)));
    if (!c.ok) throw new ApiError(400, c.error);
    check = { format: c.ext, mime: c.mime, pageCount: null, warnings: [] };
  } else {
    const c = inspectProductFile(role, file.name, file.bytes, effectiveMaxBytes(m.maxFileMb));
    if (!c.ok) throw new ApiError(400, c.error);
    check = c;
  }

  const sha = sha256Hex(file.bytes);
  const [dup, used] = await Promise.all([
    db.productFile.findFirst({ where: { sha256: sha, role, product: { sellerId: userId } }, select: { product: { select: { id: true, title: true } } } }),
    db.productFile.aggregate({ where: { product: { sellerId: userId } }, _sum: { sizeBytes: true } }),
  ]);
  if (dup) throw new ApiError(409, dup.product.id === productId ? "Bu fayl shu materialga allaqachon yuklangan." : `Bu fayl allaqachon yuklangan: «${dup.product.title}».`);
  const replaced = p.files.filter((f) => f.role === role).reduce((n, f) => n + f.sizeBytes, 0);
  if ((used._sum.sizeBytes ?? 0) - replaced + file.bytes.length > MAX_SELLER_BYTES) throw new ApiError(409, `Fayllaringiz umumiy hajmi ${Math.round(MAX_SELLER_BYTES / 1048576)} MB dan oshib ketadi: keraksizlarini o'chiring.`);

  const path = `market/${productId}/${role.toLowerCase()}-${sha.slice(0, 16)}.${check.format}`;
  await st.put(path, file.bytes, check.mime);
  let created: FileRow;
  let removed: string[];
  try {
    // Mahsulot qatori avval yangilanadi: u qulflanadi, shuning uchun bir vaqtdagi «tekshiruvga yuborish» yangi faylni ko'rib, keyin davom etadi.
    const out = await db.$transaction(async (tx) => {
      const g = await tx.marketProduct.updateMany({
        where: { id: productId, sellerId: userId, status: { in: [...EDITABLE] } },
        data: role === "MAIN" ? { format: check.format, pageCount: check.pageCount, updatedAt: new Date() } : { updatedAt: new Date() },
      });
      if (!g.count) throw new ApiError(409, "Material holati o'zgargan: faylni yuklab bo'lmaydi.");
      const old = await tx.productFile.findMany({ where: { productId, role }, select: { id: true, version: true, storagePath: true } });
      const f = await tx.productFile.create({
        data: { productId, role, version: Math.max(0, ...old.map((o) => o.version)) + 1, storagePath: path, originalName: safeFileName(file.name), mime: check.mime, sizeBytes: file.bytes.length, sha256: sha, pageCount: check.pageCount },
      });
      if (old.length) await tx.productFile.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
      return { f, removed: old.map((o) => o.storagePath) };
    }, { timeout: 30_000, maxWait: 30_000 });
    created = out.f; removed = out.removed;
  } catch (e) {
    await st.remove(path).catch(() => {}); // bazaga yozilmadi: yetim fayl qolmasin
    if (isUnique(e)) throw new ApiError(409, "Fayl bir vaqtda yuklandi: qayta urinib ko'ring.");
    throw e;
  }
  await removeObjects(removed.filter((x) => x !== path));
  await audit(userId, "materials.product_file", { productId, role, version: created.version, size: created.sizeBytes, format: check.format });
  return { product: sellerView(await ownProduct(userId, productId)), warnings: check.warnings };
}

/** Ixtiyoriy faylni (ochiq namuna yoki muqova rasmi) olib tashlash. Asosiy fayl olib tashlanmaydi, faqat almashtiriladi. */
export async function removeOptionalFile(userId: string, productId: string, role: "PREVIEW" | "COVER") {
  await requireSeller(userId);
  const p = await ownProduct(userId, productId);
  if (!editable(p.status)) throw new ApiError(409, "Bu holatda faylni o'zgartirib bo'lmaydi.");
  const old = p.files.filter((f) => f.role === role);
  if (!old.length) throw new ApiError(404, role === "COVER" ? "Muqova rasmi yuklanmagan." : "Namuna yuklanmagan.");
  const r = await db.$transaction(async (tx) => {
    const g = await tx.marketProduct.updateMany({ where: { id: productId, sellerId: userId, status: { in: [...EDITABLE] } }, data: { updatedAt: new Date() } });
    if (!g.count) throw new ApiError(409, "Material holati o'zgargan.");
    return tx.productFile.deleteMany({ where: { productId, role } });
  }, { timeout: 30_000, maxWait: 30_000 });
  if (r.count) await removeObjects(old.map((f) => f.storagePath));
  await audit(userId, "materials.product_file_remove", { productId, role });
  return { product: sellerView(await ownProduct(userId, productId)) };
}

/** Ochiq namunani olib tashlash. */
export const removePreview = (userId: string, productId: string) => removeOptionalFile(userId, productId, "PREVIEW");

const ADMIN_NOTICE: Partial<Record<ProductAction, (title: string, extra: { reason?: string; price?: number; proposed?: number }) => { title: string; text: string }>> = {
  approve: (t, x) => ({ title: "Materialingiz tasdiqlandi", text: `«${t}»: narx ${x.price ? `${fmtUzs(x.price)} so'm` : "bepul"}${x.price !== x.proposed ? ` (taklifingiz: ${x.proposed ? `${fmtUzs(x.proposed)} so'm` : "bepul"})` : ""}. Endi uni sotuvga chiqarishingiz mumkin.` }),
  changes: (t, x) => ({ title: "Materialingizga o'zgartirish so'raldi", text: `«${t}»: ${x.reason}` }),
  reject: (t, x) => ({ title: "Materialingiz rad etildi", text: `«${t}»: ${x.reason}` }),
  suspend: (t, x) => ({ title: "Materialingiz sotuvdan olindi", text: `«${t}»: ${x.reason}` }),
  restore: (t) => ({ title: "Materialingiz tiklandi", text: `«${t}»: sotuvga qayta chiqarishingiz mumkin.` }),
};
const productHref = (id: string) => `/market/sotuvchi/materiallar/${id}`;

/** Sotuvchi amallari: tekshiruvga yuborish, qaytarib olish, sotuvga chiqarish, sotuvdan olish, tahrirlash uchun ochish. */
export async function productAction(userId: string, id: string, action: "submit" | "withdraw" | "publish" | "unpublish" | "reopen") {
  await requireSeller(userId);
  const def = PRODUCT_ACTIONS[action];
  const [p, m] = await Promise.all([ownProduct(userId, id), getSetting("materials")]);
  if (!(def.from as readonly string[]).includes(p.status)) throw new ApiError(409, "Bu holatda bu amalni bajarib bo'lmaydi.");
  if (action === "submit") {
    const problems = problemsOf(p, m.minPriceUzs);
    if (problems.length) throw new ApiError(400, `Yuborishdan oldin: ${problems.join(" ")}`, "incomplete");
  }
  const r = await db.marketProduct.updateMany({
    where: { id, sellerId: userId, status: p.status },
    data: { status: def.to, ...(action === "submit" && { rejectReason: null }), ...(action === "publish" && { publishedAt: new Date() }) },
  });
  if (!r.count) throw new ApiError(409, "Material holati o'zgargan: sahifani yangilang.");
  await audit(userId, `materials.product_${action}`, { productId: id });
  if (action === "submit") await Promise.all((await adminIds()).map((a) => notify(a, { kind: "market", title: "Yangi material", text: `«${p.title}» tekshiruvni kutmoqda.`, href: "/admin/materiallar" })));
  return { product: sellerView(await ownProduct(userId, id)) };
}

/**
 * Fayl baytlari: materialning egasi yoki admin; yoki xaridor. Xaridor faqat o'zi to'lagan materialning joriy ASOSIY (MAIN) faylini oladi va
 * faqat material tekshirilgan holatda (canBuyerDownload). "Yo'q" va "ruxsat yo'q" bir xil javob (404).
 */
export async function productFileBytes(viewer: { id: string; roles: { role: string }[] }, fileId: string) {
  const f = await db.productFile.findUnique({ where: { id: fileId }, include: { product: { select: { sellerId: true, status: true } } } });
  if (!f) throw new ApiError(404, "Fayl topilmadi.");
  const privileged = f.product.sellerId === viewer.id || hasRole(viewer, "ADMIN", "SUPERADMIN");
  if (!privileged) {
    if (f.role !== "MAIN" || !canBuyerDownload("PAID", f.product.status)) throw new ApiError(404, "Fayl topilmadi.");
    const bought = await db.marketOrderItem.findFirst({ where: { productId: f.productId, order: { buyerId: viewer.id, payment: { status: "PAID" } } }, select: { id: true } });
    if (!bought) throw new ApiError(404, "Fayl topilmadi.");
  }
  const st = storage();
  if (!st.configured()) throw new ApiError(503, "Fayl saqlash xizmati ulanmagan.", "storage_unconfigured");
  const bytes = await st.get(f.storagePath);
  if (!privileged) await audit(viewer.id, "materials.download", { fileId, productId: f.productId });
  return { bytes, name: f.originalName, mime: f.mime };
}

// ---------- admin moderatsiyasi ----------

const adminInclude = { ...include, seller: { select: { name: true, email: true, sellerApplication: { select: { shopName: true, status: true } } } } } satisfies Prisma.MarketProductInclude;
type AdminRow = Prisma.MarketProductGetPayload<{ include: typeof adminInclude }>;

function adminCard(p: AdminRow) {
  const main = currentFiles(p.files).find((f) => f.role === "MAIN");
  return {
    id: p.id, title: p.title, status: p.status, category: categoryName(p), format: p.format, pageCount: p.pageCount, sizeBytes: main?.sizeBytes ?? null,
    proposedPriceUzs: p.proposedPriceUzs, priceUzs: p.priceUzs, rejectReason: p.rejectReason, updatedAt: p.updatedAt.toISOString(),
    seller: p.seller.sellerApplication?.shopName ?? p.seller.name ?? p.seller.email ?? "—",
  };
}

export async function adminProducts(status: string | undefined, page = 1) {
  if (status && !(ADMIN_LIST_STATUSES as readonly string[]).includes(status)) throw new ApiError(400, "Holat noto'g'ri.");
  const where: Prisma.MarketProductWhereInput = { status: status ? status : { in: [...ADMIN_LIST_STATUSES] } };
  const pg = Math.max(1, Math.floor(page) || 1);
  const [total, rows] = await Promise.all([
    db.marketProduct.count({ where }),
    db.marketProduct.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (pg - 1) * ADMIN_PAGE, take: ADMIN_PAGE, include: adminInclude }),
  ]);
  return { products: rows.map(adminCard), total, page: pg, pages: Math.max(1, Math.ceil(total / ADMIN_PAGE)) };
}

/**
 * Admin ko'rinishi: to'liq ma'lumot, fayllar, boshqa sotuvchilarda xuddi shu fayl borligi (mualliflik shubhasi) va fayl tekshiruvining
 * ogohlantirishlari (asosiy fayl ombordan o'qilib qayta tekshiriladi).
 */
export async function adminProduct(id: string) {
  const [p, lim] = await Promise.all([db.marketProduct.findUnique({ where: { id }, include: adminInclude }), limits()]);
  if (!p || p.status === "DRAFT") throw new ApiError(404, "Material topilmadi.");
  const files = currentFiles(p.files);
  const shas = files.map((f) => f.sha256);
  const dups = shas.length ? await db.productFile.findMany({
    where: { sha256: { in: shas }, product: { sellerId: { not: p.sellerId } } },
    select: { role: true, product: { select: { id: true, title: true, status: true, seller: { select: { sellerApplication: { select: { shopName: true } } } } } } }, take: 20,
  }) : [];

  let inspection: { warnings: string[]; links: string[] } | { error: string } | null = null;
  const main = files.find((f) => f.role === "MAIN");
  if (main && storage().configured()) {
    try {
      const r = inspectProductFile("MAIN", main.originalName, await storage().get(main.storagePath), Number.MAX_SAFE_INTEGER);
      inspection = r.ok ? { warnings: r.warnings, links: r.links } : { error: r.error };
    } catch (e) { inspection = { error: `Faylni tekshirib bo'lmadi: ${(e as Error).message}` }; }
  }
  const price = shownPrice(p); // komissiya hisobi: tasdiqlangan narx yoki taklif
  return {
    product: {
      ...adminCard(p), slug: p.slug, description: p.description, subject: p.subject, grade: p.grade, topic: p.topic, tags: p.tags, createdAt: p.createdAt.toISOString(),
      files: files.map((f) => ({ ...fileView(f), sha256: f.sha256.slice(0, 12) })),
      sellerInfo: { shopName: p.seller.sellerApplication?.shopName ?? null, applicationStatus: p.seller.sellerApplication?.status ?? null, name: p.seller.name, email: p.seller.email },
    },
    duplicates: dups.map((d) => ({ role: d.role, productId: d.product.id, title: d.product.title, status: d.product.status, seller: d.product.seller.sellerApplication?.shopName ?? "Sotuvchi" })),
    inspection,
    split: splitSale(price, lim.commissionBps),
    limits: lim,
  };
}

export async function reviewProduct(adminId: string, id: string, r: ProductReview) {
  const p = await db.marketProduct.findUnique({ where: { id }, select: { id: true, title: true, sellerId: true, status: true, proposedPriceUzs: true } });
  if (!p || p.status === "DRAFT") throw new ApiError(404, "Material topilmadi.");
  const def = PRODUCT_ACTIONS[r.action];
  if (!(def.from as readonly string[]).includes(p.status)) throw new ApiError(409, "Bu holatda bu amalni bajarib bo'lmaydi.");
  const reason = "reason" in r ? r.reason : undefined;
  let price: number | undefined;
  if (r.action === "approve") {
    const [m, mainCount] = await Promise.all([getSetting("materials"), db.productFile.count({ where: { productId: id, role: "MAIN" } })]);
    if (!mainCount) throw new ApiError(409, "Asosiy fayl yo'q: tasdiqlab bo'lmaydi.");
    price = r.priceUzs ?? p.proposedPriceUzs;
    const priceError = validatePrice(price, m.minPriceUzs);
    if (priceError) throw new ApiError(400, priceError);
  }
  const res = await db.marketProduct.updateMany({
    where: { id, status: p.status },
    data: { status: def.to, rejectReason: reason ?? null, ...(price !== undefined && { priceUzs: price }) },
  });
  if (!res.count) throw new ApiError(409, "Material holati o'zgargan: sahifani yangilang.");
  await audit(adminId, `materials.product_${r.action}`, { productId: id, sellerId: p.sellerId, ...(price !== undefined && { priceUzs: price, proposedPriceUzs: p.proposedPriceUzs }), ...(reason && { reason }) });
  const n = ADMIN_NOTICE[r.action]?.(p.title, { reason, price, proposed: p.proposedPriceUzs });
  if (n) await notify(p.sellerId, { kind: "market", title: n.title, text: n.text, href: productHref(id) });
  return { ok: true as const, status: def.to };
}

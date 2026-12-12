import { Prisma } from "@prisma/client";
import { MAX_RECEIPTS_PER_ORDER, type AdminOrderView, type OrderView, type PayMethod, type ReceiptStatus } from "../lib/market-orders";
import { ApiError } from "./auth";
import { audit } from "./audit";
import { db } from "./db";
import { grantMaterialOrder, notifyMaterialPaid } from "./materialgrant";
import { currentFiles } from "./materialproducts";
import { loadCartRows } from "./materialshop";
import { adminIds } from "./materials";
import { notify } from "./notify";
import {
  approvePlan, buildOrderItems, canBuyerDownload, chooseProvider, inspectReceipt, mockPaymentsAllowed, orderActions, orderExpiry, orderState, orderTitle, receiptPath,
  receiptUploadPlan, rejectPlan, type AdminOrderFilter, type CreateOrderInput, type ReceiptDecision,
} from "./orderlogic";
import { checkoutUrl, makeReference } from "./paymentlogic";
import { cancelPayment, confirmPayment, paymentStatus } from "./payments";
import { sha256Hex } from "./productfile";
import { fmtUzs } from "./productlogic";
import { getSetting } from "./settings";
import { storage } from "./storage";

/**
 * USTOZ MARKET, Materiallar: buyurtma xizmati (xaridor va admin tomoni). Qoidalar: orderlogic.ts (toza, testlanadi). Bu fayl bazaga yozadi.
 *
 * Tamoyillar: narx va mavjudlik serverda (savatcha qoidasi bilan bir xil: loadCartRows); buyurtma idempotent (kalit); yangi buyurtma
 * to'lovga (Payment, kind MATERIAL) bog'lanadi, shuning uchun tasdiq, bekor qilish, qaytarish va webhook mavjud to'lov xizmati orqali o'tadi;
 * buyurtma holati to'lov holatidan olinadi (alohida saqlanmaydi); chek faylari yopiq omborda, ularni faqat egasi va admin ko'radi.
 */
const TX = { maxWait: 15_000, timeout: 60_000 } as const;
const PAGE = 30;
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const orderInclude = {
  payment: { include: { receipts: { orderBy: { createdAt: "asc" } } } },
  items: { include: { product: { select: { slug: true, status: true, format: true, files: true } } }, orderBy: { title: "asc" } },
} satisfies Prisma.MarketOrderInclude;
type OrderRow = Prisma.MarketOrderGetPayload<{ include: typeof orderInclude }>;

const METHODS: readonly PayMethod[] = ["free", "mock", "manual", "webhook"];

/** Buyurtmaning foydalanuvchiga ko'rinadigan holati va tugmalari (qoidalar orderlogic.ts da). */
function toView(o: OrderRow, instructions: string | null, now: Date = new Date()): OrderView {
  const pay = o.payment;
  const method = (METHODS as readonly string[]).includes(pay.provider) ? (pay.provider as PayMethod) : "manual";
  const pending = pay.receipts.filter((r) => r.status === "PENDING").length;
  const state = orderState({ paymentStatus: pay.status, expiresAt: o.expiresAt, pendingReceipts: pending }, now);
  const act = orderActions({ state, method, paymentStatus: pay.status, receiptCount: pay.receipts.length, nodeEnv: process.env.NODE_ENV });
  const closed = state === "paid" || state === "canceled" || state === "failed" || state === "refunded";
  return {
    id: o.id, reference: pay.reference, state, method, totalUzs: o.totalUzs,
    createdAt: o.createdAt.toISOString(), expiresAt: o.expiresAt.toISOString(), paidAt: pay.paidAt?.toISOString() ?? null,
    items: o.items.map((it) => {
      const main = currentFiles(it.product.files).find((f) => f.role === "MAIN");
      const can = Boolean(main) && canBuyerDownload(pay.status, it.product.status);
      return {
        productId: it.productId, slug: it.product.status === "ON_SALE" ? it.product.slug : null, title: it.title, priceUzs: it.unitPriceUzs,
        format: it.product.format || null, sizeBytes: main?.sizeBytes ?? null, fileId: can ? main!.id : null, fileName: can ? main!.originalName : null,
      };
    }),
    receipts: pay.receipts.map((r) => ({ id: r.id, name: r.originalName, sizeBytes: r.sizeBytes, status: r.status as ReceiptStatus, rejectReason: r.rejectReason, createdAt: r.createdAt.toISOString() })),
    instructions: method === "manual" && !closed ? instructions : null,
    checkoutUrl: method === "webhook" && state === "pay" && process.env.PAYMENT_CHECKOUT_URL ? checkoutUrl(process.env.PAYMENT_CHECKOUT_URL, { reference: pay.reference, amount: pay.amount }) : null,
    ...act,
  };
}

const findByKey = (userId: string, key: string) => db.marketOrder.findUnique({ where: { buyerId_idempotencyKey: { buyerId: userId, idempotencyKey: key } }, include: orderInclude });

async function ownOrder(userId: string, id: string) {
  const o = await db.marketOrder.findFirst({ where: { id, buyerId: userId }, include: orderInclude });
  if (!o) throw new ApiError(404, "Buyurtma topilmadi.");
  return o;
}

/**
 * Muddati o'tgan, to'lanmagan va tekshiruvda cheki yo'q buyurtmalarni EXPIRED qiladi. Alohida vaqtli ish (cron) kerak emas: buyurtma
 * ro'yxati/sahifasi ochilganda va yangi buyurtma berilganda bajariladi. Holat o'tishi to'lov yozuvida (bitta haqiqat manbai).
 */
export async function expireStale(userId: string | null, now: Date = new Date()) {
  const stale = await db.marketOrder.findMany({
    where: { ...(userId ? { buyerId: userId } : {}), expiresAt: { lte: now }, payment: { status: "PENDING", receipts: { none: { status: "PENDING" } } } },
    select: { paymentId: true }, take: 100,
  });
  if (!stale.length) return 0;
  const r = await db.payment.updateMany({ where: { id: { in: stale.map((s) => s.paymentId) }, status: "PENDING", receipts: { none: { status: "PENDING" } } }, data: { status: "EXPIRED" } });
  return r.count;
}

// ---------- xaridor ----------

/**
 * Savatchadan buyurtma. Narx va mavjudlik bazadan (loadCartRows); brauzer yuborgan summa faqat tekshirish uchun: mos kelmasa buyurtma
 * yaratilmaydi (xaridor ko'rmagan narxga to'lamasin). Bir vaqtda bitta ochiq buyurtma: avval uni to'lash yoki bekor qilish kerak.
 */
export async function createMaterialOrder(userId: string, input: CreateOrderInput) {
  const now = new Date();
  const [mat, pay] = await Promise.all([getSetting("materials"), getSetting("payments")]);
  if (!mat.enabled) throw new ApiError(409, "Materiallar bo'limi hozircha yopiq.", "section_closed");

  const same = await findByKey(userId, input.key);
  if (same) return { order: toView(same, pay.manualInstructions, now), created: false as const };

  await expireStale(userId, now);
  const open = await db.marketOrder.findFirst({ where: { buyerId: userId, payment: { status: { in: ["PENDING", "REVIEW"] } } }, select: { id: true, idempotencyKey: true } });
  if (open) {
    // Bir xil kalit bilan bir vaqtda kelgan ikkinchi so'rov: birinchisi hozirgina yaratilgan, xato emas, o'sha buyurtmaning o'zi qaytadi.
    if (open.idempotencyKey === input.key) {
      const dup = await findByKey(userId, input.key);
      if (dup) return { order: toView(dup, pay.manualInstructions, now), created: false as const };
    }
    throw new ApiError(409, "Sizda to'lanmagan buyurtma bor: avval uni to'lang yoki bekor qiling.", "open_order", { orderId: open.id });
  }

  const { entries, commissionBps } = await loadCartRows({ id: userId }, input.ids);
  if (!entries.length || entries.some((e) => e.state !== "ok")) {
    throw new ApiError(409, "Savatchadagi ba'zi materiallarni sotib bo'lmaydi (sotuvdan olingan, o'zingizniki yoki allaqachon sotib olingan). Savatchani yangilang.", "cart_changed");
  }
  let built: ReturnType<typeof buildOrderItems>;
  try {
    built = buildOrderItems(entries.map((e) => ({ productId: e.id, sellerId: e.p!.sellerId, title: e.p!.title, priceUzs: e.p!.priceUzs })), commissionBps);
  } catch (e) {
    if (e instanceof RangeError) throw new ApiError(400, e.message, "bad_amount");
    throw e;
  }
  if (built.totalUzs !== input.expectedTotalUzs) {
    throw new ApiError(409, `Narx o'zgargan: jami endi ${fmtUzs(built.totalUzs)} so'm. Savatchani yangilab, qayta urinib ko'ring.`, "price_changed", { totalUzs: built.totalUzs });
  }

  const choice = chooseProvider({ totalUzs: built.totalUzs, mode: pay.mode, manualInstructions: pay.manualInstructions, webhookReady: paymentStatus().providerReady, nodeEnv: process.env.NODE_ENV });
  if (!choice.ok) throw new ApiError(choice.status, choice.message, choice.code);
  const free = choice.provider === "free";
  const title = orderTitle(built.items.map((i) => i.title));

  const productIds = built.items.map((i) => i.productId);
  let outcome: CreateOutcome | null = null;
  for (let attempt = 0; !outcome; attempt++) {
    try {
      outcome = await db.$transaction(async (tx): Promise<CreateOutcome> => {
        // Bir foydalanuvchining buyurtma yaratishlari ketma-ket bajariladi: parallel so'rovlar ("ikki tab", ikki marta bosish) yuqoridagi
        // "bitta ochiq buyurtma" va "allaqachon sotib olingan" tekshiruvlarini aylanib o'ta olmaydi (qulf tranzaksiya oxirida o'zi bo'shaydi).
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        const clash = await tx.marketOrder.findFirst({
          where: { buyerId: userId, OR: [{ idempotencyKey: input.key }, { payment: { status: { in: ["PENDING", "REVIEW"] } } }] },
          orderBy: { createdAt: "desc" }, select: { id: true, idempotencyKey: true },
        });
        if (clash) {
          if (clash.idempotencyKey !== input.key) return { kind: "open", orderId: clash.id };
          return { kind: "replay", row: await tx.marketOrder.findUniqueOrThrow({ where: { id: clash.id }, include: orderInclude }) };
        }
        if (await tx.marketOrderItem.findFirst({ where: { productId: { in: productIds }, order: { buyerId: userId, payment: { status: "PAID" } } }, select: { id: true } })) return { kind: "owned" };

        const p = await tx.payment.create({
          data: { userId, kind: "MATERIAL", amount: built.totalUzs, provider: choice.provider, reference: makeReference(), status: free ? "PAID" : "PENDING", paidAt: free ? now : null, meta: { title } },
        });
        const o = await tx.marketOrder.create({
          data: { buyerId: userId, paymentId: p.id, idempotencyKey: input.key, totalUzs: built.totalUzs, expiresAt: orderExpiry(now), items: { create: built.items } },
          select: { id: true },
        });
        if (free) await grantMaterialOrder(tx, p.id, null); // bepul buyurtma: darhol "to'langan" (sotuvlar soni oshadi)
        return { kind: "created", row: await tx.marketOrder.findUniqueOrThrow({ where: { id: o.id }, include: orderInclude }) };
      }, TX);
    } catch (e) {
      if (!isUnique(e)) throw e;
      const dup = await findByKey(userId, input.key); // bir vaqtdagi bir xil so'rov: ikkinchisi birinchisining buyurtmasini oladi
      if (dup) return { order: toView(dup, pay.manualInstructions, now), created: false as const };
      if (attempt >= 3) throw e; // buyurtma kodi (reference) to'qnashuvi: yangi kod bilan qayta urinildi
    }
  }
  if (outcome.kind === "open") throw new ApiError(409, "Sizda to'lanmagan buyurtma bor: avval uni to'lang yoki bekor qiling.", "open_order", { orderId: outcome.orderId });
  if (outcome.kind === "owned") throw new ApiError(409, "Savatchadagi ba'zi materiallarni allaqachon sotib olgansiz. Savatchani yangilang.", "cart_changed");
  if (outcome.kind === "replay") return { order: toView(outcome.row, pay.manualInstructions, now), created: false as const };
  const created = outcome.row;
  await audit(userId, "materials.order_create", { orderId: created.id, total: built.totalUzs, items: built.items.length, provider: choice.provider });
  if (free) await notifyMaterialPaid(created.paymentId, userId, { notifySellers: false });
  return { order: toView(created, pay.manualInstructions, now), created: true as const };
}

type CreateOutcome = { kind: "created" | "replay"; row: OrderRow } | { kind: "open"; orderId: string } | { kind: "owned" };

export async function myOrders(userId: string) {
  await expireStale(userId);
  const rows = await db.marketOrder.findMany({ where: { buyerId: userId }, orderBy: { createdAt: "desc" }, take: 50, include: orderInclude });
  const now = new Date();
  return { orders: rows.map((o) => toView(o, null, now)) };
}

export async function myOrder(userId: string, id: string) {
  await expireStale(userId);
  const [o, pay] = await Promise.all([ownOrder(userId, id), getSetting("payments")]);
  return { order: toView(o, pay.manualInstructions) };
}

/** Xaridor to'lanmagan buyurtmasini bekor qiladi. Chek tekshiruvda bo'lsa bekor qilib bo'lmaydi (cancelPayment shuni tekshiradi). */
export async function cancelMyOrder(userId: string, id: string) {
  const o = await ownOrder(userId, id);
  await cancelPayment(o.paymentId, { userId, admin: false });
  return myOrder(userId, id);
}

/** Soxta to'lov: faqat ishlab chiqish va test muhitida va faqat "mock" usulli buyurtmada. Ishlab chiqarishda yo'l mavjud emasdek (404). */
export async function mockPayOrder(userId: string, id: string) {
  if (!mockPaymentsAllowed(process.env.NODE_ENV)) throw new ApiError(404, "Topilmadi.");
  await expireStale(userId);
  const o = await ownOrder(userId, id);
  if (o.payment.provider !== "mock") throw new ApiError(409, "Bu buyurtma soxta to'lov bilan to'lanmaydi.");
  await confirmPayment(o.paymentId, { providerRef: `mock-${o.id}` });
  return myOrder(userId, id);
}

/**
 * Chek (kvitansiya) yuklash. Fayl serverda tekshiriladi (rasm yoki PDF, haqiqiy tarkib, hajm), yopiq omborga yoziladi, administratorga xabar ketadi.
 * Bir buyurtmaga ko'pi bilan MAX_RECEIPTS_PER_ORDER ta chek; bir xil fayl ikki marta qabul qilinmaydi.
 */
export async function uploadReceipt(userId: string, orderId: string, file: { name: string; bytes: Uint8Array }) {
  const st = storage();
  if (!st.configured()) throw new ApiError(503, "Fayl saqlash xizmati ulanmagan: chek yuklash vaqtincha mavjud emas.", "storage_unconfigured");
  const o = await ownOrder(userId, orderId);
  const pay = o.payment;
  const plan = receiptUploadPlan(pay.status, pay.provider as PayMethod);
  if (!plan.allowed) throw new ApiError(409, plan.message);
  if (pay.receipts.length >= MAX_RECEIPTS_PER_ORDER) throw new ApiError(409, `Bir buyurtmaga ko'pi bilan ${MAX_RECEIPTS_PER_ORDER} ta chek yuklanadi.`);
  const check = inspectReceipt(file.name, file.bytes);
  if (!check.ok) throw new ApiError(400, check.error);
  const sha = sha256Hex(file.bytes);
  if (pay.receipts.some((r) => r.sha256 === sha)) throw new ApiError(409, "Bu chek allaqachon yuklangan.");

  const path = receiptPath(pay.id, sha, check.ext);
  await st.put(path, file.bytes, check.mime);
  try {
    await db.$transaction(async (tx) => {
      await tx.paymentReceipt.create({ data: { paymentId: pay.id, uploaderId: userId, storagePath: path, originalName: safeName(file.name), mime: check.mime, sizeBytes: file.bytes.length, sha256: sha } });
      // Muddati tugagan buyurtmaga chek kelsa: to'lov tekshiruvga (REVIEW) o'tadi, admin pulni tekshirib hal qiladi.
      if (plan.moveToReview) await tx.payment.updateMany({ where: { id: pay.id, status: "EXPIRED" }, data: { status: "REVIEW" } });
    }, TX);
  } catch (e) {
    // Fayl yo'li (to'lov + SHA-256) aniq: bir xil chek parallel yuklansa, ikkinchi (muvaffaqiyatsiz) so'rov birinchisining faylini o'chirib
    // yubormasligi kerak. Shuning uchun faqat yo'lga hech qaysi chek qatori egalik qilmasa o'chiramiz; baza javob bermasa o'chirmaymiz
    // (yetim fayl zararsiz, yo'qolgan chek esa zarar).
    const owner = await db.paymentReceipt.findFirst({ where: { storagePath: path }, select: { id: true } }).catch(() => ({ id: "unknown" }));
    if (!owner) await st.remove(path).catch(() => {});
    if (isUnique(e)) throw new ApiError(409, "Bu chek allaqachon yuklangan.");
    throw e;
  }
  await audit(userId, "materials.receipt_upload", { orderId, paymentId: pay.id, size: file.bytes.length });
  await Promise.all((await adminIds()).map((a) => notify(a, { kind: "payment", title: "Yangi chek", text: `${pay.reference}: ${fmtUzs(o.totalUzs)} so'm. Chekni tekshiring.`, href: "/admin/materiallar/buyurtmalar" })));
  return myOrder(userId, orderId);
}

const safeName = (n: string) => n.replace(/^.*[\\/]/, "").replace(/[^\w.\- ]+/g, "").trim().slice(0, 100) || "chek";

// ---------- admin ----------

const ATTENTION: Prisma.MarketOrderWhereInput = { payment: { OR: [{ status: "REVIEW" }, { receipts: { some: { status: "PENDING" } } }] } };
const adminInclude = { ...orderInclude, buyer: { select: { name: true, email: true } } } satisfies Prisma.MarketOrderInclude;

/** Admin ro'yxati: chek tekshirishni kutayotgan va noaniq to'lovlar (attention), to'langanlar (paid) yoki hammasi. Takror chek belgisi bilan. */
export async function adminOrders(filter: AdminOrderFilter, page = 1) {
  await expireStale(null);
  const where: Prisma.MarketOrderWhereInput = filter === "attention" ? ATTENTION : filter === "paid" ? { payment: { status: "PAID" } } : {};
  const skip = (Math.max(1, Math.floor(page) || 1) - 1) * PAGE;
  const [rows, total, attention] = await Promise.all([
    db.marketOrder.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: PAGE, include: adminInclude }),
    db.marketOrder.count({ where }),
    db.marketOrder.count({ where: ATTENTION }),
  ]);
  const shas = [...new Set(rows.flatMap((r) => r.payment.receipts.map((x) => x.sha256)))];
  const same = shas.length ? await db.paymentReceipt.findMany({ where: { sha256: { in: shas } }, select: { sha256: true, paymentId: true } }) : [];
  const now = new Date();
  const orders: AdminOrderView[] = rows.map((o) => {
    const base = toView(o, null, now);
    const pay = o.payment;
    const hasPending = pay.receipts.some((r) => r.status === "PENDING");
    const ap = approvePlan(pay.status);
    return {
      ...base,
      receipts: pay.receipts.map((r, i) => ({ ...base.receipts[i], mime: r.mime, elsewhere: same.filter((s) => s.sha256 === r.sha256 && s.paymentId !== pay.id).length })),
      buyer: o.buyer.name ?? o.buyer.email ?? "—",
      // Faqat chek bilan to'lanadigan buyurtmani shu yerdan tasdiqlaydi; boshqa usullar uchun mavjud "To'lovlar" sahifasi.
      canApprove: pay.provider === "manual" && (ap.action === "confirm" || ap.action === "review_then_confirm"),
      canReject: hasPending && rejectPlan(pay.status).ok,
    };
  });
  return { orders, total, page: skip / PAGE + 1, pages: Math.max(1, Math.ceil(total / PAGE)), attention };
}

/**
 * Admin qarori. Tasdiqlash: to'lov tasdiqlanadi (mavjud confirmPayment: idempotent), kutilayotgan cheklar tasdiqlangan deb belgilanadi, material
 * ochiladi. Rad etish: kutilayotgan cheklar sabab bilan rad etiladi; buyurtma kutilayotgan bo'lsa xaridor yangi chek yuklay oladi.
 */
export async function decideOrder(adminId: string, orderId: string, decision: ReceiptDecision) {
  const o = await db.marketOrder.findUnique({ where: { id: orderId }, include: orderInclude });
  if (!o) throw new ApiError(404, "Buyurtma topilmadi.");
  const pay = o.payment;
  if (pay.provider !== "manual") throw new ApiError(409, "Bu buyurtma chek bilan to'lanmaydi: «To'lovlar» sahifasidan foydalaning.");

  if (decision.action === "approve") {
    const plan = approvePlan(pay.status);
    if (plan.action === "refuse") throw new ApiError(409, plan.message);
    if (plan.action === "already") return { ok: true as const, already: true as const };
    if (plan.action === "review_then_confirm") {
      await db.payment.updateMany({ where: { id: pay.id, status: "EXPIRED" }, data: { status: "REVIEW" } }); // muddati tugagan: avval tekshiruv, keyin tasdiq
    }
    const r = await confirmPayment(pay.id, { adminId });
    await audit(adminId, "materials.receipt_approved", { orderId, paymentId: pay.id, total: o.totalUzs });
    return { ok: true as const, already: r.already };
  }

  const plan = rejectPlan(pay.status);
  if (!plan.ok) throw new ApiError(409, plan.message);
  const pending = pay.receipts.filter((r) => r.status === "PENDING");
  if (!pending.length) throw new ApiError(409, "Rad etiladigan (kutilayotgan) chek yo'q.");
  const done = await db.$transaction(async (tx) => {
    const r = await tx.paymentReceipt.updateMany({ where: { paymentId: pay.id, status: "PENDING" }, data: { status: "REJECTED", rejectReason: decision.reason, reviewedBy: adminId, reviewedAt: new Date() } });
    if (r.count && plan.paymentTo) await tx.payment.updateMany({ where: { id: pay.id, status: pay.status }, data: { status: plan.paymentTo } });
    return r.count;
  }, TX);
  if (!done) throw new ApiError(409, "Chek holati o'zgargan: sahifani yangilang.");
  await audit(adminId, "materials.receipt_rejected", { orderId, paymentId: pay.id, reason: decision.reason });
  await notify(o.buyerId, {
    kind: "payment", title: "Chekingiz rad etildi", href: `/market/buyurtmalar/${o.id}`,
    text: plan.paymentTo ? `${pay.reference}: ${decision.reason}. Buyurtma yopildi.` : `${pay.reference}: ${decision.reason}. Yangi chek yuklashingiz mumkin.`,
  });
  return { ok: true as const, already: false as const };
}

/** Chek faylining baytlari (admin ko'radi). Marshrut javobga xavfsiz sarlavhalar qo'yadi. */
export async function receiptFile(receiptId: string) {
  const r = await db.paymentReceipt.findUnique({ where: { id: receiptId } });
  if (!r) throw new ApiError(404, "Chek topilmadi.");
  const st = storage();
  if (!st.configured()) throw new ApiError(503, "Fayl saqlash xizmati ulanmagan.", "storage_unconfigured");
  return { bytes: await st.get(r.storagePath), name: r.originalName, mime: r.mime };
}

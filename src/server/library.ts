import { createHash, randomBytes } from "node:crypto";
import { LIBRARY_FILE_BYTES, LIBRARY_MULTIPART_BYTES as MAX_FILE_BYTES } from "../lib/library-limits";
import { z } from "zod";
import { ApiError, hasRole } from "./auth";
import { audit } from "./audit";
import { db } from "./db";
import { chunkText, detectKind, extractText, KIND_MIME, MAX_DOCS_PER_USER, MAX_TOTAL_BYTES_PER_USER, safeFileName } from "./librarylogic";
import { notify } from "./notify";
import { buildGroundedPrompt, keywordRetriever } from "./rag";
import { runAnyAi } from "./ai/structured";
import { aiAvailable } from "./ai/gateway";
import { beginLibraryTransfer, claimLibraryTransfer, storage, usesLocalStorage } from "./storage";
import { libraryPresentation } from "../lib/library-presentation";

/** BILIMXONA kutubxonasi: fayl Supabase Storage'da (shaxsiy bucket), bu yerda metadata va matn bo'laklari. */
type Viewer = { id: string; roles: { role: string }[] };
const isAdmin = (u: Viewer) => hasRole(u, "ADMIN", "SUPERADMIN");

export const uploadMeta = z.object({
  title: z.string().trim().min(1, "Nom bo'sh bo'lmasin").max(160),
  subject: z.string().trim().max(60).optional().transform((v) => v || undefined),
  tags: z.string().trim().max(200).optional().transform((v) => (v ? v.split(/[,;]+/).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8) : [])),
});

const view = (d: { id: string; ownerId: string; title: string; fileName: string; mime: string; sizeBytes: number; visibility: string; status: string; subject: string | null; tags: string[]; textChars: number | null; createdAt: Date; owner?: { name: string | null }; favorites?: { userId: string }[] }, viewerId: string) => ({
  id: d.id, title: libraryPresentation(d.title,d.subject,d.tags).name, description:libraryPresentation(d.title,d.subject,d.tags).description, type: d.mime === KIND_MIME.pdf ? "PDF" : d.mime === KIND_MIME.docx ? "DOCX" : "TXT",
  sizeBytes: d.sizeBytes, visibility: d.visibility, status: d.status, subject: d.subject, tags: d.tags, textChars: d.textChars,
  createdAt: d.createdAt.toISOString(), mine: d.ownerId === viewerId, favorite: !!d.favorites?.length,
});

export function storageState() {
  const s = storage().configured();
  return { configured: s, note: s ? null : "Fayl saqlash xizmati ulanmagan: yuklash vaqtincha mavjud emas." };
}

export async function listLibrary(viewer: Viewer, q: { q?: string; subject?: string; scope?: string; page?: number }) {
  const take = 24, skip = Math.max(0, ((q.page ?? 1) - 1) * take);
  const term = q.q?.trim();
  const base = q.scope === "mine" ? { ownerId: viewer.id } : q.scope === "favorites" ? { favorites: { some: { userId: viewer.id } }, OR: [{ ownerId: viewer.id }, { visibility: "PUBLIC" }] }
    : { OR: [{ ownerId: viewer.id }, { visibility: "PUBLIC" }] };
  const where = {
    ...base,
    ...(q.subject && { subject: q.subject }),
    ...(term && { AND: [{ OR: [{ title: { contains: term, mode: "insensitive" as const } }, { fileName: { contains: term, mode: "insensitive" as const } }, { tags: { has: term.toLowerCase() } }] }] }),
  };
  const [total, rows, subjects] = await Promise.all([
    db.libraryDoc.count({ where }),
    db.libraryDoc.findMany({ where, orderBy: { createdAt: "desc" }, take, skip, include: { favorites: { where: { userId: viewer.id }, select: { userId: true } } } }),
    db.libraryDoc.findMany({ where: { OR: [{ ownerId: viewer.id }, { visibility: "PUBLIC" }], subject: { not: null } }, distinct: ["subject"], select: { subject: true } }),
  ]);
  return { total, page: q.page ?? 1, pages: Math.max(1, Math.ceil(total / take)), docs: rows.map((d) => view(d, viewer.id)), subjects: subjects.map((s) => s.subject!).sort(), storage: storageState() };
}

type UploadInfo = { name: string; size: number; hash: string };
const digest = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const contentId = (userId: string, hash: string) => "lib_" + digest(userId + "/" + hash);
const privatePath = (id: string, name: string) => `u/${id}/${randomBytes(8).toString("hex")}-${safeFileName(name)}`;
const result = (doc: { id: string; status: string }, duplicate = false) => ({ id: doc.id, status: doc.status, indexed: doc.status === "READY", duplicate });

async function checkSpace(ownerId: string, size: number, client: Pick<typeof db, "libraryDoc"> = db) {
  const totals = await client.libraryDoc.aggregate({ where: { ownerId }, _count: true, _sum: { sizeBytes: true } });
  if (totals._count >= MAX_DOCS_PER_USER || (totals._sum.sizeBytes ?? 0) + size > MAX_TOTAL_BYTES_PER_USER)
    throw new ApiError(409, "Kutubxonada 50 ta hujjat va jami 100 MB joy mavjud. Yuklash uchun joy bo'shating.");
}

export async function prepareUpload(viewer: Viewer, file: UploadInfo) {
  const id = contentId(viewer.id, file.hash);
  const existing = await db.libraryDoc.findUnique({ where: { id } });
  if (existing) return { doc: result(existing, true) };
  // Earlier documents used random IDs and have no recorded digest.
  const legacy = await db.libraryDoc.findMany({ where: { ownerId: viewer.id, sizeBytes: file.size, NOT: { id: { startsWith: "lib_" } } }, select: { id: true, status: true, storagePath: true } });
  for (const doc of legacy) {
    if (digest(await storage().get(doc.storagePath)) === file.hash) return { doc: result(doc, true) };
  }
  await checkSpace(viewer.id, file.size);
  return { transfer: await beginLibraryTransfer(viewer.id) };
}

async function persistUpload(viewer: Viewer, file: { name: string; bytes: Uint8Array }, meta: z.infer<typeof uploadMeta>, path: string, claimed: boolean) {
  const st = storage();
  if (!st.configured()) throw new ApiError(503, "Fayl saqlash xizmati ulanmagan.", "storage_unconfigured");
  const det = detectKind(file.name, file.bytes, claimed || usesLocalStorage() ? LIBRARY_FILE_BYTES : MAX_FILE_BYTES);
  if (!det.ok) throw new ApiError(400, det.error);
  const id = contentId(viewer.id, digest(file.bytes));
  const existing = await db.libraryDoc.findUnique({ where: { id } });
  if (existing) return result(existing, true);
  await checkSpace(viewer.id, file.bytes.length);
  const text = extractText(det.kind, file.bytes);
  const chunks = text ? chunkText(text) : [];
  if (!claimed) await st.put(path, file.bytes, KIND_MIME[det.kind]);
  let stored;
  try {
    stored = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${viewer.id} FOR UPDATE`;
      const prior = await tx.libraryDoc.findUnique({ where: { id } });
      if (prior) return result(prior, true);
      await checkSpace(viewer.id, file.bytes.length, tx);
      const doc = await tx.libraryDoc.create({ data: { id, ownerId: viewer.id, title: meta.title, fileName: safeFileName(file.name), mime: KIND_MIME[det.kind], sizeBytes: file.bytes.length, storagePath: path, subject: meta.subject ?? null, tags: meta.tags, status: chunks.length ? "READY" : "UPLOADED", textChars: text?.length ?? null } });
      if (chunks.length) await tx.libraryChunk.createMany({ data: chunks.map((text, idx) => ({ docId: id, idx, text })) });
      return result(doc);
    });
  } catch (e) {
    if (!claimed) await st.remove(path).catch(() => {});
    throw e;
  }
  if (stored.duplicate && !claimed) await st.remove(path);
  if (!stored.duplicate) await audit(viewer.id, "library.upload", { id, size: file.bytes.length }).catch(() => {});
  return stored;
}

export async function uploadDoc(viewer: Viewer, file: { name: string; bytes: Uint8Array }, meta: z.infer<typeof uploadMeta>) {
  return persistUpload(viewer, file, meta, privatePath(viewer.id, file.name), false);
}

export async function finishUpload(viewer: Viewer, file: UploadInfo, meta: z.infer<typeof uploadMeta>) {
  const existing = await db.libraryDoc.findUnique({ where: { id: contentId(viewer.id, file.hash) } });
  if (existing) return result(existing, true);
  const path = privatePath(viewer.id, file.name);
  await claimLibraryTransfer(viewer.id, path);
  let keep = false;
  try {
    const bytes = await storage().get(path);
    if (bytes.length !== file.size || digest(bytes) !== file.hash) throw new ApiError(409, "Fayl mos kelmadi. Uni qayta tanlang.", "restart_upload");
    const stored = await persistUpload(viewer, { name: file.name, bytes }, meta, path, true);
    keep = !stored.duplicate;
    return stored;
  } finally {
    if (!keep) await storage().remove(path);
  }
}

async function accessible(viewer: Viewer, id: string) {
  const d = await db.libraryDoc.findUnique({ where: { id } });
  if (!d || (d.ownerId !== viewer.id && d.visibility !== "PUBLIC" && !isAdmin(viewer))) throw new ApiError(404, "Hujjat topilmadi.");
  return d;
}

/** Yuklab olish: qisqa muddatli (5 daqiqa) imzolangan havola. Fayl brauzerga to'g'ridan-to'g'ri, ochiq doimiy havolasiz beriladi. */
export async function downloadUrl(viewer: Viewer, id: string) {
  const d = await accessible(viewer, id);
  if (!storage().configured()) throw new ApiError(503, "Fayl saqlash xizmati ulanmagan.", "storage_unconfigured");
  return { url: await storage().signedUrl(d.storagePath, 300), fileName: d.fileName };
}

/** Bitta hujjat kartochkasi (ruxsat tekshiriladi): Telegram bot va boshqa ixcham ko'rinishlar uchun. */
export async function getLibraryDoc(viewer: Viewer, id: string) {
  await accessible(viewer, id);
  const d = await db.libraryDoc.findUniqueOrThrow({ where: { id }, include: { favorites: { where: { userId: viewer.id }, select: { userId: true } } } });
  return view(d, viewer.id);
}

export async function toggleFavorite(viewer: Viewer, id: string) {
  await accessible(viewer, id);
  const key = { userId_docId: { userId: viewer.id, docId: id } };
  if (await db.libraryFavorite.findUnique({ where: key })) { await db.libraryFavorite.delete({ where: key }); return { favorite: false }; }
  await db.libraryFavorite.create({ data: { userId: viewer.id, docId: id } });
  return { favorite: true };
}

export async function deleteDoc(viewer: Viewer, id: string) {
  const d = await db.libraryDoc.findUnique({ where: { id } });
  if (!d || (d.ownerId !== viewer.id && !isAdmin(viewer))) throw new ApiError(404, "Hujjat topilmadi.");
  if (storage().configured()) await storage().remove(d.storagePath).catch((e) => { if (!(e instanceof ApiError) || !/404/.test(e.message)) throw e; });
  await db.libraryDoc.delete({ where: { id } });
  await audit(viewer.id, "library.delete", { id });
  return { ok: true as const };
}

/** Egasi hujjatini ommaviy qilishni so'raydi: adminlar tasdiqlamaguncha shaxsiy qoladi. */
export async function requestPublic(viewer: Viewer, id: string) {
  const d = await db.libraryDoc.findFirst({ where: { id, ownerId: viewer.id } });
  if (!d) throw new ApiError(404, "Hujjat topilmadi.");
  if (d.visibility !== "PRIVATE") throw new ApiError(409, d.visibility === "PUBLIC" ? "Hujjat allaqachon ommaviy." : "So'rov allaqachon yuborilgan.");
  await db.libraryDoc.update({ where: { id }, data: { visibility: "PUBLIC_PENDING" } });
  const admins = await db.userRole.findMany({ where: { role: { in: ["ADMIN", "SUPERADMIN"] } }, select: { userId: true }, distinct: ["userId"] });
  await Promise.all(admins.map((a) => notify(a.userId, { kind: "library", title: "Hujjat ommaviy qilish uchun yuborildi", text: d.title, href: "/admin/kutubxona" })));
  return { ok: true as const };
}

export async function adminLibrary(status?: string) {
  const rows = await db.libraryDoc.findMany({ where: status ? { visibility: status } : {}, orderBy: { createdAt: "desc" }, take: 200, include: { owner: { select: { name: true, email: true } } } });
  return { docs: rows.map((d) => ({ ...view(d, ""), fileName:d.fileName, owner: d.owner.name ?? d.owner.email ?? "—" })) };
}
export async function reviewLibrary(adminId: string, id: string, action: "approve" | "reject") {
  const d = await db.libraryDoc.findUnique({ where: { id } });
  if (!d) throw new ApiError(404, "Hujjat topilmadi.");
  if (d.visibility !== "PUBLIC_PENDING") throw new ApiError(409, "Hujjat tekshiruvda emas.");
  await db.libraryDoc.update({ where: { id }, data: { visibility: action === "approve" ? "PUBLIC" : "PRIVATE" } });
  await audit(adminId, `admin.library_${action}`, { id });
  await notify(d.ownerId, { kind: "library", title: action === "approve" ? "Hujjat ommaviy qilindi" : "Hujjat ommaviy qilinmadi", text: d.title, href: "/bilimxona" });
  return { ok: true as const };
}

/**
 * Hujjat ichidan savolga javob. Avval hujjatdan mos parchalar topiladi; AI ulangan bo'lsa FAQAT shu parchalarga tayanib javob yozadi.
 * AI ulanmagan yoki parcha topilmasa, javob to'qilmaydi: topilgan parchalar (manba) ko'rsatiladi yoki "topilmadi" deyiladi.
 */
export async function askDoc(viewer: Viewer, id: string, question: string) {
  const d = await accessible(viewer, id);
  if (d.status !== "READY") throw new ApiError(409, "Bu hujjat matni hali indekslanmagan (hozircha faqat TXT va DOCX). Savol berib bo'lmaydi.", "not_indexed");
  const chunks = await db.libraryChunk.findMany({ where: { docId: id }, orderBy: { idx: "asc" }, select: { idx: true, text: true } });
  const hits = keywordRetriever.retrieve(question, chunks, 4);
  const sources = hits.map((h, i) => ({ n: i + 1, idx: h.idx, text: h.text.slice(0, 600), score: h.score }));
  if (!hits.length) return { answer: null as string | null, grounded: false, sources, note: "Hujjatda bu savolga mos joy topilmadi. Savolni boshqacha so'zlar bilan yozib ko'ring." };
  if (!aiAvailable().any) return { answer: null, grounded: false, sources, note: "AI ulanmagan: hujjatdan topilgan mos parchalar ko'rsatildi." };
  const { system, user } = buildGroundedPrompt(question, hits);
  const r = await runAnyAi({ userId: viewer.id, feature: "chat", messages: [{ role: "user", content: user }], system, maxTokens: 900, promptVersion: "docqa@1", knowledge: false /* hujjat ichidan javob: manba faqat hujjat; shaxsiy hujjat matni bilim qidiruviga ketmaydi */ });
  return { answer: r.text, grounded: true, sources, note: null as string | null };
}

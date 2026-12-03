import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { ApiError } from "./auth";
import { LIBRARY_FILE_BYTES } from "../lib/library-limits";
import { KIND_MIME } from "./librarylogic";

/**
 * Fayl saqlash xizmati (BILIMXONA). Hozirgi amalga oshirish: Supabase Storage (REST), shaxsiy (private) bucket.
 * Kerakli muhit o'zgaruvchilari: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (faqat serverda; brauzerga hech qachon berilmaydi).
 * Brauzer faqat shaxsiy vaqtinchalik obyekt uchun imzo oladi.
 */
export interface StorageService {
  configured(): boolean;
  put(path: string, bytes: Uint8Array, mime: string): Promise<void>;
  get(path: string): Promise<Buffer>;
  signedUrl(path: string, seconds: number): Promise<string>;
  remove(path: string): Promise<void>;
}

const bucket = () => process.env.SUPABASE_STORAGE_BUCKET || "library";
const base = () => (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const headers = (extra: Record<string, string> = {}) => ({ authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, apikey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", ...extra });
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const fail = (what: string, status: number) => new ApiError(502, `Fayl saqlash xizmati xato berdi (${what}, ${status}).`);

let bucketReady = false;
async function ensureBucket() {
  if (bucketReady) return;
  const res = await fetch(`${base()}/storage/v1/bucket`, { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ id: bucket(), name: bucket(), public: false }), signal: AbortSignal.timeout(20_000) });
  // 200: yaratildi; 400/409: allaqachon bor.
  if (!res.ok && res.status !== 400 && res.status !== 409) throw fail("bucket", res.status);
  bucketReady = true;
}

const supabase: StorageService = {
  configured: () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
  async put(path, bytes, mime) {
    await ensureBucket();
    const res = await fetch(`${base()}/storage/v1/object/${bucket()}/${enc(path)}`, { method: "POST", headers: headers({ "content-type": mime, "x-upsert": "false" }), body: bytes as BodyInit, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw fail("yuklash", res.status);
  },
  async get(path) {
    const res = await fetch(`${base()}/storage/v1/object/${bucket()}/${enc(path)}`, { headers: headers(), signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw fail("o'qish", res.status);
    return Buffer.from(await res.arrayBuffer());
  },
  async signedUrl(path, seconds) {
    const res = await fetch(`${base()}/storage/v1/object/sign/${bucket()}/${enc(path)}`, { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ expiresIn: seconds }), signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw fail("havola", res.status);
    const d = (await res.json()) as { signedURL?: string };
    if (!d.signedURL) throw fail("havola", 0);
    return `${base()}/storage/v1${d.signedURL.startsWith("/") ? "" : "/"}${d.signedURL}`;
  },
  async remove(path) {
    const res = await fetch(`${base()}/storage/v1/object/${bucket()}`, { method: "DELETE", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ prefixes: [path] }), signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw fail("o'chirish", res.status);
  },
};

const inboxBucket = () => bucket() + "-incoming";
const inboxPath = (userId: string) => `u/${userId}/upload`;
export async function beginLibraryTransfer(userId: string) {
  if (localDir()) return { local: true as const };
  if (!supabase.configured()) throw new ApiError(503, "Saqlash xizmati ulanmagan.");
  const name = inboxBucket();
  let info = await fetch(`${base()}/storage/v1/bucket/${name}`, { headers: headers(), cache: "no-store" });
  if (!info.ok) {
    await fetch(`${base()}/storage/v1/bucket`, { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ id: name, name, public: false, file_size_limit: LIBRARY_FILE_BYTES, allowed_mime_types: Object.values(KIND_MIME) }) });
    info = await fetch(`${base()}/storage/v1/bucket/${name}`, { headers: headers(), cache: "no-store" });
  }
  if (!info.ok) throw fail("yuklash papkasi", info.status);
  const config = await info.json();
  const expectedTypes = Object.values(KIND_MIME).sort().join(",");
  if (config.public !== false || Number(config.file_size_limit) !== LIBRARY_FILE_BYTES || config.allowed_mime_types?.sort().join(",") !== expectedTypes) throw new ApiError(503, "Vaqtinchalik papkaning turi, hajmi yoki maxfiylik sozlamasi mos emas.");
  const path = inboxPath(userId);
  const res = await fetch(`${base()}/storage/v1/object/upload/sign/${name}/${enc(path)}`, { method: "POST", headers: headers({ "content-type": "application/json", "x-upsert": "true" }), body: "{}" });
  if (!res.ok) throw fail("imzo", res.status);
  const { url } = await res.json();
  const token = new URL(url, base()).searchParams.get("token");
  if (!token) throw fail("imzo", 0);
  return { local: false as const, token, bucket: name, path, endpoint: base() + "/storage/v1/upload/resumable/sign" };
}

/** Claim a private, size-limited upload before validating its immutable bytes. */
export async function claimLibraryTransfer(userId: string, destination: string) {
  await ensureBucket();
  const res = await fetch(`${base()}/storage/v1/object/move`, { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ bucketId: inboxBucket(), sourceKey: inboxPath(userId), destinationBucket: bucket(), destinationKey: destination }) });
  if (!res.ok) throw new ApiError(409, "Yuklangan fayl topilmadi. Faylni qayta tanlang.", "restart_upload");
}

/**
 * Faqat mahalliy ishlab chiqish va E2E uchun: STORAGE_LOCAL_DIR berilsa, fayllar diskda saqlanadi (Supabase kerak emas).
 * Production'da (NODE_ENV=production) hech qachon yoqilmaydi.
 */
const localDir = () => (process.env.NODE_ENV !== "production" ? process.env.STORAGE_LOCAL_DIR || undefined : undefined);
export const usesLocalStorage = () => Boolean(localDir());
const localPath = (p: string) => {
  const root = resolve(localDir()!);
  const full = resolve(root, ...p.split("/"));
  if (!full.startsWith(root + sep)) throw new ApiError(400, "Noto'g'ri fayl yo'li.");
  return full;
};
const local: StorageService = {
  configured: () => Boolean(localDir()),
  async put(path, bytes) { const f = localPath(path); await mkdir(dirname(f), { recursive: true }); await writeFile(f, bytes); },
  async get(path) { try { return await readFile(localPath(path)); } catch { throw fail("o'qish", 404); } },
  async signedUrl() { throw new ApiError(501, "Mahalliy saqlashda faylni brauzerda ko'rsatib bo'lmaydi."); },
  async remove(path) { await rm(localPath(path), { force: true }); },
};

let override: StorageService | null = null;
const pick = (): StorageService => override ?? (localDir() ? local : supabase);
export const storage = (): StorageService => pick();
/** Testlar uchun almashtirish. */
export const setStorage = (s: StorageService | null) => { override = s; };
export const storageConfigured = () => pick().configured();

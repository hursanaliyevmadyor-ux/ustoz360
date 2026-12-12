import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";

/**
 * USTOZ MARKET, Materiallar: sotuvchi yuklagan fayllarni tekshirish (toza funksiyalar: bazaga va omborga tegmaydi, testlanadi).
 *
 * Nima tekshiriladi: kengaytma, haqiqiy tarkib (fayl imzosi), hajm; OOXML (DOCX/PPTX/XLSX) ichida makros, ActiveX, bajariladigan dastur,
 * parol bilan shifrlangan yoki xavfli yo'lli yozuv, tashqi manbadan yuklanadigan shablon/rasm/obyekt; PDF ichida skript va ilova (faol tarkib).
 * Bu oddiy tekshiruv: haqiqiy antivirus EMAS (docs/MARKET.md, ochiq masala). Shubhali, lekin ruxsat etilgan narsalar `warnings` va `links` da
 * qaytariladi: admin moderatsiyada ularni ko'radi. PDF dagi yashirin (siqilgan obyekt oqimidagi) tarkib ko'rinmasligi mumkin.
 */
export type ProductFormat = "pdf" | "docx" | "pptx" | "xlsx";
/** Hujjat rollari (tarkibi `inspectProductFile` bilan tekshiriladi). Muqova rasmi alohida: coverimage.ts. */
export type DocRole = "MAIN" | "PREVIEW";
export type FileRole = DocRole | "COVER";
export const MAIN_FORMATS: readonly ProductFormat[] = ["pdf", "docx", "pptx", "xlsx"];
export const FORMAT_MIME: Record<ProductFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const MB = 1024 * 1024;
/** Server orqali yuklash chegarasi (hosting so'rov hajmi ~4,5 MB). Kattaroq fayl uchun to'g'ridan-to'g'ri yuklash keyingi bosqichda. */
export const PROXY_MAX_BYTES = 4 * MB;
/** Sozlamadagi `maxFileMb` va server orqali yuklash chegarasidan kichigi (bayt). */
export const effectiveMaxBytes = (maxFileMb: number) => Math.min(Math.max(1, Math.floor(maxFileMb) || 1), PROXY_MAX_BYTES / MB) * MB;

export const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export type FileInspection =
  | { ok: true; format: ProductFormat; mime: string; pageCount: number | null; warnings: string[]; links: string[] }
  | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export const extOf = (name: string) => /\.([A-Za-z0-9]+)$/.exec(name)?.[1].toLowerCase() ?? null;

// ---------- ZIP (OOXML konteyneri): kutubxonasiz, markaziy katalog bo'yicha ----------
type ZipEntry = { name: string; method: number; csize: number; usize: number; flags: number; offset: number };
const MAX_ENTRIES = 5000;
const MAX_UNPACKED = 200 * MB; // zip-bomba himoyasi: ochilgandagi umumiy hajm

/** Markaziy katalogdan yozuvlar. Buzilgan, ZIP64 yoki g'alati tuzilma bo'lsa null. */
export function zipEntries(buf: Buffer): ZipEntry[] | null {
  if (buf.length < 22) return null;
  let eocd = -1;
  for (let i = buf.length - 22, min = Math.max(0, buf.length - 65_557); i >= min; i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOff = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOff === 0xffffffff || count > MAX_ENTRIES || cdOff + cdSize > eocd) return null;
  const out: ZipEntry[] = [];
  let p = cdOff;
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) return null;
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    if (p + 46 + nlen + elen + clen > buf.length) return null;
    out.push({
      name: buf.subarray(p + 46, p + 46 + nlen).toString("utf8"), flags: buf.readUInt16LE(p + 8), method: buf.readUInt16LE(p + 10),
      csize: buf.readUInt32LE(p + 20), usize: buf.readUInt32LE(p + 24), offset: buf.readUInt32LE(p + 42),
    });
    p += 46 + nlen + elen + clen;
  }
  return out;
}

/** Bitta yozuv mazmuni (saqlangan yoki deflate). Shifrlangan, katta yoki buzilgan bo'lsa null. */
function readEntry(buf: Buffer, e: ZipEntry, maxOut: number): Buffer | null {
  if (e.flags & 1 || e.usize > maxOut) return null;
  if (e.offset + 30 > buf.length || buf.readUInt32LE(e.offset) !== 0x04034b50) return null;
  const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
  if (start + e.csize > buf.length) return null;
  const raw = buf.subarray(start, start + e.csize);
  try { return e.method === 0 ? Buffer.from(raw) : e.method === 8 ? inflateRawSync(raw, { maxOutputLength: maxOut }) : null; } catch { return null; }
}

// ---------- OOXML ----------
const REQUIRED_PART: Record<Exclude<ProductFormat, "pdf">, string> = { docx: "word/document.xml", pptx: "ppt/presentation.xml", xlsx: "xl/workbook.xml" };
const MACRO_PART = /(^|\/)(vbaProject\.bin|vbaProjectSignature\.bin|vbaData\.xml)$/i;
const ACTIVEX_PART = /(^|\/)activeX\//i;
const EXECUTABLE = /\.(exe|dll|bat|cmd|com|scr|vbs|vbe|jse?|wsf|ps1|msi|lnk|hta|jar|cpl|reg)$/i;
const OLE_PART = /(^|\/)embeddings\/[^/]+\.bin$/i;
const UNSAFE_NAME = /(^|\/)\.\.(\/|$)|^\/|\\|^[A-Za-z]:/;

const attr = (tag: string, name: string) => { const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag); return m ? (m[1] ?? m[2]) : undefined; };

/** Havoladan faqat manzil (domen): admin spam va chetga yo'naltirishni ko'rishi uchun. */
function hostOf(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol === "mailto:") return "mailto";
    return /^https?:$/.test(u.protocol) && u.hostname ? u.hostname.toLowerCase() : null;
  } catch { return null; }
}
const uniqueHosts = (urls: string[]) => Array.from(new Set(urls.map(hostOf).filter((h): h is string => !!h))).slice(0, 15);

function inspectOoxml(format: Exclude<ProductFormat, "pdf">, buf: Buffer): FileInspection {
  const label = format.toUpperCase();
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) return fail(`Fayl haqiqiy ${label} emas.`);
  const entries = zipEntries(buf);
  if (!entries) return fail("Fayl buzilgan (arxiv tuzilmasi noto'g'ri).");

  let unpacked = 0;
  for (const e of entries) {
    if (UNSAFE_NAME.test(e.name)) return fail("Fayl ichida xavfli yo'l bor.");
    if (e.flags & 1) return fail("Parol bilan shifrlangan fayl qabul qilinmaydi.");
    unpacked += e.usize;
    if (unpacked > MAX_UNPACKED) return fail("Fayl ochilganda juda katta bo'lib ketadi.");
    if (MACRO_PART.test(e.name)) return fail("Makrosli fayl qabul qilinmaydi: makrosiz saqlab, qayta yuklang.");
    if (ACTIVEX_PART.test(e.name)) return fail("ActiveX elementli fayl qabul qilinmaydi.");
    if (EXECUTABLE.test(e.name)) return fail("Fayl ichida bajariladigan dastur bor: bunday fayl qabul qilinmaydi.");
  }
  const byName = new Map(entries.map((e) => [e.name, e]));
  const ctEntry = byName.get("[Content_Types].xml");
  if (!ctEntry || !byName.has(REQUIRED_PART[format])) return fail(`Fayl haqiqiy ${label} emas.`);
  const ct = readEntry(buf, ctEntry, MB);
  if (!ct) return fail("Fayl buzilgan yoki qo'llab-quvvatlanmaydigan siqish usulida.");
  if (/macroEnabled/i.test(ct.toString("utf8"))) return fail("Makrosli fayl qabul qilinmaydi: makrosiz saqlab, qayta yuklang.");

  // Aloqa fayllari (.rels): faqat oddiy havola (hyperlink) tashqariga ishora qilishi mumkin.
  const rels = entries.filter((e) => e.name.toLowerCase().endsWith(".rels"));
  if (rels.length > 400) return fail("Fayl tuzilmasi g'alati (aloqa fayllari juda ko'p).");
  const urls: string[] = [];
  for (const r of rels) {
    const x = readEntry(buf, r, 2 * MB);
    if (!x) return fail("Fayl buzilgan yoki qo'llab-quvvatlanmaydigan siqish usulida.");
    for (const m of x.toString("utf8").matchAll(/<Relationship\b[^>]*>/gi)) {
      const tag = m[0];
      if (!/TargetMode\s*=\s*["']External["']/i.test(tag)) continue;
      if (/\/hyperlink$/i.test(attr(tag, "Type") ?? "")) urls.push(attr(tag, "Target") ?? "");
      else return fail("Fayl tashqi manbadan ma'lumot yuklaydi (tashqi shablon, rasm yoki obyekt): bunday fayl qabul qilinmaydi.");
    }
  }

  const warnings: string[] = [];
  const ole = entries.filter((e) => OLE_PART.test(e.name)).length;
  if (ole) warnings.push(`Faylda ${ole} ta ko'milgan OLE obyekti bor (masalan, eski tenglama muharriri): ochishdan oldin tekshiring.`);
  if (urls.length) warnings.push(`Faylda ${urls.length} ta tashqi havola bor.`);
  const slides = entries.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name)).length;
  return { ok: true, format, mime: FORMAT_MIME[format], pageCount: format === "pptx" && slides > 0 ? slides : null, warnings, links: uniqueHosts(urls) };
}

// ---------- PDF ----------
function inspectPdf(buf: Buffer): FileInspection {
  if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") return fail("Fayl haqiqiy PDF emas.");
  if (!buf.subarray(Math.max(0, buf.length - 2048)).toString("latin1").includes("%%EOF")) return fail("PDF fayl to'liq emas yoki buzilgan.");
  const text = buf.toString("latin1");
  // Nomning ustidan harf/raqam kelmasligi shart (masalan, /JavaScript, lekin /JavaScriptXYZ emas). Qisqa "/JS" ataylab tekshirilmaydi:
  // siqilgan oqim ichida tasodifan uchrab, to'g'ri faylni rad etardi; skript baribir /S /JavaScript harakat turi bilan ishlaydi.
  if (/\/(JavaScript|Launch|EmbeddedFiles?|RichMedia)(?![A-Za-z0-9])/.test(text)) return fail("PDF ichida skript yoki ilova (faol tarkib) bor: bunday fayl qabul qilinmaydi.");

  // Sahifalar soni: faqat sahifalar daraxti ildizi oddiy (siqilmagan) obyektda ko'rinsa; aks holda noma'lum (null), taxmin qilinmaydi.
  let pages: number | null = null;
  for (const m of text.matchAll(/<<[^<>]*?\/Type\s*\/Pages(?![A-Za-z])[^<>]*?>>/g)) {
    const c = /\/Count\s+(\d+)/.exec(m[0]);
    if (c) pages = Math.max(pages ?? 0, Number(c[1]));
  }
  const links = Array.from(text.matchAll(/\/URI\s*\(([^)\\]{1,300})\)/g), (m) => m[1]);
  return { ok: true, format: "pdf", mime: FORMAT_MIME.pdf, pageCount: pages && pages >= 1 && pages <= 5000 ? pages : null, warnings: links.length ? [`Faylda ${links.length} ta tashqi havola bor.`] : [], links: uniqueHosts(links) };
}

/**
 * Yuklangan faylni tekshiradi. role=PREVIEW (ochiq namuna) faqat PDF bo'lishi mumkin. `maxBytes` — ruxsat etilgan hajm (effectiveMaxBytes).
 * Fayl nomi/turiga ishonilmaydi: haqiqiy tarkib (imzo va ichki tuzilma) kengaytmaga mos kelishi shart.
 */
export function inspectProductFile(role: DocRole, name: string, bytes: Uint8Array, maxBytes: number): FileInspection {
  const ext = extOf(name);
  const allowed: readonly string[] = role === "PREVIEW" ? ["pdf"] : MAIN_FORMATS;
  if (!ext || !allowed.includes(ext)) return fail(role === "PREVIEW" ? "Namuna faqat PDF bo'lishi kerak." : "Faqat PDF, DOCX, PPTX yoki XLSX fayl yuklash mumkin.");
  if (bytes.length === 0) return fail("Fayl bo'sh.");
  if (bytes.length > maxBytes) return fail(`Fayl ${Math.floor(maxBytes / MB)} MB dan oshmasin.`);
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try { return ext === "pdf" ? inspectPdf(buf) : inspectOoxml(ext as Exclude<ProductFormat, "pdf">, buf); } catch { return fail("Fayl tekshirilmadi: buzilgan bo'lishi mumkin."); }
}

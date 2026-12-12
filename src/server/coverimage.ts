/**
 * USTOZ MARKET, Materiallar: muqova rasmini tekshirish (toza funksiya: bazaga va omborga tegmaydi, testlanadi).
 *
 * Faqat JPG va PNG. Kengaytmaga emas, fayl ichidagi belgiga (imzo) va tuzilmaga qaraladi; rasm o'lchami faylning o'zidan o'qiladi
 * (rasm dekodlanmaydi). Bu haqiqiy antivirus EMAS: rasm oddiy `<img>` orqali ko'rsatiladi (skript ishlamaydi), shuning uchun
 * SVG, GIF, WebP va boshqa turlar ataylab qabul qilinmaydi.
 */
export type CoverCheck = { ok: true; ext: "jpg" | "png"; mime: string; width: number; height: number } | { ok: false; error: string };

export const COVER_MAX_BYTES = 2 * 1024 * 1024;
export const COVER_MIN_SIDE = 200;
export const COVER_MAX_SIDE = 6000;
const COVER_MAX_PIXELS = 25_000_000;
const MIME = { jpg: "image/jpeg", png: "image/png" } as const;

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** JPEG: birinchi SOF belgisidan o'lcham. Buzilgan tuzilma yoki SOF'dan oldin ma'lumot boshlansa null. */
function jpegSize(b: Buffer): { width: number; height: number } | null {
  let p = 2;
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff) return null;
    const m = b[p + 1];
    if (m === 0xff) { p++; continue; } // to'ldirish baytlari
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; } // uzunliksiz belgilar
    if (m === 0xd9 || m === 0xda) return null; // SOF uchramasdan tugadi
    const len = b.readUInt16BE(p + 2);
    if (len < 2 || p + 2 + len > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (len < 8) return null;
      return { height: b.readUInt16BE(p + 5), width: b.readUInt16BE(p + 7) };
    }
    p += 2 + len;
  }
  return null;
}

/** PNG: IHDR (o'lcham) birinchi bo'lak bo'lishi va fayl IEND bilan tugashi shart. */
function pngSize(b: Buffer): { width: number; height: number } | null {
  if (b.length < 33 || b.readUInt32BE(8) !== 13 || b.toString("latin1", 12, 16) !== "IHDR") return null;
  if (b.toString("latin1", b.length - 8, b.length - 4) !== "IEND") return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

export function inspectCover(name: string, bytes: Uint8Array, maxBytes: number = COVER_MAX_BYTES): CoverCheck {
  const raw = /\.([A-Za-z0-9]+)$/.exec(name)?.[1].toLowerCase();
  const ext = raw === "jpg" || raw === "jpeg" ? "jpg" : raw === "png" ? "png" : null;
  if (!ext) return fail("Muqova faqat JPG yoki PNG rasm bo'lishi kerak.");
  if (bytes.length === 0) return fail("Fayl bo'sh.");
  if (bytes.length > maxBytes) return fail(`Muqova rasmi ${Math.floor(maxBytes / 1048576)} MB dan oshmasin.`);
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const isJpg = buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length >= 8 && PNG_SIG.every((x, i) => buf[i] === x);
  const real = isJpg ? "jpg" : isPng ? "png" : null;
  if (!real) return fail("Fayl haqiqiy JPG yoki PNG rasm emas.");
  if (real !== ext) return fail(`Fayl kengaytmasi (.${raw}) ichidagi rasm turiga mos emas.`);
  if (real === "jpg" && !buf.subarray(Math.max(0, buf.length - 64)).includes(Buffer.from([0xff, 0xd9]))) return fail("Rasm to'liq emas yoki buzilgan.");
  const size = real === "jpg" ? jpegSize(buf) : pngSize(buf);
  if (!size) return fail("Rasm to'liq emas yoki buzilgan.");
  const { width, height } = size;
  if (width < COVER_MIN_SIDE || height < COVER_MIN_SIDE) return fail(`Rasm juda kichik: har tomoni kamida ${COVER_MIN_SIDE} piksel bo'lsin.`);
  if (width > COVER_MAX_SIDE || height > COVER_MAX_SIDE || width * height > COVER_MAX_PIXELS) return fail(`Rasm juda katta: har tomoni ${COVER_MAX_SIDE} pikseldan oshmasin.`);
  return { ok: true, ext: real, mime: MIME[real], width, height };
}

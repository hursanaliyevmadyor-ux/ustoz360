import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { receiptFile } from "@/server/materialorders";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/**
 * Chek fayli (faqat admin). Rasm sahifada ko'rinadi (inline), PDF yuklab olinadi. Tur yuklash paytida fayl ichidagi belgidan aniqlangan,
 * nosniff va CSP sandbox bilan: fayl bizning manzildan skript ishga tushira olmaydi.
 */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    await requireAdmin();
    const f = await receiptFile((await params).id);
    const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    return new Response(new Uint8Array(f.bytes), {
      headers: {
        "content-type": f.mime, "content-length": String(f.bytes.length),
        "content-disposition": `${f.mime.startsWith("image/") ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  } catch (e) {
    return handle(async () => { throw e; }); // xatoni umumiy usulda JSON ko'rinishiga keltiradi
  }
}

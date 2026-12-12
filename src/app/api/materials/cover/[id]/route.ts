import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { coverBytes } from "@/server/materialshop";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

/**
 * Muqova rasmi baytlari; `id` — material id'si. Faqat tizimga kirgan foydalanuvchiga va faqat sahifani ko'ra oladigan material uchun
 * (ochiq bo'lmagan materialning rasmini begona ko'rmaydi). Tur yuklashda tekshirilgan (JPG/PNG), `nosniff` bilan beriladi.
 */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const f = await coverBytes(await requireUser(), (await params).id.slice(0, 60));
    return new Response(new Uint8Array(f.bytes), {
      headers: {
        "content-type": f.mime, "content-length": String(f.bytes.length),
        "content-disposition": "inline",
        "cache-control": "private, max-age=300", "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  } catch (e) {
    return handle(async () => { throw e; });
  }
}

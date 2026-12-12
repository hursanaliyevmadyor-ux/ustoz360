import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { previewBytes } from "@/server/materialshop";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/**
 * Ochiq namuna (PDF) baytlari; `id` — material id'si. Faqat tizimga kirgan foydalanuvchiga va faqat sahifani ko'ra oladigan material uchun.
 * Namuna brauzerda ochiladi (inline): fayl tuzilmasi yuklashda tekshirilgan (skript, ishga tushirish, ichki fayl yo'q), `nosniff` bilan beriladi.
 */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const f = await previewBytes(await requireUser(), (await params).id.slice(0, 60));
    return new Response(new Uint8Array(f.bytes), {
      headers: {
        "content-type": f.mime, "content-length": String(f.bytes.length),
        "content-disposition": 'inline; filename="namuna.pdf"',
        "cache-control": "private, no-store", "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    return handle(async () => { throw e; }); // xatoni umumiy usulda JSON ko'rinishiga keltiradi
  }
}

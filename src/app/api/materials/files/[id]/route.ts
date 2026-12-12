import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { productFileBytes } from "@/server/materialproducts";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** Fayl baytlari: materialning egasi, admin yoki to'lagan xaridor (qoida productFileBytes da). Brauzerda ochilmaydi, yuklab olinadi (sotuvchi fayli bizning manzildan ishga tushmasin). */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const f = await productFileBytes(await requireUser(), (await params).id);
    const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    return new Response(new Uint8Array(f.bytes), {
      headers: {
        "content-type": f.mime, "content-length": String(f.bytes.length),
        "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        "cache-control": "private, no-store", "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    return handle(async () => { throw e; }); // xatoni umumiy usulda JSON ko'rinishiga keltiradi
  }
}

import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { adminProduct, reviewProduct } from "@/server/materialproducts";
import { productReviewInput } from "@/server/productlogic";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** GET: to'liq ko'rinish (fayllar, takror fayllar, tekshiruv ogohlantirishlari). PATCH: approve (narx bilan), changes/reject/suspend (sabab shart), restore. */
export const GET = (_req: Request, { params }: Ctx) => handle(async () => { await requireAdmin(); return adminProduct((await params).id); });
export const PATCH = (req: Request, { params }: Ctx) => handle(async () => { const a = await requireAdmin(); return reviewProduct(a.id, (await params).id, productReviewInput.parse(await req.json())); });

import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { deleteProduct, sellerProduct, updateProduct } from "@/server/materialproducts";
import { productInput } from "@/server/productlogic";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** GET: material (fayllari va yuborishdan oldingi talablar bilan). PUT: tahrirlash (faqat qoralama va «o'zgartirish so'ralgan»). DELETE: o'chirish. */
export const GET = (_req: Request, { params }: Ctx) => handle(async () => sellerProduct((await requireUser()).id, (await params).id));
export const PUT = (req: Request, { params }: Ctx) => handle(async () => { const u = await requireUser(); return updateProduct(u.id, (await params).id, productInput.parse(await req.json())); });
export const DELETE = (_req: Request, { params }: Ctx) => handle(async () => deleteProduct((await requireUser()).id, (await params).id));

import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { createProduct, sellerProducts } from "@/server/materialproducts";
import { productInput } from "@/server/productlogic";
export const dynamic = "force-dynamic";

/** GET: mening materiallarim. POST: yangi material (qoralama). */
export const GET = () => handle(async () => sellerProducts((await requireUser()).id));
export const POST = (req: Request) => handle(async () => { const u = await requireUser(); return createProduct(u.id, productInput.parse(await req.json())); });

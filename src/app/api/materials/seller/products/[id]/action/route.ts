import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { productAction } from "@/server/materialproducts";
import { productActionInput } from "@/server/productlogic";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Sotuvchi amali: submit (tekshiruvga yuborish), withdraw (qaytarib olish), publish (sotuvga chiqarish), unpublish (sotuvdan olish), reopen (tahrirlash uchun ochish). */
export const POST = (req: Request, { params }: Ctx) => handle(async () => { const u = await requireUser(); return productAction(u.id, (await params).id, productActionInput.parse(await req.json()).action); });

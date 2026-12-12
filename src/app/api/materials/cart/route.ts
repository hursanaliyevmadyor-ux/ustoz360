import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { quoteCart } from "@/server/materialshop";
import { cartInput } from "@/server/shoplogic";
export const dynamic = "force-dynamic";

/** Savatchani tekshirish: brauzerdagi id'lar bo'yicha holat, narx va jami serverdan. Hech narsa saqlanmaydi (o'qish). */
export const POST = (req: Request) => handle(async () => { const u = await requireUser(); return quoteCart(u, cartInput.parse(await req.json()).ids); });

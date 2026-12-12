import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { createMaterialOrder, myOrders } from "@/server/materialorders";
import { createOrderInput } from "@/server/orderlogic";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** GET: mening buyurtmalarim. POST: savatchadan buyurtma ({ ids, key, expectedTotalUzs }); narx va mavjudlik serverda tekshiriladi, `key` takror so'rovdan saqlaydi. */
export const GET = () => handle(async () => myOrders((await requireUser()).id));
export const POST = (req: Request) => handle(async () => {
  const u = await requireUser();
  return createMaterialOrder(u.id, createOrderInput.parse(await req.json().catch(() => ({}))));
});

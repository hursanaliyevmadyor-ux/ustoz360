import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { cancelMyOrder } from "@/server/materialorders";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

/** To'lanmagan buyurtmani bekor qilish. Chek tekshiruvda bo'lsa bekor qilib bo'lmaydi: uni administrator hal qiladi. */
export const POST = (_req: Request, { params }: Ctx) => handle(async () => cancelMyOrder((await requireUser()).id, (await params).id));

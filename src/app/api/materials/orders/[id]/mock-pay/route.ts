import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { mockPayOrder } from "@/server/materialorders";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

/**
 * Soxta to'lov: FAQAT ishlab chiqish va test muhitida (NODE_ENV development/test). Ishlab chiqarishda (production) bu yo'l 404 beradi
 * va hech narsa qilmaydi. Haqiqiy pul o'tmaydi: u faqat butun jarayonni sinash uchun.
 */
export const POST = (_req: Request, { params }: Ctx) => handle(async () => mockPayOrder((await requireUser()).id, (await params).id));

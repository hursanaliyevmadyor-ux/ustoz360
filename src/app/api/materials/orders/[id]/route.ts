import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { myOrder } from "@/server/materialorders";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

/** Bitta buyurtma (faqat o'ziniki): holat, to'lov ko'rsatmasi, cheklar, to'langan bo'lsa yuklab olish. */
export const GET = (_req: Request, { params }: Ctx) => handle(async () => myOrder((await requireUser()).id, (await params).id));

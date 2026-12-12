import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { applicationReviewInput } from "@/server/materiallogic";
import { reviewApplication } from "@/server/materials";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Admin qarori: start (tekshiruvga olish), approve, reject (sabab shart), suspend (sabab shart), restore. */
export const PATCH = (req: Request, { params }: Ctx) => handle(async () => { const a = await requireAdmin(); return reviewApplication(a.id, (await params).id, applicationReviewInput.parse(await req.json())); });

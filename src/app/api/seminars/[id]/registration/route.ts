import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { registerSeminar } from "@/server/seminars";
type Ctx = { params: Promise<{ id: string }> };
export const POST = (_req: Request, {params}: Ctx) => handle(async () => registerSeminar((await params).id, (await requireUser()).id, false));
export const DELETE = (_req: Request, {params}: Ctx) => handle(async () => registerSeminar((await params).id, (await requireUser()).id, true));

import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { cancelPayout } from "@/server/payouts";
export const dynamic = "force-dynamic";

/** DELETE: kutilayotgan so'rovni bekor qilish. */
export const DELETE = (_req: Request, ctx: { params: Promise<{ id: string }> }) => handle(async () => cancelPayout((await requireUser()).id, (await ctx.params).id));
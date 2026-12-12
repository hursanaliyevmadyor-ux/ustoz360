import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { decidePayout } from "@/server/payouts";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** PATCH { action: "pay", reference? } | { action: "reject", reason }. */
export const PATCH = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(async () => decidePayout((await requireAdmin()).id, (await ctx.params).id, await req.json().catch(() => ({}))));
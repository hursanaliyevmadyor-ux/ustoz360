import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { payoutOverview, requestPayout } from "@/server/payouts";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET: balans va so'rovlarim. POST: pul chiqarish so'rovi { amountUzs, destination }. */
export const GET = () => handle(async () => payoutOverview((await requireUser()).id));
export const POST = (req: Request) => handle(async () => requestPayout((await requireUser()).id, await req.json().catch(() => ({}))));
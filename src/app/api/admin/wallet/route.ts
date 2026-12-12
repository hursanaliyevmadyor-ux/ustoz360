import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { adminWallet, grantCoins } from "@/server/wallet";
export const dynamic = "force-dynamic";
/** GET: sozlama va so'nggi yozuvlar. POST: UC berish { email, amountUc, note }. */
export const GET = () => handle(async () => { await requireAdmin(); return adminWallet(); });
export const POST = (req: Request) => handle(async () => grantCoins((await requireAdmin()).id, await req.json().catch(() => ({}))));
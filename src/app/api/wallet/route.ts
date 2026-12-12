import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { walletOverview } from "@/server/wallet";
export const dynamic = "force-dynamic";
/** GET: mening UC balansim, xizmat narxlari va tarixim. */
export const GET = () => handle(async () => walletOverview((await requireUser()).id));
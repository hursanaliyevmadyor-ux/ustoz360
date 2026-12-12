import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { adminPayouts } from "@/server/payouts";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Pul chiqarish so'rovlari: ?filter=open (standart) | all, ?page=. */
export const GET = (req: Request) => handle(async () => {
  await requireAdmin();
  const sp = new URL(req.url).searchParams;
  return adminPayouts(sp.get("filter") === "all" ? "all" : "open", Number(sp.get("page")) || 1);
});
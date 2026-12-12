import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { adminOrders } from "@/server/materialorders";
import { adminOrderFilter } from "@/server/orderlogic";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Materiallar buyurtmalari: ?filter=attention (chek kutayotgan, standart) | paid | all, ?page=. */
export const GET = (req: Request) => handle(async () => {
  await requireAdmin();
  const sp = new URL(req.url).searchParams;
  return adminOrders(adminOrderFilter(sp.get("filter")), Number(sp.get("page")) || 1);
});

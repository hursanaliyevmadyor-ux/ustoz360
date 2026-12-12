import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { adminProducts } from "@/server/materialproducts";
export const dynamic = "force-dynamic";

/** Moderatsiya ro'yxati: ?status=REVIEW|CHANGES|APPROVED|ON_SALE|REJECTED|SUSPENDED (bo'sh = qoralamadan boshqa hammasi), ?page=. */
export const GET = (req: Request) => handle(async () => {
  await requireAdmin();
  const sp = new URL(req.url).searchParams;
  return adminProducts(sp.get("status") || undefined, Number(sp.get("page")) || 1);
});

import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { decideOrder } from "@/server/materialorders";
import { receiptDecisionInput } from "@/server/orderlogic";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** PATCH { action: "approve" } yoki { action: "reject", reason }: chekni tasdiqlash (material ochiladi) yoki rad etish (sabab xaridorga ko'rinadi). */
export const PATCH = (req: Request, { params }: Ctx) => handle(async () => {
  const a = await requireAdmin();
  return decideOrder(a.id, (await params).id, receiptDecisionInput.parse(await req.json().catch(() => ({}))));
});

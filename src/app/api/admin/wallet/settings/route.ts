import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { getSetting, setSetting } from "@/server/settings";
export const dynamic = "force-dynamic";
const price = z.number().int().min(1).max(100_000).nullable();
const patch = z.object({ enabled: z.boolean().optional(), prices: z.object({ ai_lesson: price, exam_sim: price, diagnostics: price, darsyor: price }).partial().optional() });
/** PUT: hamyonni yoqish/o'chirish va xizmat narxlari (null = xizmat yopiq). Faqat yuborilgan maydonlar o'zgaradi. */
export const PUT = (req: Request) => handle(async () => {
  const a = await requireAdmin(); const p = patch.parse(await req.json()); const cur = await getSetting("wallet");
  return setSetting("wallet", { enabled: p.enabled ?? cur.enabled, prices: { ...cur.prices, ...(p.prices ?? {}) } }, a.id);
});
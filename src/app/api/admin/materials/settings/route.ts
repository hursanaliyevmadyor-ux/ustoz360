import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { materialsSettings } from "@/server/materials";
import { setSetting } from "@/server/settings";
export const dynamic = "force-dynamic";

/** Materiallar sozlamalari: bo'limni yoqish/o'chirish (standart: o'chiq) va sotuvchiga pul chiqarish (standart: yopiq, eng kam summa). Faqat yuborilgan maydonlar o'zgaradi. */
const patch = z.object({ enabled: z.boolean().optional(), payoutsEnabled: z.boolean().optional(), minPayoutUzs: z.number().int().min(1).max(1_000_000_000).optional() });
export const GET = () => handle(async () => { await requireAdmin(); return materialsSettings(); });
export const PUT = (req: Request) => handle(async () => {
  const a = await requireAdmin();
  const p = patch.parse(await req.json());
  return setSetting("materials", { ...(await materialsSettings()), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) }, a.id);
});
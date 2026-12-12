import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { materialsSettings, setMaterialsEnabled } from "@/server/materials";
export const dynamic = "force-dynamic";

/** Materiallar bo'limini yoqish/o'chirish (standart: o'chiq). Komissiya va boshqa sozlamalar keyingi bosqichlarda. */
export const GET = () => handle(async () => { await requireAdmin(); return materialsSettings(); });
export const PUT = (req: Request) => handle(async () => { const a = await requireAdmin(); const { enabled } = z.object({ enabled: z.boolean() }).parse(await req.json()); return setMaterialsEnabled(a.id, enabled); });

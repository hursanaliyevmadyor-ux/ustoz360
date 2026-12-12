import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { adminApplications } from "@/server/materials";
export const dynamic = "force-dynamic";

export const GET = (req: Request) => handle(async () => { await requireAdmin(); return adminApplications(new URL(req.url).searchParams.get("status") || undefined); });

import { requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { confirmAttendance, seminarParticipants } from "@/server/seminars";
import { z } from "zod";
type Ctx = { params: Promise<{ id: string }> };
export const GET = (_req: Request, {params}: Ctx) => handle(async () => { await requireAdmin(); return seminarParticipants((await params).id); });
export const POST = (req: Request, {params}: Ctx) => handle(async () => {
  await requireAdmin();
  const {userId} = z.object({userId:z.string().min(1).max(100)}).parse(await req.json());
  return confirmAttendance((await params).id, userId);
});

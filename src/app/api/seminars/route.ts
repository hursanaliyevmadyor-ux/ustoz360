import { requireUser } from "@/server/auth";
import { seminarList } from "@/server/seminars";
import { handle } from "@/server/http";
export const dynamic = "force-dynamic";

/** Hamma ko'radigan seminarlar ro'yxati (faqat faol va tugamaganlari). */
export const GET = () => handle(async () => seminarList((await requireUser()).id));

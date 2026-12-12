import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { sellerEarnings } from "@/server/sellerearnings";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** GET: mening hisoblangan daromadim (faqat tasdiqlangan sotuvchi, faqat o'z materiallari). */
export const GET = () => handle(async () => sellerEarnings((await requireUser()).id));

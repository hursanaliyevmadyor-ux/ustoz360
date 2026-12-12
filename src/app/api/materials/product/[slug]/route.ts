import { currentUser } from "@/server/auth";
import { handle } from "@/server/http";
import { productPage } from "@/server/materialshop";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ slug: string }> };

/** Mahsulot sahifasi ma'lumoti. Ochiq (sotuvdagi) material hammaga, mehmonga ham; ochiq bo'lmasa faqat egasi va admin (qolganlarga 404). */
export const GET = (_req: Request, { params }: Ctx) => handle(async () => productPage((await params).slug.slice(0, 160), await currentUser()));

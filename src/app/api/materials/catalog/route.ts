import { handle } from "@/server/http";
import { catalogQueryInput } from "@/server/materiallogic";
import { catalog } from "@/server/materials";
export const dynamic = "force-dynamic";

/** Ochiq katalog: qidiruv va filtrlar so'rov parametrlarida. Faqat sotuvdagi materiallar. */
export const GET = (req: Request) => handle(async () => catalog(catalogQueryInput.parse(Object.fromEntries(new URL(req.url).searchParams))));

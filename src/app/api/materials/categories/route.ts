import { handle } from "@/server/http";
import { categoryTree } from "@/server/materials";
export const dynamic = "force-dynamic";

/** Ochiq: faol kategoriyalar va kichik kategoriyalar. */
export const GET = () => handle(async () => ({ categories: await categoryTree() }));

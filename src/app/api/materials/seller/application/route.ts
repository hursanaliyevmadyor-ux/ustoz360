import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { sellerApplicationInput } from "@/server/materiallogic";
import { myApplication, saveApplication, submitApplication } from "@/server/materials";
export const dynamic = "force-dynamic";

/** GET: mening arizam. PUT: qoralamani saqlash. POST: tekshiruvga yuborish. */
export const GET = () => handle(async () => myApplication((await requireUser()).id));
export const PUT = (req: Request) => handle(async () => { const u = await requireUser(); return saveApplication(u.id, sellerApplicationInput.parse(await req.json())); });
export const POST = () => handle(async () => submitApplication((await requireUser()).id));

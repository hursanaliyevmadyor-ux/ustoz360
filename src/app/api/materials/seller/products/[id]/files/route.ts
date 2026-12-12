import { ApiError, requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { addProductFile, removeOptionalFile } from "@/server/materialproducts";
import { PROXY_MAX_BYTES } from "@/server/productfile";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** multipart/form-data: role (MAIN | PREVIEW | COVER), file. Fayl serverda tekshiriladi (tur, tarkib, hajm) va yopiq omborga yoziladi. */
export const POST = (req: Request, { params }: Ctx) => handle(async () => {
  const u = await requireUser();
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > PROXY_MAX_BYTES + 300_000) throw new ApiError(413, "Fayl juda katta.");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const role = form?.get("role");
  if (!form || !(file instanceof File)) throw new ApiError(400, "Fayl tanlanmagan.");
  if (role !== "MAIN" && role !== "PREVIEW" && role !== "COVER") throw new ApiError(400, "Fayl turi noto'g'ri.");
  return addProductFile(u.id, (await params).id, role, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
});

/** DELETE: ochiq namunani (standart) yoki `?role=COVER` bilan muqova rasmini olib tashlash. Asosiy fayl olib tashlanmaydi. */
export const DELETE = (req: Request, { params }: Ctx) => handle(async () => {
  const role = new URL(req.url).searchParams.get("role") ?? "PREVIEW";
  if (role !== "PREVIEW" && role !== "COVER") throw new ApiError(400, "Fayl turi noto'g'ri.");
  return removeOptionalFile((await requireUser()).id, (await params).id, role);
});

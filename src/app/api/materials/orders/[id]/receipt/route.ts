import { RECEIPT_MAX_BYTES } from "@/lib/market-orders";
import { ApiError, requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { uploadReceipt } from "@/server/materialorders";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** multipart/form-data: file (JPG, PNG yoki PDF, 4 MB gacha). Fayl serverda tekshiriladi va yopiq omborga yoziladi. */
export const POST = (req: Request, { params }: Ctx) => handle(async () => {
  const u = await requireUser();
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > RECEIPT_MAX_BYTES + 300_000) throw new ApiError(413, "Fayl juda katta.");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof File)) throw new ApiError(400, "Fayl tanlanmagan.");
  return uploadReceipt(u.id, (await params).id, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
});

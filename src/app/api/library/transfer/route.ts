import { z } from "zod";
import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { finishUpload, prepareUpload, uploadMeta } from "@/server/library";
import { LIBRARY_FILE_BYTES } from "@/lib/library-limits";

export const maxDuration = 120;
const input = z.object({
  action: z.enum(["prepare", "finish"]),
  name: z.string().min(1).max(255).regex(/\.(pdf|docx|txt)$/i),
  size: z.number().int().positive().max(LIBRARY_FILE_BYTES),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  meta: uploadMeta,
});
export const POST = (req: Request) => handle(async () => {
  const user = await requireUser();
  const file = input.parse(await req.json().catch(() => null));
  return file.action === "prepare" ? prepareUpload(user, file) : finishUpload(user, file, file.meta);
});

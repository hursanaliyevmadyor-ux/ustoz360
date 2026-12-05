import { ApiError, requireAdmin } from "@/server/auth";
import { handle } from "@/server/http";
import { providerUpdate, readProvider } from "@/server/ai/provider-slots";
import { slotPrefix } from "@/lib/provider-slots";

export const dynamic = "force-dynamic";
const project = "prj_3XY761fs7WmSswuVq5ImzHgY7EDY";
const team = "team_47RZ3YrhqAq2F2A89cTrKSyj";

export const GET = () => handle(async () => {
  await requireAdmin();
  return { slots: Array.from({length: 20}, (_, i) => {
    const p = readProvider(i + 1);
    return { slot: i + 1, model: p?.model ?? "", host: p ? new URL(p.base).hostname : "" };
  }) };
});

export const PUT = (req: Request) => handle(async () => {
  await requireAdmin();
  if (req.headers.get("origin") !== new URL(req.url).origin) throw new ApiError(403, "So‘rov manzili mos emas.");
  const update = providerUpdate.parse(await req.json());
  const token = process.env.AI_ENV_MANAGER_TOKEN;
  if (!token || process.env.VERCEL_ENV !== "production") throw new ApiError(503, "Production uchun AI_ENV_MANAGER_TOKEN sozlanishi kerak.");
  const response = await fetch(`https://api.vercel.com/v10/projects/${project}/env?teamId=${team}&upsert=true`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({ key: slotPrefix(update.slot) + "_CONFIG", value: JSON.stringify(update), target: ["production"], type: "sensitive" }),
  });
  if (!response.ok) throw new ApiError(502, `Vercel sozlamani saqlamadi (${response.status}).`);
  return { saved: true };
});

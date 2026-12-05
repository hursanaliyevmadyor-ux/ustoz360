import { z } from "zod";
import { providerUrls, slotPrefix } from "../../lib/provider-slots";

const connection = z.object({
  base: z.enum(providerUrls),
  model: z.string().trim().min(1).max(200),
  key: z.string().trim().min(1).max(2048),
});
export const providerUpdate = z.discriminatedUnion("enabled", [
  connection.extend({ enabled: z.literal(true), slot: z.number().int().min(1).max(20) }),
  z.object({ enabled: z.literal(false), slot: z.number().int().min(1).max(20) }),
]);

export function readProvider(slot: number, env: Record<string,string | undefined> = process.env) {
  const prefix = slotPrefix(slot);
  const override = env[prefix + "_CONFIG"];
  if (override !== undefined) {
    try {
      const parsed = providerUpdate.safeParse(JSON.parse(override));
      if (!parsed.success || !parsed.data.enabled || parsed.data.slot !== slot) return null;
      const { base, key, model } = parsed.data;
      return { id: "free" + slot, env: prefix, base, key, model };
    } catch { return null; }
  }
  const base = env[prefix + "_BASE_URL"], key = env[prefix + "_API_KEY"];
  if (!base || !key) return null;
  return { id: "free" + slot, env: prefix, base: base.replace(/\/+$/, ""), key, model: env[prefix + "_MODEL"] || "auto" };
}

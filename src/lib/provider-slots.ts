export const providerUrls = [
  "https://openrouter.ai/api/v1",
  "https://generativelanguage.googleapis.com/v1beta/openai",
  "https://api.groq.com/openai/v1",
  "https://api.openai.com/v1",
  "https://api.mistral.ai/v1",
  "https://api.cerebras.ai/v1",
] as const;

export function slotPrefix(slot: number) {
  return slot === 1 ? "FREE_LLM" : "FREE_LLM" + slot;
}

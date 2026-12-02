const defaultModel = "google/gemini-3.1-flash-lite";

export type AiConfig = {
  mode: "mock" | "live";
  model: string;
  apiKey?: string;
  maxSteps: number;
  outputTokens: number;
  inputBytes: number;
  timeoutMs: number;
  invalid: boolean;
};

export function readAiConfig(env: NodeJS.ProcessEnv): AiConfig {
  let invalid =
    env.AI_MODE !== undefined && !["mock", "live"].includes(env.AI_MODE);
  const integer = (
    name: string,
    fallback: number,
    min: number,
    max: number,
  ) => {
    if (env[name] === undefined) return fallback;
    const value = Number(env[name]);
    if (!Number.isInteger(value) || value < min || value > max) {
      invalid = true;
      return fallback;
    }
    return value;
  };

  const mode = env.AI_MODE === "live" ? "live" : "mock";
  const candidate = env.OPENROUTER_MODEL ?? defaultModel;
  const validModel =
    candidate.length <= 120 &&
    /^(?!openrouter\/)[a-z0-9_-]+\/[a-z0-9._-]+$/i.test(candidate);
  const maxSteps = integer("AI_MAX_STEPS", 3, 2, 5);
  const outputTokens = integer("AI_MAX_OUTPUT_TOKENS", 1200, 300, 2400);
  const inputBytes = integer("AI_MAX_INPUT_BYTES", 49152, 8192, 131072);
  const timeoutMs = integer("AI_TIMEOUT_MS", 20000, 1000, 25000);
  return {
    mode,
    model: validModel ? candidate : defaultModel,
    apiKey:
      mode === "live" ? env.OPENROUTER_API_KEY?.trim() || undefined : undefined,
    maxSteps,
    outputTokens,
    inputBytes,
    timeoutMs,
    invalid:
      invalid ||
      (mode === "live" &&
        (!validModel || env.NODE_TLS_REJECT_UNAUTHORIZED === "0")),
  };
}

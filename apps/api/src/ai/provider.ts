import {
  createOpenRouter,
  type OpenRouterProvider,
} from "@openrouter/ai-sdk-provider";
import type { AiConfig } from "./config.js";
import type { AiMetrics } from "@seo-auditor/shared";
import { AiFailure } from "./failure.js";

const endpoint = "https://openrouter.ai/api/v1/chat/completions";

export function createProvider(
  config: AiConfig,
  metrics: AiMetrics,
  signal: AbortSignal,
  transport: typeof fetch = fetch,
): {
  model: ReturnType<OpenRouterProvider["chat"]>;
  maxOutputTokens: number;
  failed: Promise<AiFailure>;
  signal: AbortSignal;
} {
  if (!config.apiKey) throw new AiFailure("AI_CONFIGURATION");
  const maxOutputTokens = Math.floor(config.outputTokens / config.maxSteps);
  let bytes = 0;
  const controller = new AbortController();
  const requestSignal = AbortSignal.any([signal, controller.signal]);
  let terminalError: AiFailure | undefined;
  let reportFailure!: (error: AiFailure) => void;
  const failed = new Promise<AiFailure>((resolve) => {
    reportFailure = resolve;
  });
  function stop(error: AiFailure): never {
    terminalError = error;
    reportFailure(error);
    controller.abort();
    throw error;
  }

  const router = createOpenRouter({
    apiKey: config.apiKey,
    baseURL: "https://openrouter.ai/api/v1",
    fetch: async (input, init) => {
      if (terminalError) throw terminalError;
      requestSignal.throwIfAborted();
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (
        url !== endpoint ||
        init?.method !== "POST" ||
        typeof init.body !== "string"
      ) {
        stop(new AiFailure("AI_PROVIDER_FAILURE"));
      }
      const size = Buffer.byteLength(init.body);
      const { max_tokens: outputLimit } = JSON.parse(init.body) as {
        max_tokens?: number;
      };
      if (
        metrics.modelCalls >= config.maxSteps ||
        bytes + size > config.inputBytes ||
        typeof outputLimit !== "number" ||
        !Number.isInteger(outputLimit) ||
        outputLimit < 1 ||
        outputLimit > maxOutputTokens
      ) {
        stop(new AiFailure("AI_LIMIT"));
      }
      bytes += size;
      metrics.modelCalls++;
      let response: Response;
      try {
        response = await transport(input, {
          ...init,
          redirect: "error",
          signal: init.signal
            ? AbortSignal.any([requestSignal, init.signal])
            : requestSignal,
        });
      } catch {
        requestSignal.throwIfAborted();
        return stop(new AiFailure("AI_PROVIDER_FAILURE"));
      }
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        stop(new AiFailure("AI_PROVIDER_FAILURE"));
      }
      return response;
    },
  });

  return {
    model: router.chat(config.model, {
      usage: { include: true },
      extraBody: {
        provider: { require_parameters: true, allow_fallbacks: false },
      },
    }),
    maxOutputTokens,
    failed,
    signal: requestSignal,
  };
}

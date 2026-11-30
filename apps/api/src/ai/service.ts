import type {
  AiErrorCode,
  AiMetrics,
  AiResult,
  ExtractedPage,
  SeoFinding,
} from "@seo-auditor/shared";
import { readAiConfig, type AiConfig } from "./config.js";
import {
  createAuditScope,
  eligibleActions,
  validateRecommendations,
  type AuditScope,
} from "./evidence.js";
import { AiFailure } from "./failure.js";

export type AiRunner = (input: {
  config: AiConfig;
  eligible: ReturnType<typeof eligibleActions>;
  scope: AuditScope;
  signal: AbortSignal;
  metrics: AiMetrics;
}) => Promise<unknown>;

const mockRunner: AiRunner = async ({ scope, eligible }) => {
  scope.read("inspectFindings");
  return {
    proposals: eligible
      .slice(0, 5)
      .map(({ actionId, findingId }) => ({ actionId, findingId })),
  };
};

const liveRunner: AiRunner = async (input) => {
  const { createMastraRunner } = await import("./agent.js");
  return createMastraRunner()(input);
};

const messages: Record<AiErrorCode, string> = {
  AI_CONFIGURATION:
    "AI configuration is invalid. Check the server’s AI mode, limits, model, and live API key.",
  AI_TIMEOUT:
    "AI analysis timed out. Deterministic findings are still available.",
  AI_LIMIT:
    "AI analysis reached a configured execution limit. Deterministic findings are still available.",
  AI_PROVIDER_FAILURE:
    "The AI provider could not complete the analysis. Deterministic findings are still available.",
  AI_INVALID_OUTPUT:
    "The AI returned invalid or unsupported recommendations. Deterministic findings are still available.",
};

export function createRecommendationService(
  config = readAiConfig({}),
  runner?: AiRunner,
) {
  return async (
    page: ExtractedPage,
    findings: SeoFinding[],
  ): Promise<AiResult> => {
    const start = performance.now();
    const metrics: AiMetrics = {
      model: config.mode === "live" ? config.model : null,
      modelCalls: 0,
      toolCalls: 0,
      latencyMs: 0,
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
    };
    const scope = createAuditScope(page, findings, config.maxSteps * 3);
    const snapshot = () => ({
      mode: config.mode,
      metrics: {
        ...metrics,
        toolCalls: scope.calls,
        latencyMs: Math.round(performance.now() - start),
      },
    });
    const failed = (code: AiErrorCode): AiResult => ({
      ...snapshot(),
      status: "failed",
      recommendations: [],
      error: { code, message: messages[code] },
    });

    if (config.invalid || (config.mode === "live" && !config.apiKey))
      return failed("AI_CONFIGURATION");
    const eligible = eligibleActions(page, findings);
    if (!eligible.length)
      return { ...snapshot(), status: "skipped", recommendations: [] };

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new AiFailure("AI_TIMEOUT"));
        controller.abort();
      }, config.timeoutMs);
    });

    try {
      const execute =
        runner ?? (config.mode === "mock" ? mockRunner : liveRunner);
      const output = await Promise.race([
        execute({
          config,
          eligible,
          scope,
          signal: controller.signal,
          metrics,
        }),
        deadline,
      ]);
      if (scope.exceeded) return failed("AI_LIMIT");
      const recommendations = validateRecommendations(
        output,
        eligible,
        scope.observed,
        findings,
      );
      if (!scope.observed.size || !recommendations)
        return failed("AI_INVALID_OUTPUT");
      return { ...snapshot(), status: "completed", recommendations };
    } catch (error) {
      return failed(
        error instanceof AiFailure ? error.code : "AI_PROVIDER_FAILURE",
      );
    } finally {
      clearTimeout(timer);
    }
  };
}

export type Recommend = ReturnType<typeof createRecommendationService>;

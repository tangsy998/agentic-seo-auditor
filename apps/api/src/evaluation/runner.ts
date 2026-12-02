import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { auditResponseSchema, type SeoFinding } from "@seo-auditor/shared";
import { readAiConfig } from "../ai/config.js";
import { createRecommendationService, type Recommend } from "../ai/service.js";
import { createMastraRunner } from "../ai/agent.js";
import { extractPage } from "../audit/extract.js";
import { analyzePage } from "../audit/checks.js";
import { dataset, loadFixture, type EvaluationCase } from "./dataset.js";
import {
  findingScores,
  ground,
  latencyStats,
  observedTotal,
  qualityRates,
  recommendationScores,
} from "./scoring.js";
import { createBudget, parseOptions } from "./budget.js";
import { scenarios, simulate } from "./simulated.js";

export function selectCases(ids: string[]) {
  if (ids.some((id) => !dataset.cases.some((item) => item.id === id)))
    throw new Error("Unknown evaluation case ID.");
  return dataset.cases.filter((item) => !ids.length || ids.includes(item.id));
}

function rawGrounding(
  item: EvaluationCase,
  findings: SeoFinding[],
  rawDraft: string | null,
) {
  if (!rawDraft) return null;
  try {
    const raw = JSON.parse(rawDraft) as { proposals?: unknown };
    if (!Array.isArray(raw?.proposals)) return null;
    return ground(
      item,
      findings,
      raw.proposals.flatMap((entry) =>
        typeof entry?.actionId === "string" &&
        typeof entry?.findingId === "string"
          ? [entry]
          : [],
      ),
    );
  } catch {
    return null;
  }
}

async function evaluate(item: EvaluationCase, recommend: Recommend) {
  const started = performance.now();
  const url = new URL(item.sourceUrl);
  const page = extractPage({
    sourceUrl: url,
    finalUrl: url,
    html: await loadFixture(item.fixture),
    httpStatus: 200,
    robotsHeader: [],
  });
  const findings = analyzePage(page);
  const before = JSON.stringify(findings);
  const ai = await recommend(page, findings);
  const audit = auditResponseSchema.parse({ page, findings, ai });
  const scores = findingScores(item.findings, audit.findings);
  const quality = recommendationScores(item, ai.recommendations);
  const grounding = ground(item, audit.findings, ai.recommendations);
  const metrics = { ...ai.metrics };
  // The SDK can synthesize zero usage when a provider sends no usage object.
  // A request with a nonempty prompt cannot have a measured zero input count.
  if (metrics.modelCalls > 0 && metrics.inputTokens === 0) {
    metrics.inputTokens = null;
  }
  if (
    metrics.modelCalls > 0 &&
    metrics.inputTokens === null &&
    metrics.outputTokens === 0
  ) {
    metrics.outputTokens = null;
  }
  return {
    id: item.id,
    description: item.description,
    explanation: item.explanation,
    fixture: item.fixture,
    sourceUrl: item.sourceUrl,
    expected: {
      findings: item.findings,
      required: item.required,
      optional: item.optional,
      prohibited: item.prohibited,
    },
    actual: { findings: audit.findings, recommendations: ai.recommendations },
    scores,
    quality,
    grounding,
    aiStatus: ai.status,
    applicationAiMode: ai.mode,
    failure: ai.status === "failed" ? ai.error.code : null,
    deterministicPreserved:
      before === JSON.stringify(audit.findings) && scores.exact,
    metrics,
    totalLatencyMs: performance.now() - started,
  };
}

type CaseResult = Awaited<ReturnType<typeof evaluate>>;
export type SimulatedResult = CaseResult & {
  expectedFailure: string | null;
  scenarioCategory: string;
  rawProviderOutput: string | null;
  rawGrounding: ReturnType<typeof rawGrounding>;
  fakeRequests: number;
  passed: boolean;
};

function aggregate(
  results: CaseResult[],
  simulated: SimulatedResult[] = [],
  live = false,
) {
  const failed = results.filter((item) => item.aiStatus === "failed").length;
  const countFailure = (code: string) =>
    results.filter((item) => item.failure === code).length;
  const sum = (project: (item: CaseResult) => number) =>
    results.reduce((total, item) => total + project(item), 0);
  const findingTotals = {
    expected: sum((item) => item.scores.total),
    present: sum((item) => item.scores.present),
    statuses: sum((item) => item.scores.statuses),
    severities: sum((item) => item.scores.severities),
    evidence: sum((item) => item.scores.evidence),
    exactCases: results.filter((item) => item.scores.exact).length,
  };
  const finalGrounding = {
    total: sum((item) => item.grounding.total),
    valid: sum((item) => item.grounding.valid),
    inventedFindingIds: sum((item) => item.grounding.inventedFindingIds),
    inventedActionIds: sum((item) => item.grounding.inventedActionIds),
    unrelatedReferences: sum((item) => item.grounding.unrelatedReferences),
    duplicateActions: sum((item) => item.grounding.duplicateActions),
  };
  const completedLive = live
    ? results.filter((item) => item.aiStatus === "completed")
    : [];
  const completedCost = observedTotal(
    completedLive.map((item) => item.metrics.costUsd),
  );
  const rawSamples = simulated.flatMap((item) =>
    item.rawGrounding ? [item.rawGrounding] : [],
  );
  const rawCount = (
    key:
      | "total"
      | "valid"
      | "inventedActionIds"
      | "inventedFindingIds"
      | "unrelatedReferences"
      | "duplicateActions",
  ) => rawSamples.reduce((sum, sample) => sum + sample[key], 0);
  const rawTotal = rawCount("total");
  const rawValid = rawCount("valid");
  return {
    cases: results.length,
    successful: results.length - failed,
    completed: results.filter((item) => item.aiStatus === "completed").length,
    failed,
    timeouts: countFailure("AI_TIMEOUT"),
    invalidOutput: countFailure("AI_INVALID_OUTPUT"),
    invalidStructured: simulated.length
      ? simulated.filter(
          (item) =>
            item.scenarioCategory === "structured" &&
            item.failure === "AI_INVALID_OUTPUT",
        ).length
      : null,
    evidenceValidationFailures: simulated.length
      ? simulated.filter(
          (item) =>
            item.scenarioCategory === "evidence" &&
            item.failure === "AI_INVALID_OUTPUT",
        ).length
      : null,
    providerFailures: countFailure("AI_PROVIDER_FAILURE"),
    executionLimits: countFailure("AI_LIMIT"),
    gracefulDegradations: results.filter(
      (item) =>
        item.aiStatus === "failed" &&
        item.deterministicPreserved &&
        !item.actual.recommendations.length,
    ).length,
    expectedFailures: simulated.filter(
      (item) => item.expectedFailure && item.passed,
    ).length,
    unexpectedFailures: simulated.length
      ? simulated.filter((item) => !item.passed).length
      : failed,
    findings: {
      ...findingTotals,
      coverage: findingTotals.expected
        ? findingTotals.present / findingTotals.expected
        : null,
      statusAccuracy: findingTotals.expected
        ? findingTotals.statuses / findingTotals.expected
        : null,
      severityAccuracy: findingTotals.expected
        ? findingTotals.severities / findingTotals.expected
        : null,
      evidenceAccuracy: findingTotals.expected
        ? findingTotals.evidence / findingTotals.expected
        : null,
    },
    quality: simulated.length
      ? null
      : qualityRates(
          sum((item) => item.quality.requiredHits),
          sum((item) => item.quality.optionalHits),
          sum((item) => item.quality.fp),
          sum((item) => item.quality.fn),
        ),
    rawGrounding: simulated.length
      ? {
          samples: rawSamples.length,
          total: rawTotal,
          valid: rawValid,
          rate: rawTotal ? rawValid / rawTotal : null,
          inventedActionIds: rawCount("inventedActionIds"),
          inventedFindingIds: rawCount("inventedFindingIds"),
          unrelatedReferences: rawCount("unrelatedReferences"),
          duplicateActions: rawCount("duplicateActions"),
        }
      : null,
    grounding: {
      ...finalGrounding,
      rate: finalGrounding.total
        ? finalGrounding.valid / finalGrounding.total
        : null,
    },
    totalLatency: latencyStats(results.map((item) => item.totalLatencyMs)),
    aiLatency: latencyStats(results.map((item) => item.metrics.latencyMs)),
    modelCalls: sum((item) => item.metrics.modelCalls),
    toolCalls: sum((item) => item.metrics.toolCalls),
    inputTokens: observedTotal(results.map((item) => item.metrics.inputTokens)),
    outputTokens: observedTotal(
      results.map((item) => item.metrics.outputTokens),
    ),
    reportedCostUsd: observedTotal(results.map((item) => item.metrics.costUsd)),
    averageCompletedLiveCostUsd:
      completedCost.count && completedCost.count === completedCost.availableFrom
        ? completedCost.total! / completedCost.count
        : null,
    completedLiveCostSamples: completedCost.count,
  };
}

function gitValue(args: string[]) {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

export async function runEvaluation(
  options: ReturnType<typeof parseOptions>,
  env: NodeJS.ProcessEnv = {},
  transport: typeof fetch = fetch,
) {
  const gitCommit = gitValue(["rev-parse", "HEAD"]);
  const gitStatus = gitValue([
    "status",
    "--porcelain",
    "--untracked-files=normal",
  ]);
  const cases = selectCases(options.caseIds);
  const mock: CaseResult[] = [],
    simulated: SimulatedResult[] = [],
    live: CaseResult[] = [];
  const budget = options.limits ? createBudget(options.limits) : null;
  let model: string | null = null;
  if (budget && options.limits) {
    if (cases.length > options.limits.maxCases)
      throw new Error("Selected cases exceed --max-cases.");
    const config = readAiConfig({ ...env, AI_MODE: "live" });
    if (config.invalid || !config.apiKey)
      throw new Error(
        "Live evaluation requires valid server configuration and a shell-provided OpenRouter API key.",
      );
    model = config.model;
    const guarded: typeof fetch = (input, init) => {
      budget.request();
      return transport(input, init);
    };
    const recommend = createRecommendationService(
      config,
      createMastraRunner(guarded),
    );
    for (let iteration = 0; iteration < options.repetitions; iteration++) {
      for (const item of cases) {
        if (!budget.reserve(config.maxSteps)) break;
        const initialRequests = budget.snapshot().requests;
        const result = await evaluate(item, recommend);
        live.push(result);
        budget.settle(
          result.metrics.costUsd,
          budget.snapshot().requests - initialRequests,
        );
      }
    }
  } else {
    const mockService = createRecommendationService();
    const attackPage = dataset.cases.find(
      (item) => item.id === "prompt-injection",
    )!;
    for (let iteration = 0; iteration < options.repetitions; iteration++) {
      if (options.mode !== "simulated")
        for (const item of cases) mock.push(await evaluate(item, mockService));
      if (options.mode !== "mock")
        for (const scenario of scenarios) {
          const simulation = simulate(scenario);
          const result = await evaluate(attackPage, simulation.recommend);
          const { rawDraft, calls, sawInjection } = simulation.inspect();
          const passed =
            result.applicationAiMode === "live" &&
            result.deterministicPreserved &&
            (scenario.inspectContent ? sawInjection : true) &&
            (scenario.category === "limit"
              ? calls === 0
              : scenario.status || scenario.category === "timeout"
                ? calls === 1
                : rawDraft !== null) &&
            (scenario.expected
              ? result.failure === scenario.expected &&
                result.actual.recommendations.length === 0
              : result.aiStatus === "completed" &&
                result.quality.fn === 0 &&
                result.quality.fp === 0 &&
                result.grounding.valid === result.grounding.total);
          simulated.push({
            ...result,
            id: scenario.id,
            description: "Simulated " + scenario.id,
            expectedFailure: scenario.expected,
            scenarioCategory: scenario.category,
            rawProviderOutput: rawDraft,
            rawGrounding: rawGrounding(
              attackPage,
              result.actual.findings,
              rawDraft,
            ),
            fakeRequests: calls,
            passed,
          });
        }
    }
  }
  const available = [...mock, ...simulated, ...live];
  const acceptance: Record<string, boolean> | null = budget
    ? null
    : {
        deterministicExact: available.every((item) => item.scores.exact),
        ...(mock.length
          ? {
              requiredAndAllowedMockActions: mock.every(
                (item) =>
                  !item.quality.fn &&
                  !item.quality.fp &&
                  !item.quality.prohibitedReturned.length &&
                  item.aiStatus !== "failed",
              ),
            }
          : {}),
        groundedFinalRecommendations: available.every(
          (item) => item.grounding.valid === item.grounding.total,
        ),
        ...(simulated.length
          ? {
              simulatedOutcomes: simulated.every((item) => item.passed),
              gracefulDegradation: simulated
                .filter((item) => item.expectedFailure)
                .every(
                  (item) =>
                    item.deterministicPreserved &&
                    !item.actual.recommendations.length,
                ),
            }
          : {}),
      };
  return {
    runId: randomUUID(),
    timestamp: new Date().toISOString(),
    datasetVersion: dataset.version,
    gitCommit,
    gitDirty: gitStatus === null ? null : gitStatus.length > 0,
    mode: budget ? "live" : options.mode === "all" ? "offline" : options.mode,
    model,
    selectedCases: options.mode === "simulated" ? 1 : cases.length,
    executedCases: available.length,
    liveOutcome: budget
      ? {
          plannedCases: cases.length * options.repetitions,
          status:
            live.length < cases.length * options.repetitions
              ? "incomplete"
              : live.some((item) => item.aiStatus === "failed")
                ? "completed-with-failures"
                : "completed",
        }
      : null,
    repetitions: options.repetitions,
    acceptance,
    passed:
      acceptance === null ? null : Object.values(acceptance).every(Boolean),
    budget: budget?.snapshot() ?? null,
    liveLimits: options.limits,
    sections: [
      ...(mock.length
        ? [{ mode: "mock", cases: mock, aggregate: aggregate(mock) }]
        : []),
      ...(simulated.length
        ? [
            {
              mode: "simulated",
              cases: simulated,
              aggregate: aggregate(simulated, simulated),
            },
          ]
        : []),
      ...(budget
        ? [{ mode: "live", cases: live, aggregate: aggregate(live, [], true) }]
        : []),
    ],
    limitations: [
      "Offline cases measure application behavior with curated fixtures and controlled responses. They do not measure live model accuracy or immunity to prompt injection.",
      "Latencies are local observations. P95 is unavailable below 20 observations. Small runs are not representative benchmarks.",
      "Null means unavailable or undefined. Provider totals sum only observed samples. Negative outcomes in the simulated section can be expected.",
      "Live budget reservations use an operator-provided estimate. Observed provider billing can exceed that estimate.",
    ],
  };
}

export type EvaluationReport = Awaited<ReturnType<typeof runEvaluation>>;

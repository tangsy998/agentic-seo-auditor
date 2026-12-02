import { describe, expect, it, vi } from "vitest";
import { createBudget, parseOptions } from "../src/evaluation/budget.js";
import {
  dataset,
  datasetSchema,
  loadFixture,
} from "../src/evaluation/dataset.js";
import { evaluationExitCode, markdown } from "../src/evaluation/report.js";
import { runEvaluation, selectCases } from "../src/evaluation/runner.js";
import {
  ground,
  latencyStats,
  observedTotal,
  qualityRates,
  recommendationScores,
} from "../src/evaluation/scoring.js";
import type { SeoFinding } from "@seo-auditor/shared";

const liveArgs = [
  "--allow-live",
  "--max-cases",
  "2",
  "--max-requests",
  "6",
  "--max-repetitions",
  "1",
  "--budget-usd",
  "0.006",
  "--estimated-request-usd",
  "0.001",
];

describe("curated evaluation dataset", () => {
  it("validates the dataset and resolves every committed fixture", async () => {
    expect(datasetSchema.parse(dataset).cases).toHaveLength(12);
    expect(
      await Promise.all(dataset.cases.map((item) => loadFixture(item.fixture))),
    ).toEqual(
      Array.from({ length: 12 }, () => expect.stringContaining("<html")),
    );
  });
  it("rejects duplicate IDs and unknown actions or findings", () => {
    const item = selectCases(["title"])[0];
    expect(
      datasetSchema.safeParse({ ...dataset, cases: [item, item] }).success,
    ).toBe(false);
    for (const bad of [{ actionId: "unknown" }, { findingId: "unknown" }]) {
      expect(
        datasetSchema.safeParse({
          ...dataset,
          cases: [{ ...item, required: [{ ...item.required[0], ...bad }] }],
        }).success,
      ).toBe(false);
    }
    expect(
      datasetSchema.safeParse({
        ...dataset,
        cases: [
          {
            ...item,
            findings: item.findings.map((f) => ({ ...f, checkId: "unknown" })),
          },
        ],
      }).success,
    ).toBe(false);
  });
  it("rejects invalid and missing fixture references and unknown filters", async () => {
    await expect(loadFixture("../outside.html")).rejects.toThrow(
      "Invalid evaluation fixture",
    );
    await expect(loadFixture("no-such-fixture.html")).rejects.toThrow(
      "Missing evaluation fixture",
    );
    expect(() => selectCases(["does-not-exist"])).toThrow(
      "Unknown evaluation case",
    );
  });
});

describe("deterministic scoring", () => {
  it("calculates explicit TP, FP, FN, precision, recall and F1", () => {
    const metrics = qualityRates(1, 1, 1, 1);
    expect(metrics).toMatchObject({
      tp: 2,
      fp: 1,
      fn: 1,
      precision: 2 / 3,
      recall: 1 / 2,
    });
    expect(metrics.f1).toBeCloseTo(4 / 7);
  });
  it("accepts either inclusion or omission of optional actions without making them required", () => {
    const item = selectCases(["multiple-issues"])[0];
    expect(recommendationScores(item, item.required)).toMatchObject({
      fn: 0,
      fp: 0,
      tp: 3,
    });
    expect(
      recommendationScores(item, [...item.optional, ...item.required]),
    ).toMatchObject({ fn: 0, fp: 0, tp: 5, precision: 1, recall: 1 });
    expect(
      recommendationScores(item, [
        { actionId: "made-up", findingId: "page-title" },
      ]),
    ).toMatchObject({ fn: 3, fp: 1 });
  });
  it("handles empty and unavailable samples without reporting perfect rates or zeros", () => {
    expect(
      recommendationScores(selectCases(["decorative"])[0], []),
    ).toMatchObject({
      bothEmpty: true,
      tp: 0,
      fp: 0,
      fn: 0,
      precision: null,
      recall: null,
      f1: null,
    });
    expect(observedTotal([null, null])).toEqual({
      count: 0,
      availableFrom: 2,
      total: null,
    });
    expect(observedTotal([0, null])).toEqual({
      count: 1,
      availableFrom: 2,
      total: 0,
    });
    expect(latencyStats([1, 3])).toMatchObject({
      count: 2,
      median: 2,
      mean: 2,
      p95: null,
    });
  });
  it("detects invented action IDs, unrelated or invented evidence, and duplicates independently", () => {
    const item = selectCases(["title"])[0];
    const findings: SeoFinding[] = item.findings.map((finding) => ({
      ...finding,
      description: "Fixture",
    }));
    const good = item.required[0];
    expect(
      ground(item, findings, [
        good,
        good,
        { ...good, findingId: "phantom" },
        { ...good, findingId: "viewport" },
        { actionId: "fake-action", findingId: "page-title" },
      ]),
    ).toEqual({
      total: 5,
      valid: 1,
      duplicateActions: 3,
      inventedFindingIds: 1,
      inventedActionIds: 1,
      unrelatedReferences: 1,
      rate: 0.2,
    });
  });
});

describe("offline runner and reports", () => {
  it("runs mock and simulated scenarios with no outbound requests or credentials", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValue(new Error("External fetch blocked"));
    vi.stubGlobal("fetch", fetch);
    try {
      const output = await runEvaluation(parseOptions([], false), {
        AI_MODE: "live",
      });
      expect(output).toMatchObject({
        mode: "offline",
        passed: true,
        model: null,
      });
      expect(fetch).not.toHaveBeenCalled();
      expect([true, false, null]).toContain(output.gitDirty);
      expect(output.liveOutcome).toBeNull();
      const [mock, simulated] = output.sections;
      expect(mock.aggregate).toMatchObject({
        cases: 12,
        failed: 0,
        modelCalls: 0,
        inputTokens: { total: null },
      });
      expect(simulated.aggregate).toMatchObject({
        cases: 13,
        failed: 12,
        timeouts: 1,
        providerFailures: 3,
        invalidOutput: 7,
        invalidStructured: 4,
        evidenceValidationFailures: 3,
        executionLimits: 1,
        expectedFailures: 12,
        unexpectedFailures: 0,
        gracefulDegradations: 12,
        quality: null,
        inputTokens: { count: 0, total: null },
        outputTokens: { count: 0, total: null },
        reportedCostUsd: { count: 0, total: null },
      });
      expect(JSON.parse(JSON.stringify(output))).toMatchObject({
        datasetVersion: "seo-fixtures-v1",
        runId: expect.any(String),
      });
      const md = markdown(output);
      expect(md).toContain("Simulated provider (offline)");
      expect(md).toContain("Input tokens: N/A (0/12 observed)");
      expect(md).toContain("Expected failure:");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("filters fixture cases and maps acceptance failures to a nonzero exit code", async () => {
    const output = await runEvaluation(
      parseOptions(
        ["--mode", "mock", "--case", "title", "--case", "decorative"],
        false,
      ),
    );
    expect(output.sections[0].cases.map(({ id }) => id)).toEqual([
      "title",
      "decorative",
    ]);
    expect(evaluationExitCode(output.acceptance)).toBe(0);
    expect(
      evaluationExitCode({
        ...output.acceptance,
        groundedFinalRecommendations: false,
      }),
    ).toBe(1);
    expect(evaluationExitCode(null)).toBe(0);
  });
});

describe("live authorization and budget controls", () => {
  it("is offline by default and requires explicit live consent and limits", () => {
    expect(parseOptions([], false).limits).toBeNull();
    expect(() => parseOptions([], true)).toThrow("--allow-live");
    expect(() => parseOptions(["--allow-live"], true)).toThrow("--max-cases");
    expect(() => parseOptions(liveArgs, false)).toThrow("only by eval:live");
    expect(() =>
      parseOptions([...liveArgs, "--repetitions", "2"], true),
    ).toThrow("--max-repetitions");
  });
  it("reserves request and estimated budget headroom before the next audit", () => {
    const limits = parseOptions(liveArgs, true).limits!;
    const byRequests = createBudget({ ...limits, maxRequests: 3 });
    expect(byRequests.reserve(3)).toBe(true);
    byRequests.request();
    expect(byRequests.reserve(3)).toBe(false);
    const byCost = createBudget({ ...limits, budgetUsd: 0.003 });
    expect(byCost.reserve(3)).toBe(true);
    byCost.request();
    expect(byCost.reserve(3)).toBe(false);
    expect(() => byCost.request()).toThrow();
  });
  it("accounts for reported costs and stops on missing costs after a request", () => {
    const limits = parseOptions(liveArgs, true).limits!;
    const observed = createBudget(limits);
    observed.request();
    observed.settle(0.005, 1);
    expect(observed.reserve(3)).toBe(false);
    const unavailable = createBudget(limits);
    unavailable.settle(null, 0);
    expect(unavailable.reserve(3)).toBe(true);
    unavailable.request();
    unavailable.settle(null, 1);
    expect(unavailable.reserve(3)).toBe(false);
    expect(unavailable.snapshot().stopReason).toContain("cost was unavailable");
  });
  it("stops after an unpriced provider failure with an injected transport and no mock fallback", async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { error: { message: "fake credits failure" } },
          { status: 402 },
        ),
      );
    const options = parseOptions(
      [...liveArgs, "--case", "title", "--case", "description"],
      true,
    );
    const output = await runEvaluation(
      options,
      { OPENROUTER_API_KEY: "fake-key-for-offline-test" },
      transport,
    );
    expect(transport).toHaveBeenCalledTimes(1);
    expect(output).toMatchObject({
      mode: "live",
      passed: null,
      liveOutcome: { status: "incomplete", plannedCases: 2 },
      budget: {
        requests: 1,
        stopReason: expect.stringContaining("unavailable"),
      },
    });
    expect(output.sections[0].cases[0]).toMatchObject({
      failure: "AI_PROVIDER_FAILURE",
      deterministicPreserved: true,
      actual: { recommendations: [] },
    });
    expect(markdown(output)).toContain(
      "Live outcome: incomplete (1/2 planned cases)",
    );
  });
});

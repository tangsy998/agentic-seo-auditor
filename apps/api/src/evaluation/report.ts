import type { EvaluationReport, SimulatedResult } from "./runner.js";

const isSimulation = (item: object): item is SimulatedResult =>
  "expectedFailure" in item;

const escape = (value: unknown) =>
  String(value ?? "Unavailable")
    .replace(/\s+/g, " ")
    .replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, "\\$&");
const rate = (value: number | null) =>
  value === null ? "N/A" : (value * 100).toFixed(1) + "%";
const decimal = (value: number | null) =>
  value === null ? "N/A" : value.toFixed(3);

export function evaluationExitCode(acceptance: Record<string, boolean> | null) {
  return acceptance && Object.values(acceptance).some((value) => !value)
    ? 1
    : 0;
}

export function markdown(report: EvaluationReport) {
  const lines = [
    "# SEO pipeline evaluation",
    "",
    `- Run ID: ${report.runId}`,
    `- Timestamp: ${report.timestamp}`,
    `- Dataset: ${escape(report.datasetVersion)}`,
    `- Commit: ${escape(report.gitCommit)}`,
    `- Working tree at start: ${report.gitDirty === null ? "Unavailable" : report.gitDirty ? "Dirty" : "Clean"}`,
    `- Mode: ${escape(report.mode)}`,
    `- Configured live model: ${escape(report.model)}`,
    `- Selected fixture cases: ${report.selectedCases} · Executed cases and scenarios: ${report.executedCases} · Repetitions: ${report.repetitions}`,
    `- Offline acceptance: ${report.passed === null ? "Not evaluated for live runs" : report.passed ? "Passed" : "Failed"}`,
    "",
  ];
  if (report.budget) {
    lines.push(
      `Live requests: ${report.budget.requests}. Estimated spend: ${report.budget.estimatedUsd} USD.`,
      `Stop reason: ${escape(report.budget.stopReason ?? "Completed selected run")}`,
      "",
    );
  }
  if (report.liveOutcome) {
    lines.push(
      `Live outcome: ${report.liveOutcome.status} (${report.executedCases}/${report.liveOutcome.plannedCases} planned cases). Command success means reports were written.`,
      "",
    );
  }
  if (report.acceptance) {
    lines.push(
      "## Offline acceptance criteria",
      ...Object.entries(report.acceptance).map(
        ([name, result]) => `- ${escape(name)}: ${result ? "Pass" : "Fail"}`,
      ),
      "",
    );
  }
  for (const section of report.sections) {
    const a = section.aggregate;
    const quality = a.quality;
    lines.push(
      `## ${section.mode === "mock" ? "Mock selection" : section.mode === "simulated" ? "Simulated provider (offline)" : "Live provider observations"}`,
      "",
      `- Cases: ${a.cases} · Successful: ${a.successful} · AI completed: ${a.completed} · AI failed: ${a.failed}`,
      `- Expected failures: ${a.expectedFailures} · Unexpected failures: ${a.unexpectedFailures} · Graceful degradations: ${a.gracefulDegradations}`,
      `- Timeouts: ${a.timeouts} · Invalid output: ${a.invalidOutput} · Provider failures: ${a.providerFailures} · Execution limits: ${a.executionLimits}`,
      `- Attributed structured failures: ${a.invalidStructured ?? "N/A"} · Attributed evidence failures: ${a.evidenceValidationFailures ?? "N/A"}`,
      `- Findings: ${a.findings.present}/${a.findings.expected} covered · ${rate(a.findings.statusAccuracy)} status · ${rate(a.findings.severityAccuracy)} severity · ${rate(a.findings.evidenceAccuracy)} exact evidence`,
    );
    if (quality) {
      lines.push(
        `- Actions: TP ${quality.tp} · FP ${quality.fp} · FN ${quality.fn} · Precision ${rate(quality.precision)} · Recall ${rate(quality.recall)} · F1 ${rate(quality.f1)} · Required coverage ${rate(quality.requiredCoverage)}`,
      );
    } else
      lines.push(
        "- Controlled error scenarios are evaluated against their expected outcome. Recommendation quality on generated cases is reported separately.",
      );
    if (a.rawGrounding) {
      const raw = a.rawGrounding;
      lines.push(
        `- Raw provider drafts (n=${raw.samples}): ${raw.valid}/${raw.total} grounded · Invented findings ${raw.inventedFindingIds} · Invented actions ${raw.inventedActionIds} · Unrelated ${raw.unrelatedReferences} · Duplicates ${raw.duplicateActions}`,
      );
    }
    lines.push(
      `- Final grounding: ${a.grounding.valid}/${a.grounding.total} (${rate(a.grounding.rate)}) · Invented findings ${a.grounding.inventedFindingIds} · Invented actions ${a.grounding.inventedActionIds} · Unrelated ${a.grounding.unrelatedReferences} · Duplicates ${a.grounding.duplicateActions}`,
      ...(
        [
          ["Total", a.totalLatency],
          ["AI", a.aiLatency],
        ] as const
      ).map(
        ([label, stats]) =>
          `- ${label} latency (ms, n=${stats.count}): mean ${decimal(stats.mean)} · median ${decimal(stats.median)} · min ${decimal(stats.min)} · max ${decimal(stats.max)} · P95 ${decimal(stats.p95)}`,
      ),
      `- Model calls: ${a.modelCalls} · Tool calls: ${a.toolCalls}`,
      ...(
        [
          ["Input tokens", a.inputTokens],
          ["Output tokens", a.outputTokens],
          ["Provider-reported cost (USD)", a.reportedCostUsd],
        ] as const
      ).map(
        ([label, total]) =>
          `- ${label}: ${total.total ?? "N/A"} (${total.count}/${total.availableFrom} observed)`,
      ),
      `- Average cost per completed live audit: ${a.averageCompletedLiveCostUsd ?? "N/A"} USD (n=${a.completedLiveCostSamples})`,
      "",
    );
    for (const item of section.cases) {
      lines.push(
        `### ${escape(item.id)}`,
        "",
        escape(item.description),
        "",
        escape(item.explanation),
        "",
        `- AI status: ${item.aiStatus} · Failure: ${escape(item.failure ?? "none")} · Exact findings: ${item.scores.exact ? "yes" : "no"}`,
        `- Required actions: ${escape(item.expected.required.map((a) => a.actionId + " → " + a.findingId).join(", ") || "none")}`,
        `- Optional actions: ${escape(item.expected.optional.map((a) => a.actionId + " → " + a.findingId).join(", ") || "none")}`,
        `- Prohibited actions: ${escape(item.expected.prohibited.join(", ") || "none")}`,
        `- Final actions: ${escape(item.actual.recommendations.map((a) => a.actionId + " → " + a.findingId).join(", ") || "none")}`,
      );
      if (isSimulation(item)) {
        lines.push(
          `- Expected failure: ${escape(item.expectedFailure ?? "none")} · Outcome: ${item.passed ? "as expected" : "unexpected"} · Fake requests: ${item.fakeRequests}`,
          `- Raw grounding diagnostics: ${escape(item.rawGrounding ? JSON.stringify(item.rawGrounding) : "unavailable")}`,
        );
      }
      lines.push(
        "",
        "| Finding | Expected status, severity and evidence | Actual status, severity and evidence |",
        "| --- | --- | --- |",
        ...item.expected.findings.map((expected) => {
          const actual = item.actual.findings.find(
            (finding) => finding.checkId === expected.checkId,
          );
          const describe = (f: typeof expected) =>
            [
              f.status,
              f.severity,
              ...f.evidence.map((e) => e.label + "=" + (e.value ?? "null")),
            ].join(" · ");
          return `| ${escape(expected.checkId)} | ${escape(describe(expected))} | ${escape(actual ? describe(actual) : "missing")} |`;
        }),
        "",
      );
    }
  }
  lines.push(
    "## Limitations",
    "",
    ...report.limitations.map((item) => "- " + escape(item)),
    "",
  );
  return lines.join("\n");
}

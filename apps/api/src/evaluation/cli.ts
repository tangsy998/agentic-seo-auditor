import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseOptions } from "./budget.js";
import { runEvaluation } from "./runner.js";
import { evaluationExitCode, markdown } from "./report.js";

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const live = command === "live";
  const options = parseOptions(args, live);
  const originalFetch = globalThis.fetch;
  let blockedOutboundAttempts = 0;
  if (!live) {
    globalThis.fetch = async () => {
      blockedOutboundAttempts++;
      throw new Error("Outbound fetch is disabled during offline evaluation.");
    };
  }
  const report = await runEvaluation(options, live ? process.env : {}).finally(
    () => {
      globalThis.fetch = originalFetch;
    },
  );
  if (report.acceptance) {
    const acceptance = {
      ...report.acceptance,
      noExternalFetch: blockedOutboundAttempts === 0,
    };
    Object.assign(report, {
      acceptance,
      passed: Object.values(acceptance).every(Boolean),
      blockedOutboundAttempts,
    });
  }
  await mkdir(options.out, { recursive: true });
  const base = join(options.out, `evaluation-${report.runId}`);
  await Promise.all([
    writeFile(base + ".json", JSON.stringify(report, null, 2) + "\n", {
      flag: "wx",
    }),
    writeFile(base + ".md", markdown(report), { flag: "wx" }),
  ]);
  console.log(`Evaluation ${report.mode} · Dataset ${report.datasetVersion}`);
  for (const { mode, aggregate } of report.sections) {
    console.log(
      `${mode}: ${aggregate.cases} cases, ${aggregate.findings.exactCases} exact findings, ${aggregate.expectedFailures} expected failures, ${aggregate.unexpectedFailures} unexpected execution outcomes.`,
    );
  }
  console.log(`Reports: ${base}.md and ${base}.json`);
  if (report.passed !== null) {
    console.log(`Offline acceptance: ${report.passed ? "PASS" : "FAIL"}`);
    process.exitCode = evaluationExitCode(report.acceptance);
  }
  if (report.budget?.stopReason) console.log(report.budget.stopReason);
  if (report.liveOutcome) {
    console.log(
      `Live outcome: ${report.liveOutcome.status} (${report.executedCases}/${report.liveOutcome.plannedCases} planned cases).`,
    );
  }
}

main().catch((error: unknown) => {
  const safe =
    error instanceof Error && !("code" in error)
      ? error.message
      : "Evaluation could not run. Check the arguments, fixtures, and output directory.";
  console.error(safe);
  process.exitCode = 2;
});

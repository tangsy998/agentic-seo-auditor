import { actionIdSchema, type SeoFinding } from "@seo-auditor/shared";
import type { EvaluationCase } from "./dataset.js";

const ratio = (count: number, total: number) => (total ? count / total : null);

export function findingScores(
  expected: EvaluationCase["findings"],
  actual: SeoFinding[],
) {
  const sorted = (evidence: SeoFinding["evidence"]) =>
    evidence
      .map(({ label, value }) => JSON.stringify([label, value]))
      .sort()
      .join("\n");
  let present = 0,
    statuses = 0,
    severities = 0,
    evidence = 0;
  for (const wanted of expected) {
    const found = actual.find((item) => item.checkId === wanted.checkId);
    if (!found) continue;
    present++;
    if (found.status === wanted.status) statuses++;
    if (found.severity === wanted.severity) severities++;
    if (sorted(found.evidence) === sorted(wanted.evidence)) evidence++;
  }
  const total = expected.length;
  return {
    total,
    present,
    statuses,
    severities,
    evidence,
    actualCount: actual.length,
    coverage: ratio(present, total),
    statusAccuracy: ratio(statuses, total),
    severityAccuracy: ratio(severities, total),
    evidenceAccuracy: ratio(evidence, total),
    exact:
      actual.length === total &&
      total === statuses &&
      total === severities &&
      total === evidence,
  };
}

type Proposal = { actionId: string; findingId: string };

export function ground(
  item: EvaluationCase,
  findings: SeoFinding[],
  proposals: Proposal[],
) {
  const known = new Set<string>(findings.map((finding) => finding.checkId));
  const expected = new Map(
    [...item.required, ...item.optional].map((action) => [
      action.actionId as string,
      action.findingId,
    ]),
  );
  const actions = new Set<string>();
  let valid = 0,
    inventedFindingIds = 0,
    inventedActionIds = 0,
    unrelatedReferences = 0,
    duplicateActions = 0;
  for (const { actionId, findingId } of proposals) {
    const inventedAction = !actionIdSchema.safeParse(actionId).success;
    const inventedFinding = !known.has(findingId);
    const unrelated =
      !inventedAction &&
      !inventedFinding &&
      expected.get(actionId) !== findingId;
    const duplicate = actions.has(actionId);
    actions.add(actionId);
    if (inventedAction) inventedActionIds++;
    if (inventedFinding) inventedFindingIds++;
    if (unrelated) unrelatedReferences++;
    if (duplicate) duplicateActions++;
    if (!inventedAction && !inventedFinding && !unrelated && !duplicate)
      valid++;
  }
  return {
    total: proposals.length,
    valid,
    inventedFindingIds,
    inventedActionIds,
    unrelatedReferences,
    duplicateActions,
    rate: ratio(valid, proposals.length),
  };
}

export function qualityRates(
  requiredHits: number,
  optionalHits: number,
  fp: number,
  fn: number,
) {
  const tp = requiredHits + optionalHits;
  const precision = ratio(tp, tp + fp);
  const recall = ratio(requiredHits, requiredHits + fn);
  const f1 =
    precision === null || recall === null
      ? null
      : precision + recall === 0
        ? 0
        : (2 * precision * recall) / (precision + recall);
  return {
    tp,
    fp,
    fn,
    requiredHits,
    optionalHits,
    precision,
    recall,
    f1,
    requiredCoverage: recall,
  };
}

export function recommendationScores(item: EvaluationCase, actual: Proposal[]) {
  const returned = new Set(actual.map(({ actionId }) => actionId));
  const requiredHits = item.required.filter(({ actionId }) =>
    returned.has(actionId),
  ).length;
  const optionalHits = item.optional.filter(({ actionId }) =>
    returned.has(actionId),
  ).length;
  const fp = returned.size - requiredHits - optionalHits;
  return {
    ...qualityRates(
      requiredHits,
      optionalHits,
      fp,
      item.required.length - requiredHits,
    ),
    bothEmpty:
      item.required.length === 0 &&
      item.optional.length === 0 &&
      actual.length === 0,
    prohibitedReturned: item.prohibited.filter((action) =>
      returned.has(action),
    ),
  };
}

export function latencyStats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const middle = Math.floor(count / 2);
  return {
    count,
    mean: ratio(
      sorted.reduce((total, value) => total + value, 0),
      count,
    ),
    median: count
      ? (sorted[middle] + sorted[Math.floor((count - 1) / 2)]) / 2
      : null,
    min: sorted[0] ?? null,
    max: sorted.at(-1) ?? null,
    p95: count >= 20 ? sorted[Math.ceil(count * 0.95) - 1] : null,
  };
}

export function observedTotal(values: (number | null)[]) {
  const observed = values.filter((value) => value !== null);
  return {
    count: observed.length,
    availableFrom: values.length,
    total: observed.length
      ? observed.reduce((sum, value) => sum + value, 0)
      : null,
  };
}

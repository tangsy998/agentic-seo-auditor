# Evaluation

## Dataset and scoring

`seo-fixtures-v1` has 12 manually labeled HTML fixtures. They cover valid markup, missing title or description, missing and decorative alt text, canonical, missing and duplicate H1s, viewport, combined issues, malformed HTML, and prompt injection. Expected finding IDs, statuses, severities, and evidence are authored in [dataset.ts](../apps/api/src/evaluation/dataset.ts). Each case defines required actions, acceptable optional actions, prohibited actions where relevant, and supporting finding IDs.

| Metric                       | Scoring policy                                                                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deterministic finding match  | Exact finding IDs, status, severity, and unordered evidence label/value pairs, with no extra findings.                                                        |
| Precision                    | Returned required and allowed optional actions divided by all distinct returned action IDs. Unlisted actions are false positives.                             |
| Recall and required coverage | Returned required actions divided by all required actions. Missing optional actions do not count as false negatives.                                          |
| F1                           | Harmonic mean of defined precision and recall. Undefined ratios are reported as unavailable.                                                                  |
| Grounding                    | The action is allowed, cites the expected existing finding, and is the first occurrence of that action. Raw simulated provider drafts are tracked separately. |

The 13 simulated scenarios use a fake provider transport. One is a positive control. The others cover structured-output and evidence rejections, HTTP 401/402/429, timeout, execution limits, and prompt injection. They test safeguards and failure handling rather than provider reliability.

## Run locally

```sh
npm run eval
npm run eval -- --mode mock --case title --case decorative
npm run eval -- --mode simulated
```

The default command uses local fixtures without credentials, external retrieval, or the audit database. JSON and Markdown are written under ignored `.evaluation/`. Exit code 1 signals an offline acceptance failure and 2 signals setup or argument failure. New reports include base Git HEAD, working-tree state, run ID, dataset, and per-case results. See [runner source](../apps/api/src/evaluation/runner.ts) for metric aggregation. Availability is tracked separately for usage and cost. Total latency includes fixture loading, extraction, checks, and recommendations. P95 is omitted for fewer than 20 samples.

### Optional live experiment

Live evaluation is separate, uses local HTML fixtures, and requires explicit authorization and a shell-provided `OPENROUTER_API_KEY`. The following amounts are illustrative, and the operator should choose a conservative estimate for the selected provider and limits.

```sh
npm run eval:live -- --allow-live --case title --max-cases 1 --max-requests 3 --max-repetitions 1 --budget-usd 0.01 --estimated-request-usd 0.003
```

The runner reserves request and budget headroom before each audit and stops before further audits if reported cost is unavailable. Live command success means the reports were written. Check `liveOutcome` and individual AI statuses for the execution result. Budgets are estimates and do not guarantee a hard billing ceiling.

## Hosted offline verification

Checks #1 passed offline acceptance at published commit `438f37b` on Ubuntu 26.04.1 LTS. The `seo-fixtures-v1` run matched findings exactly in all 12 mock cases and all 13 simulated provider scenarios. All 12 expected simulated failures occurred, with zero unexpected execution outcomes. GitHub Actions ran no live AI evaluation. [Hosted workflow results](publication.md#hosted-linux-verification)

## Verified historical results

The following results were obtained in Phase 5 and cross-checked against saved local JSON reports during Phase 7. Both reports recorded Phase 4 Git HEAD `1b04081` while the Phase 5 implementation was uncommitted. That original development HEAD identifies the base commit only. The raw reports remain local.

| Phase 5 offline        | Result                                                                          |
| ---------------------- | ------------------------------------------------------------------------------- |
| Report ID              | `337dbe41-e248-4fef-9007-00567aebb92d`                                          |
| Coverage               | 12 labeled fixtures and 13 simulated provider scenarios                         |
| Acceptance             | All criteria passed, with zero outbound fetch attempts                          |
| Deterministic findings | 72/72 exact across mock fixtures                                                |
| Mock selection         | 7 required and 6 allowed optional actions, 0 false positives, 0 false negatives |
| Mock grounding         | 13/13                                                                           |
| Simulated failures     | All 12 preserved deterministic findings and returned no recommendations         |

| Phase 5 live, December 1, 2026 | Result                                                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Report ID                      | `1c80c0f6-d3c8-4e4b-a229-781d5abe4757`                                                                                           |
| Provider and model             | OpenRouter, `google/gemini-3.1-flash-lite`                                                                                       |
| Execution                      | 12 successful cases, 9 AI completions, 3 skips with no actionable findings, zero unexpected failures, one repetition per fixture |
| Deterministic findings         | 72/72 exact                                                                                                                      |
| Actions                        | 13 true positives, 0 false positives, 0 false negatives                                                                          |
| Precision, recall and F1       | 100% under the curated scoring policy                                                                                            |
| Final evidence grounding       | 13/13                                                                                                                            |
| Requests and tools             | 27 model calls, 18 tool calls                                                                                                    |
| Usage                          | 9,871 input and 646 output tokens                                                                                                |
| Provider-reported cost         | $0.00343675 total, about $0.00038186 per completed AI audit                                                                      |
| Mean total latency             | Approximately 1.837 seconds across 12 cases                                                                                      |

Phase 6 verified **120 tests across 10 files** and zero vulnerabilities reported by full and runtime-only npm audits following remediation. [Phase 6 review](security-review.md)

Deterministic accuracy measures HTML observations, not LLM accuracy. Recommendation scores apply to these curated fixtures and this catalog. One repetition per fixture cannot establish general accuracy, reliability, or immunity to prompt injection. Cost and latency are historical observations and may vary. No new live evaluation was run during Phase 7.

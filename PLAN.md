# Implementation plan

This plan targets roughly 17 focused hours over 2–3 days. Each unchecked item is pending. Record verification commands and actual results alongside completed tasks. Follow the dependency IDs and use [PROJECT.md](PROJECT.md) for the contract.

## Day 1 — Foundation and deterministic audit (6 hours)

| Status | Task | Depends on | Acceptance criteria |
| --- | --- | --- | --- |
| [ ] | 1. Bootstrap one npm package with client, server and shared source directories | — | Select stable package patches from official release and registry metadata. Check engines and peers, pin Node and commit the lockfile. A clean install, typecheck and development startup succeed. Establish a separately importable Express app. |
| [ ] | 2. Extract metadata and write pure rules | 1 | Fixtures demonstrate stable IDs and expected findings for missing or blank tags, heading counts, omitted versus empty alt attributes, and a page with zero findings. A bundled sample produces at least three distinct reviewable findings. |
| [ ] | 3. Implement public HTML retrieval behind an injectable boundary | 1 | Stubbed resolver and transport tests verify permitted requests, connection binding, blocked addresses and redirect targets, redirect count, time and size limits, and unsupported responses. Verify Host and TLS identity are preserved and blocked destinations are never dialed. |

## Day 2 — Workflow, validation and review API (7 hours)

| Status | Task | Depends on | Acceptance criteria |
| --- | --- | --- | --- |
| [ ] | 4. Prove Mastra and OpenRouter integration | 1, 2 | With synthetic findings and a configured model, a manual smoke run demonstrates a successful evidence tool call and structured result within the configured budget. Record the verified tuple, model ID and actual outcome. |
| [ ] | 5. Compose the workflow and validate proposals | 2, 3, 4 | The same steps accept live and fixture inputs. Fixture generation supplies a fixed valid result and equivalent evidence lookup records through the tool implementation. Vitest covers empty findings, model failure, invalid shape, duplicate drafts, unobserved evidence and missing tool calls. |
| [ ] | 6. Persist audit snapshots and review changes | 1, 2 | An isolated SQLite test demonstrates transactional creation, restart persistence with a temp file and conditional revision updates. Invalid or stale updates leave stored state intact. |
| [ ] | 7. Expose audit, review and export routes | 5, 6 | Supertest covers the offline create → read → edit → approve/reject → export lifecycle, approval-only output, no-approved status, stale and foreign IDs, typed fetch failures, AI partial success, and body/origin/host constraints. |

## Day 3 or remaining hours — Demo and CI (4 hours)

| Status | Task | Depends on | Acceptance criteria |
| --- | --- | --- | --- |
| [ ] | 8. Build the single-screen UI | 7 | A local reviewer runs the fixture, sees evidence, edits a draft, approves one item, rejects another, and downloads an approved-only report. Refresh restores the audit and the UI explains recoverable failures. |
| [ ] | 9. Verify and document a clean-checkout demo | 4, 7, 8 | Document prerequisites, exact commands, environment settings, sample sequence, expected observations and limitations. Execute the offline sequence from a clean install and a permitted live smoke audit when credentials are available. Record skipped checks explicitly. |
| [ ] | 10. Add GitHub Actions verification and build packaging | 7, 8 | PR and push jobs use the pinned Node version, run install, typecheck, tests and build without an API key, and upload a successful build artifact. Record actual execution status. |

If time tightens, keep the review flow, validation, retrieval controls and offline demo. Use basic browser styling and skip optional presentation polish. Investigate the live provider tuple early so compatibility problems surface before UI work.

## Progress log

- Documentation drafted. No implementation tasks have started and no application tests or live provider smoke runs have been executed.

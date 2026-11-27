# Implementation plan

This plan targets roughly 17 focused hours over 2–3 days. Each unchecked item is pending. Record verification commands and actual results alongside completed tasks. Follow the dependency IDs and use [PROJECT.md](PROJECT.md) for the contract.

## Day 1 — Foundation and deterministic audit (6 hours)

| Status | Task                                                             | Depends on | Acceptance criteria                                                                                                                                                                                                                                                                |
| ------ | ---------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [x]    | 1. Scaffold the web, API and shared npm workspaces               | —          | Pin Node and resolve stable compatible packages in the lockfile. Verify a clean install, formatting, lint, typecheck, build and tests. Start the React and Express apps, confirm the shared health contract through the development proxy, and configure PR and push checks.       |
| [ ]    | 2. Extract metadata and write pure rules                         | 1          | Fixtures demonstrate stable IDs and expected findings for missing or blank tags, heading counts, omitted versus empty alt attributes, and a page with zero findings. A bundled sample produces at least three distinct reviewable findings.                                        |
| [ ]    | 3. Implement public HTML retrieval behind an injectable boundary | 1          | Stubbed resolver and transport tests verify permitted requests, connection binding, blocked addresses and redirect targets, redirect count, time and size limits, and unsupported responses. Verify Host and TLS identity are preserved and blocked destinations are never dialed. |

## Day 2 — Workflow, validation and review API (7 hours)

| Status | Task                                           | Depends on | Acceptance criteria                                                                                                                                                                                                                                                                               |
| ------ | ---------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]    | 4. Prove Mastra and OpenRouter integration     | 1, 2       | With synthetic findings and a configured model, a manual smoke run demonstrates a successful evidence tool call and structured result within the configured budget. Record the verified tuple, model ID and actual outcome.                                                                       |
| [ ]    | 5. Compose the workflow and validate proposals | 2, 3, 4    | The same steps accept live and fixture inputs. Fixture generation supplies a fixed valid result and equivalent evidence lookup records through the tool implementation. Vitest covers empty findings, model failure, invalid shape, duplicate drafts, unobserved evidence and missing tool calls. |
| [ ]    | 6. Persist audit snapshots and review changes  | 1, 2       | An isolated SQLite test demonstrates transactional creation, restart persistence with a temp file and conditional revision updates. Invalid or stale updates leave stored state intact.                                                                                                           |
| [ ]    | 7. Expose audit, review and export routes      | 5, 6       | Supertest covers the offline create → read → edit → approve/reject → export lifecycle, approval-only output, no-approved status, stale and foreign IDs, typed fetch failures, AI partial success, and body/origin/host constraints.                                                               |

## Day 3 or remaining hours — Demo and CI (4 hours)

| Status | Task                                          | Depends on | Acceptance criteria                                                                                                                                                                                                                                                        |
| ------ | --------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ ]    | 8. Build the single-screen UI                 | 7          | A local reviewer runs the fixture, sees evidence, edits a draft, approves one item, rejects another, and downloads an approved-only report. Refresh restores the audit and the UI explains recoverable failures.                                                           |
| [ ]    | 9. Verify and document a clean-checkout demo  | 4, 7, 8    | Document prerequisites, exact commands, environment settings, sample sequence, expected observations and limitations. Execute the offline sequence from a clean install and a permitted live smoke audit when credentials are available. Record skipped checks explicitly. |
| [ ]    | 10. Add MVP build packaging to GitHub Actions | 7, 8       | Extend the scaffolding workflow to upload a successful build artifact. Record an actual hosted run of the checks and artifact job.                                                                                                                                         |

If time tightens, keep the review flow, validation, retrieval controls and offline demo. Use basic browser styling and skip optional presentation polish. Investigate the live provider tuple early so compatibility problems surface before UI work.

## Progress log

- Phase 1 verified locally on Windows with Node `24.22.3` and npm `11.21.3`. `npm ci --offline --cache .npm-cache --engine-strict`, `npm run format:check`, `npm run lint`, `npm run typecheck`, and `npm run build` passed. `npm test` passed both Supertest cases in one file.
- HTTP smoke checks passed for `npm run dev` through the Vite proxy and `npm start` through Express. Both served the frontend and returned `200` with `{ "status": "ok" }` from the health route. GitHub Actions is configured. The hosted workflow and browser rendering have yet to be verified.

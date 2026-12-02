# Portfolio and interview notes

## Project introduction

Agentic SEO Auditor is a local full-stack TypeScript application that turns webpage observations into evidence-linked actions a person can approve and export. It demonstrates agent orchestration, validation, persistent human review, and offline evaluation.

React calls an Express REST API through Zod-validated contracts shared in the workspace. The backend pins a checked public IPv4 address, parses static HTML with Cheerio, and runs deterministic checks. Mastra optionally calls OpenRouter to select catalog actions from scoped evidence. SQLite saves the audit and transactional review history. Reviewer approval controls Markdown and JSON exports. Mock mode and fake provider transports make offline testing reproducible.

## Résumé bullets

- Built a React and Express TypeScript audit workflow with shared Zod contracts, evidence-backed findings, and approved-only Markdown and JSON exports.
- Integrated Mastra tool calling and OpenRouter structured output with scoped read-only tools, a server-owned action catalog, and independent evidence validation.
- Implemented SQLite-backed human review with optimistic revisions, immutable original recommendations, and transactional history.
- Developed an offline evaluation with 12 hand-labeled fixtures and 13 simulated provider scenarios, alongside 120 automated tests covering retrieval, persistence, and AI failure paths.
- Hardened retrieval and browser boundaries, added provider resource limits, and verified a targeted dependency remediation with full and runtime-only npm audits.

## 60-second introduction

“I built Agentic SEO Auditor to explore where an AI agent adds value in a workflow that still needs predictable evidence. The Express backend fetches and parses a public page and runs six deterministic checks. Mastra can then inspect scoped audit data and use OpenRouter to select actions from a fixed catalog. Zod and server-side evidence checks run before anything becomes a recommendation. A reviewer can edit, approve, or reject the saved suggestions, and only approved items make it into exported reports. I used Codex to help implement and document the project. I directed the requirements and phase boundaries, reviewed the changes, investigated failures, and verified behavior. The repository includes offline regression tests and a fixture evaluation so a reviewer can reproduce the results without a model key.”

## Interview questions

| Question                                           | Suggested answer                                                                                                                                                                                                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Why use an agent after deterministic checks?       | Deterministic code establishes what was present in the HTML. The agent adds contextual selection and prioritization. Keeping those roles distinct makes failures visible and measurements interpretable.                                                        |
| How is agent output grounded?                      | The tools expose only the current audit. A result must reference observed, eligible findings and catalog actions. The backend rejects bad shape, unrelated references, and duplicates. This does not eliminate prompt injection risk.                           |
| How did you address SSRF and unreliable providers? | The fetcher validates all DNS answers and rechecks redirects, then dials a pinned public IPv4 address with hostname-based TLS verification. The agent has time and size budgets and no arbitrary fetch tool. Provider failure preserves deterministic findings. |
| What prevents conflicting edits?                   | The request includes an expected revision. One SQLite transaction checks it, applies the transition, and appends the event. A stale action receives 409.                                                                                                        |
| What do the evaluation scores establish?           | The offline run checks behavior against curated labels and simulated failures. The historical live run was one repetition per fixture. It measures those fixtures under that scoring policy.                                                                    |
| Why leave automatic application out?               | Exports keep the reviewer in control and avoid granting the agent website write access. Edits invalidate approval so the revised recommendation is reviewed again.                                                                                              |

The main trade-offs are restricted catalog scope, static HTML extraction, a local plaintext database, and one reviewer. Additional fixture diversity and repeated, authorized provider measurements would strengthen evaluation. Public deployment would require independent authentication, authorization, egress isolation, and operational work. [Detailed architecture](architecture.md) · [Security policy](../SECURITY.md)

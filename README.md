# Agentic SEO Auditor

Audit one public webpage, see the HTML evidence behind each finding, and review proposed actions before exporting them. Agentic SEO Auditor is a local, single-user full-stack TypeScript project with mock AI enabled by default.

## What it does

- Retrieves bounded static HTML and reports six deterministic SEO checks with evidence.
- Uses Mastra to inspect the current audit through scoped, read-only tools. In live mode, OpenRouter selects actions from a server-owned catalog. The server validates the structured response and its evidence references.
- Saves audits and transactional review history in SQLite. Reviewers can approve, reject, reopen, or edit recommendations.
- Exports approved recommendations and supporting evidence as Markdown or JSON.

Deterministic checks make observations reproducible. The agent uses context to select and prioritize possible actions, while human review controls what appears in the report. Missing canonical metadata or multiple H1 headings can warrant review depending on the page. The auditor does not predict rankings or publish changes to a website.

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript"] --> API["Express REST API"]
    UI -.-> ZOD["Shared Zod contracts"]
    API -.-> ZOD
    API --> CHECKS["Pinned retrieval → Cheerio → SEO checks"]
    CHECKS --> AI["Mock selector or Mastra agent"]
    AI -.-> OR["OpenRouter in live mode"]
    AI --> SAVE["Validate and save audit"]
    SAVE --> DB[("SQLite")]
    API --> REVIEW["Review and approved-only export"]
    REVIEW --> DB
```

The workflow is **submit URL → inspect findings → review recommendations → export approved actions**. React renders evidence as text. Express owns retrieval, validation, the recommendation catalog, and persistence. Zod schemas in the shared package define the API contracts. The offline CLI evaluates the same pipeline on checked-in fixtures.

| Path                                               | Responsibility                                                                                      |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `apps/web`                                         | React UI and Vite development proxy                                                                 |
| `apps/api/src`                                     | Express API, SSRF-aware retrieval, Cheerio extraction, Mastra/OpenRouter, SQLite and evaluation CLI |
| `apps/api/test` and `apps/api/evaluation/fixtures` | Vitest and Supertest coverage, HTML fixtures, and simulated provider cases                          |
| `packages/shared`                                  | Zod schemas and inferred TypeScript types                                                           |
| `docs`                                             | Architecture, evaluation, demo, security review, and portfolio material                             |

## Quick start

Install Node.js `24.22.3` or a newer Node 24 release and npm 11. The exact Node version for CI is pinned in `.nvmrc`. Run from the repository root.

**Windows PowerShell**

```powershell
Get-Command node, npm.cmd | Select-Object Name, Source
node --version
npm.cmd --version
npm.cmd ci
$env:AI_MODE = "mock"
$env:AUDIT_DB_PATH = Join-Path ([System.IO.Path]::GetTempPath()) ("seo-auditor-" + [guid]::NewGuid() + ".sqlite")
npm.cmd run dev
```

**POSIX shell**

```sh
node --version
npm --version
npm ci
export AI_MODE=mock
export AUDIT_DB_PATH="$(mktemp -d)/audits.sqlite"
npm run dev
```

Open <http://127.0.0.1:5173> and audit a public page such as `https://example.com/`. Mock mode requires no AI credentials or paid requests. It still fetches the target webpage. Keep the same database path when restarting to reopen a saved audit. The [demo walkthrough](docs/demo.md) covers review, exports, and capture-ready states.

For the built application, run `npm run build` and `npm start` with the same mock settings. Open <http://127.0.0.1:3000> or use the configured API port. The fully offline fixture workflow is `npm run eval`.

### Configuration and optional live AI

Defaults work without a configuration file. Set overrides in the current shell or a local `.env` using `.env.example` as a template. Keep the real key server-side.

| Variable               | Default                        | Purpose                                                              |
| ---------------------- | ------------------------------ | -------------------------------------------------------------------- |
| `PORT`                 | `3000`                         | Loopback API port and Vite proxy target                              |
| `AUDIT_DB_PATH`        | `.data/audits.sqlite`          | Local SQLite path, relative to the working directory if not absolute |
| `AI_MODE`              | `mock`                         | Use `live` only for an intentional provider run                      |
| `OPENROUTER_API_KEY`   | Empty                          | Private shell or local environment value required for live mode      |
| `OPENROUTER_MODEL`     | `google/gemini-3.1-flash-lite` | Concrete OpenRouter model ID supporting tools and structured output  |
| `AI_MAX_STEPS`         | `3`                            | Maximum requests per audit, from 2 to 5                              |
| `AI_MAX_OUTPUT_TOKENS` | `1200`                         | Requested output-token budget across steps, from 300 to 2,400        |
| `AI_MAX_INPUT_BYTES`   | `49152`                        | Cumulative request bytes, from 8,192 to 131,072                      |
| `AI_TIMEOUT_MS`        | `20000`                        | AI deadline, from 1,000 to 25,000 milliseconds                       |

To intentionally use live AI, set `AI_MODE=live`, supply a private `OPENROUTER_API_KEY`, and restart. Live audits can incur charges and send bounded observations to the provider. Restore mock mode for demonstrations. Live evaluation additionally requires an explicit flag and case, request, repetition, and budget limits. [Evaluation commands and controls](docs/evaluation.md)

## Project in action

**Deterministic SEO findings.** Six checks show the observed values and distinguish omissions from contextual review items.

![Six deterministic SEO findings for Example Domain, including missing description and canonical evidence](docs/screenshots/01-seo-findings.webp)

**Human review in mock mode.** The approved edit, original mock recommendation, supporting finding, and review history remain visible together.

![Human-edited recommendation with the original mock wording and a timestamped approval and edit history](docs/screenshots/03-human-review.webp)

**Historical Phase 5 live evaluation.** One repetition across 12 curated fixtures, separate from the mock-mode browser walkthrough and offline acceptance checks.

![Historical live evaluation report with fixture outcomes, grounding, latency, token usage, and provider-reported cost](docs/screenshots/05-evaluation-results.webp)

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run format:check
git diff --check
npm run eval
```

| Evidence                           | Verified result                                                                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Local regression baseline          | 120 tests across 10 files                                                                                         |
| Offline evaluation                 | 12 fixtures and 13 simulated provider scenarios passed all acceptance criteria, with zero outbound fetch attempts |
| Historical Phase 5 live evaluation | 12 successful fixture cases, 9 AI completions, 3 skips, and 13/13 grounded recommendations                        |
| Dependency audit                   | Full and runtime-only npm audits reported zero vulnerabilities following Phase 6 remediation                      |

The historical live run used one repetition per fixture. The [evaluation report summary](docs/evaluation.md) gives the scoring policy, token and cost observations, and provenance.

[Checks #1](https://github.com/tangsy998/agentic-seo-auditor/actions) passed at commit `438f37b` on Ubuntu 26.04.1 LTS. The hosted run passed the runtime check, all 120 tests across 10 files, and offline evaluation. The operator verified the browser workflow separately on Windows. Hosted CI used fixtures and simulated providers.

## Security and publication

The app binds to loopback. Retrieval checks DNS and redirects, pins validated public IPv4 destinations, maintains TLS certificate verification, and bounds size and time. The agent has read-only audit tools and restricted output. Local storage is plaintext and trusts the operator's OS account. Public application deployment is outside the supported scope. [Security policy](SECURITY.md) · [Security review](docs/security-review.md)

- [Architecture and trade-offs](docs/architecture.md)
- [Demo and screenshot walkthrough](docs/demo.md)
- [Evaluation and historical results](docs/evaluation.md)
- [Portfolio and interview notes](docs/portfolio.md)
- [Publication and hosted verification](docs/publication.md)
- [Project specification](PROJECT.md) · [Implementation plan](PLAN.md)

## MIT License

Agentic SEO Auditor is released under the [MIT License](LICENSE).

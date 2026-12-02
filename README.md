# Agentic SEO Auditor

Agentic SEO Auditor is a portfolio project for auditing one public webpage and turning deterministic findings into evidence-linked recommendations a person can review and export.

**Status** — Phase 6 hardens browser access and provider limits. Saved audits, human review, reports, and offline evaluation remain available. Mock AI mode is the default. [Security policy](SECURITY.md) · [Phase 6 review](docs/security-review.md)

## Run locally

Use Node.js `24.22.3` or a newer release in the Node 24 line, and npm 11. `.nvmrc` pins `24.22.3` for reproducible setup and GitHub Actions. No specific npm patch is required. From the repository root:

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>. Vite proxies `/api` to Express at `127.0.0.1:3000`. The default setup needs no environment file or API key. To change the API port, copy `.env.example` to `.env` in the repository root and edit `PORT` before starting the app.

To run the built app, use `npm run build` followed by `npm start`, then open <http://127.0.0.1:3000> (or the configured API port). Express serves both the built frontend and API.

### Check your runtime on Windows

Run these commands in the PowerShell session you use to start the project.

```powershell
Get-Command node, npm.cmd | Select-Object Name, Source
node --version
node -p "process.execPath"
npm.cmd --version
npm.cmd run check:runtime
```

Node `22.12.0` previously caused five Vitest suites to fail because `node:sqlite` was unavailable. Select Node `24.22.3` or newer within Node 24, open a fresh terminal if needed, verify the executable path, and run `npm ci` again. The runtime check runs before `dev`, `start`, `build`, and `test`. The system Node installation is sufficient. No project script depends on `.tooling`.

### Local SQLite storage

On first start, the API creates `.data/audits.sqlite` and initializes schema version 1. Set `AUDIT_DB_PATH` on the server to use another file. Relative paths resolve from the process working directory. The project’s start commands run from the repository root. SQLite is bundled with the pinned Node version. Tests use independent in-memory or temporary databases.

The database keeps page excerpts, findings, and human edits on disk in plain text. This MVP is designed for one local reviewer and has no authentication or automatic retention. The default database directory, SQLite sidecars, and generated report names are ignored by Git.

### Manually test review and export

1. Start in mock mode. For an isolated PowerShell session, set `$env:AI_MODE = "mock"` and `$env:AUDIT_DB_PATH = ".data/phase4-demo.sqlite"`, then run `npm run dev`. Open <http://127.0.0.1:5173>.
2. Analyze `https://example.com/` or another public URL with an issue or review finding. Check that the audit appears in **Audit history** and recommendations start pending. The new audit fetches the target webpage and mock mode makes zero model calls.
3. Approve one recommendation, reject another, and leave a third pending if available. Edit the approved recommendation and verify that it returns to pending and retains its original text and evidence. Reapprove the edit. Open **Review history** to inspect the timestamps and state changes. Use **Reopen for review** on a rejected item to return it to pending.
4. Download both formats. Check that only approved recommendations appear in the approved section and that the approved human edit appears with its evidence. With zero approvals, the download buttons are disabled and explain how to enable export.
5. Refresh or restart the app with the same database path. Open the audit from **Audit history** and verify that its state, evidence, and AI metrics persist. Reading, reviewing, and exporting a saved audit make no additional webpage or LLM calls.

### Verify mock mode in a browser

1. Ensure `AI_MODE` is unset or `mock`, then start the app. Enter `https://example.com/` and click **Analyze**. Mock mode still retrieves the public HTML. Check the loading message, then the final URL, HTTP status, metadata, and six findings.
2. Expand **Headings**, **Images**, **Internal links**, **External links**, **Robots directives**, and **Visible text excerpt**. Site content can change. An **Issue** identifies an observed omission. A **Review** item needs context. These checks do not measure Google rankings. [Google SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide)
3. Check **AI recommendations** for **Mock mode**, the cited findings, and zero model calls in **AI execution metrics**. An all-pass page skips the recommendation step. Use a public page with an issue or review finding to exercise recommendation generation.
4. Enter `http://127.0.0.1/` and click **Analyze**. Check that the previous results clear and the page shows a blocked-destination error.

The audit supports UTF-8, uncompressed HTML from public IPv4-accessible hosts on standard HTTP(S) ports. It follows at most two redirects, retrieves up to 1 MiB within 10 seconds, and runs one audit at a time. It inspects static HTML and never visits the links or images it lists.

### Configure AI

Set these server-side variables in your shell or a local, Git-ignored root `.env`. Keep the API key out of `VITE_*` variables.

| Variable               | Default                        | Purpose                                                                                                                                   |
| ---------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `AI_MODE`              | `mock`                         | `mock` generates local recommendations. `live` explicitly enables OpenRouter.                                                             |
| `OPENROUTER_API_KEY`   | Empty                          | Required only in `live`. Set a private OpenRouter key.                                                                                    |
| `OPENROUTER_MODEL`     | `google/gemini-3.1-flash-lite` | A concrete model ID with tool calling and native structured output.                                                                       |
| `AI_MAX_STEPS`         | `3`                            | Total OpenRouter requests (2–5). One is reserved for structured output. Successful tool reads are capped at three times this value.       |
| `AI_MAX_OUTPUT_TOKENS` | `1200`                         | Total requested output-token allowance (300–2,400). Each call gets the allowance divided by the step limit, rounded down.                 |
| `AI_MAX_INPUT_BYTES`   | `49152`                        | Cumulative serialized request size (8,192–131,072 bytes) across all calls. Includes messages, tool results, schemas and request overhead. |
| `AI_TIMEOUT_MS`        | `20000`                        | AI deadline in milliseconds (1,000–25,000), separate from HTML retrieval.                                                                 |

### Manually test live mode

Live mode can incur charges and sends bounded page observations to OpenRouter. Set `AI_MODE=live` and `OPENROUTER_API_KEY` in your local `.env` or shell, then restart the server. Use a public URL with an issue or review finding. Confirm that the UI shows **Live AI mode**, the chosen model, evidence-linked recommendations, and usage metrics when reported. To exercise a configuration error without making a request, start in live mode with the key unset or blank and verify that deterministic findings remain visible alongside the AI error. Restore `AI_MODE=mock` when finished.

The integration makes no automatic retries or model fallbacks. It requires OpenRouter to route to an endpoint that supports the request parameters and rejects provider fallback. The request-byte cap bounds context across steps but does not predict exact tokenization or set a dollar ceiling. Token totals and cost appear only when OpenRouter reports them for every request in the run. A timeout cannot undo usage already processed by the provider.

## Evaluate the pipeline

Run the full evaluation with the standard Node and npm installation.

```sh
npm run eval
```

The command runs 12 curated local HTML cases in mock mode and 13 simulated provider scenarios. It uses no external webpages, credentials, or audit database. Markdown and JSON reports are written to the Git-ignored `.evaluation/` directory. Exit code `1` indicates a failed offline acceptance criterion. Exit code `2` indicates a setup or argument error. The full default run passed all offline criteria. [Dataset, scoring, and verification details](PROJECT.md#phase-5-evaluation)

Use `--mode mock` or `--mode simulated` to run one section. Repeat `--case` to pick fixture cases in mock mode, use `--repetitions` (1–5) to repeat the run, and use `--out` to change the report directory. In PowerShell, `npm.cmd` works if the PowerShell execution policy blocks `npm.ps1`.

```sh
npm run eval -- --mode mock --case title --case decorative
```

### Optional live experiment

The recorded December 1, 2026 live run used Gemini 3.1 Flash Lite through OpenRouter, with one repetition per local fixture. It recorded 9 AI completions, 3 skips, no failures, and 13 grounded recommendations at $0.00343675 in provider-reported cost. This small, curated run does not establish general accuracy or prompt-injection immunity. [Recorded live results and limitations](PROJECT.md#recorded-live-evaluation)

Each new live run requires separate authorization and can incur charges. After authorizing a run, provide `OPENROUTER_API_KEY` in the current shell. Select one fixture and supply the explicit case, request, repetition, and USD limits. `AI_MODE=live` alone does not authorize evaluation.

```sh
npm run eval:live -- --allow-live --case title --max-cases 1 --max-requests 3 --max-repetitions 1 --budget-usd 0.01 --estimated-request-usd 0.003
```

The dollar amounts are illustrative. Set `--estimated-request-usd` from a conservative upper estimate for one request using the selected model's rates and configured input and output limits. The runner reserves the worst-case request count for the next audit, runs sequentially, and stops before further audits if provider cost data is missing after a request. The estimate and provider-reported cost are recorded separately. OpenRouter credit controls are separate from the runner's application-side estimate. Never pass a key as a CLI argument.

New reports include `gitDirty` and `liveOutcome`. `gitDirty` records tracked or unignored changes at run start and is `null` if Git status is unavailable. For live runs, the outcome distinguishes incomplete runs, completed runs with failures, and completed runs without failures. A successful live CLI exit still indicates that reports were written. Offline acceptance and exit codes retain their existing meaning.

## Workspace and checks

Phase 6 verification passed 120 tests and the offline evaluation after the lockfile update to `cross-spawn@7.1.2`. Full and runtime-only npm audits each reported zero vulnerabilities. The operator verified production behavior and response headers on loopback. Public deployment remains outside the supported scope. [Phase 6 verification](docs/security-review.md#results)

Phase 4's browser checks passed in both development and production using mock AI. The final report contained two approved recommendations, one of which was human-edited. The Windows system-runtime checks passed with Node `24.22.3` and npm `11.19.1`, including 94 tests across 9 files. [Phase 4 verification](PROJECT.md#phase-4-verification)

Phase 3 verification passed 80 tests across 6 files, plus lint, typecheck, build, and formatting. Mock mode passed browser verification. Two individual live audits of `https://example.com` each returned six deterministic findings and three recommendations. The missing-credential test preserved the findings and showed an AI failure without mock fallback. [Manual observations and metrics](PROJECT.md#phase-3-verification)

- `apps/web` owns the audit, history, review and export interface and the Vite development proxy.
- `apps/api` owns retrieval, deterministic checks, AI integration, SQLite persistence and report formatting.
- `packages/shared` exports the audit, review, history, report and error contracts as Zod schemas and inferred TypeScript types.

Run `npm test` for the Vitest/Supertest suite. Tests use fixture HTML and mock execution. The Mastra/OpenRouter compatibility tests run the SDKs against a fake HTTP transport. The suite requires no provider credentials, external websites, or paid calls. Run `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run format:check` for the remaining checks. GitHub Actions runs the checks on pushes and pull requests.

The [API contract](PROJECT.md#api-contract) describes the persisted endpoints and review transitions. The offline end-to-end demo and CI artifact packaging remain tracked in the implementation plan.

- [Project specification](PROJECT.md)
- [Implementation plan](PLAN.md)
- [Repository instructions](AGENTS.md)

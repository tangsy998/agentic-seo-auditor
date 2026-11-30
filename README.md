# Agentic SEO Auditor

Agentic SEO Auditor is a portfolio project for auditing one public webpage and turning deterministic findings into evidence-linked recommendations a person can review and export.

**Status** — Phase 3 is implemented and manually verified. Mock mode is the default. Saved audits, approval, editing, and report export are planned.

## Run locally

Use Node.js `24.22.3` (pinned in `.nvmrc`) and npm 11. From the repository root:

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>. Vite proxies `/api` to Express at `127.0.0.1:3000`. The default setup needs no environment file or API key. To change the API port, copy `.env.example` to `.env` in the repository root and edit `PORT` before starting the app.

To run the built app, use `npm run build` followed by `npm start`, then open <http://127.0.0.1:3000> (or the configured API port). Express serves both the built frontend and API.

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

## Workspace and checks

Phase 3 verification passed 80 tests across 6 files, plus lint, typecheck, build, and formatting. Mock mode passed browser verification. Two individual live audits of `https://example.com` each returned six deterministic findings and three recommendations. The missing-credential test preserved the findings and showed an AI failure without mock fallback. [Manual observations and metrics](PROJECT.md#phase-3-verification)

- `apps/web` owns the URL form, audit results and Vite development proxy.
- `apps/api` owns safe retrieval, deterministic checks, the Mastra runner and OpenRouter adapter, and fixture-backed tests.
- `packages/shared` exports audit, recommendation, and error contracts as Zod schemas and inferred TypeScript types.

Run `npm test` for the Vitest/Supertest suite. Tests use fixture HTML and mock execution. The Mastra/OpenRouter compatibility tests run the SDKs against a fake HTTP transport. The suite requires no provider credentials, external websites, or paid calls. Run `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run format:check` for the remaining checks. GitHub Actions runs the checks on pushes and pull requests.

## Planned workflow

1. Enter a public webpage URL or run the bundled offline demo.
2. Extract on-page metadata and content from static HTML and view deterministic findings.
3. Review recommendations from the local mock runner or the live Mastra agent that reads audit evidence through scoped tools.
4. Edit, approve, or reject recommendations and download a plain-text report of approved items.

## Planned stack

React, TypeScript, and Vite for the UI. Node.js, Express, Cheerio, Zod, and SQLite for the server and data. Mastra and OpenRouter for AI orchestration. Vitest and Supertest for tests, with GitHub Actions for build, test, and artifact generation.

The planned end-to-end demo will use bundled HTML for reproducible results without external websites.

- [Project specification](PROJECT.md)
- [Implementation plan](PLAN.md)
- [Repository instructions](AGENTS.md)

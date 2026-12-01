# Agentic SEO Auditor project specification

## Objective and scope

Build a 2–3 day local portfolio demo that shows the boundary between deterministic analysis, model judgment, and human approval. In an interview, trace one finding from HTML to an evidence ID, a tool call, a validated draft, a human decision, and an export. Show how the system behaves when the model fails.

The MVP audits one user-supplied public HTTP(S) page per request. It uses one React screen, one SEO agent with scoped read-only tools, and a local database for audit history, human review, and Markdown and JSON reports. Defer crawling, headless rendering, accounts, job queues, streaming UI, agent memory, multiple models, SEO scoring, and cloud deployment.

## Architecture and requirements

### Phase 1 implementation

The root npm workspace contains `apps/web` for React and Vite, `apps/api` for Express and Supertest, and `packages/shared` for Zod schemas and inferred TypeScript types. Both apps consume the shared package. The API app factory is importable without starting the loopback listener. The Vite proxy uses the root `PORT` setting from `.env` (default `3000`). The built API serves Vite's static output. Root scripts provide strict TypeScript checks, ESLint, Prettier, Vitest, and builds. GitHub Actions runs these checks using the Node patch in `.nvmrc`.

### Phase 2 implementation

`POST /api/audits` runs a synchronous, in-memory pipeline. Express validates the request with shared Zod schemas and admits one audit at a time. The retrieval module resolves and validates each hop, streams the HTML within a shared deadline and returns the final status and robots header. Cheerio parses the response without executing scripts or loading subresources. Pure rules consume the extracted snapshot and return fixed check IDs, local triage severity, and observed evidence. The React page validates the response before displaying it.

The response includes the first page title, meta description and viewport tag, resolved HTML canonical, H1–H3 headings, image sources and alt attributes, HTTP(S) anchor links, robots tags (`robots`, `googlebot`, `googlebot-news`) plus `X-Robots-Tag`, and a 1,000-character body text excerpt. Links are classified by exact final hostname and resolved against the first HTML base URL when usable, with the final URL as the fallback. URL fields omit queries and fragments. Each collection has a full count and at most 100 samples, and text metadata is capped at 300 characters. The text excerpt excludes script, style, template, noscript, SVG, and `[hidden]` content. CSS, rendered visibility, and JavaScript-generated content are outside this phase.

The checks label missing or blank titles and descriptions and omitted image `alt` attributes as observed issues. Explicitly empty `alt` is counted separately and accepted because decorative images may need it. Missing or unusable HTML canonicals, unusual H1 counts, and missing viewport metadata are review items. A pass confirms the specific condition tested. Status and severity are local audit judgments. [Google Search Central SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide)

### Phase 3 implementation

Express completes the deterministic audit before the recommendation service runs. `AI_MODE=mock` is the default and uses deterministic action selection without the SDK or credentials. `AI_MODE=live` instantiates a per-audit Mastra agent with the OpenRouter adapter and no memory, plugins, shell, or network tools. Each tool closes over only the current snapshot and accepts an empty object. Metadata, heading and text samples, and deterministic findings are separately available through `inspectMetadata`, `inspectContent`, and `inspectFindings`. The model chooses which tools to invoke. The inspection stage requires an initial tool call, and the service requires a successful findings read before generating proposals.

The final stage disables tools and uses Mastra `structuredOutput` with native JSON Schema via OpenRouter. It receives only the observed snapshots and eligible action IDs, with page values treated as untrusted data. The backend independently parses the output with Zod and checks that each action matches a unique, observed, actionable finding. H1 actions also require the corresponding H1 count. The server supplies titles, actions, categories, and severity from its catalog and deterministic findings. This rules out invented factual prose and ranking claims in the result while allowing the model to choose and prioritize actions. All-pass audits skip generation. Empty valid selections are allowed.

The server reports model calls, completed tool reads, and latency. It totals token counts and provider-reported USD cost only when the relevant usage is present for every call. Mock mode uses zero model calls. A deadline or validation failure produces an AI-specific error and leaves the deterministic response intact. Live failures never trigger mock execution. See the README for the exact configuration and cost controls.

SDK compatibility was checked with `@mastra/core` 1.86.0, `@openrouter/ai-sdk-provider` 3.1.0, AI SDK 7.0.184, and Zod 4.6.7. An offline transport test verified tool invocation and a native `response_format` request on the configured `google/gemini-3.1-flash-lite` route. The OpenRouter model page documents both capabilities. [Mastra Agent.generate](https://mastra.ai/reference/agents/generate) · [OpenRouter Mastra integration](https://openrouter.ai/docs/guides/community/mastra) · [Gemini 3.1 Flash Lite](https://openrouter.ai/google/gemini-3.1-flash-lite)

### Phase 3 verification

Automated verification passed with 80 tests across 6 files. Lint, typecheck, build, and formatting also passed. Manual browser verification passed in mock mode.

The two successful live runs used `google/gemini-3.1-flash-lite` to audit `https://example.com`. Each returned 6 deterministic findings and 3 AI recommendations. These are individual manual observations from one run per mode and do not establish typical latency, usage, or cost.

| Mode        | AI latency | Model calls | Tool calls | Input tokens | Output tokens | Provider-reported cost |
| ----------- | ---------- | ----------- | ---------- | ------------ | ------------- | ---------------------- |
| Development | 3,082 ms   | 3           | 2          | 1,108        | 116           | 0.000451 USD           |
| Production  | 3,559 ms   | 3           | 2          | 1,108        | 116           | 0.000451 USD           |

The development-mode result was independently cross-checked against the OpenRouter dashboard. In a separate missing-credential test, live AI execution reported failure, all six deterministic findings remained available, and the application did not fall back to mock mode.

An earlier development-mode request returned `ECONNRESET` when the backend restarted during the request. A subsequent request succeeded after refreshing. The exact restart trigger remains unverified.

### Phase 4 implementation

SQLite is the single source of truth for saved audits, recommendation review state, and review history. Express uses an explicit state machine after the AI call completes. A Mastra suspend/resume workflow would add persisted workflow runs and a second lifecycle for review state. Separating the phases makes reviews work across restarts, avoids waking an agent, and keeps SQLite transactions responsible for review integrity. This design does not provide durable AI execution if the process stops before the audit is saved.

Use the `DatabaseSync` API bundled with Node `24.22.3`. Node classifies it as release candidate on this pinned version. It provides prepared statements, transactions and foreign keys without adding the native package and installation requirements of `better-sqlite3`. Synchronous operations fit the bounded single-user workload. [Node SQLite documentation](https://nodejs.org/download/release/v24.22.3/docs/api/sqlite.html) · [better-sqlite3 installation](https://github.com/WiseLibs/better-sqlite3#installation)

### Runtime compatibility

Use a standard Node.js installation on Windows or Linux. `package.json` requires Node `>=24.22.3 <25` and npm `^11.0.0`. `.nvmrc` pins `24.22.3` as the baseline for local development and GitHub Actions. The dependency-free `check:runtime` command checks the Node version and whether `node:sqlite` is available before the app or test suites load it. The npm `dev`, `start`, `build`, and `test` commands run the check automatically. CI also runs it before `npm ci`. No project script requires `.tooling`.

### Phase 4 verification

Independent Windows verification initially ran with Node `22.12.0` and five Vitest suites failed with `No such built-in module: node:sqlite`. Upgrading the system installation to Node `24.22.3` and npm `11.19.1` resolved the failure. The independent check verified SQLite support, ran `npm ci` with zero known vulnerabilities reported, and passed the original 89 tests across 8 files. The project-local npm `11.21.3` had also passed that suite.

The final system-runtime run passed lint, typecheck, build, formatting, and `git diff --check`. All 94 tests passed across 9 files, including five runtime checks covering the supported runtime, unsupported versions, and disabled SQLite.

The following are manual observations from the Phase 4 browser verification. Development and production passed in mock mode, with no additional paid AI requests observed.

- SQLite history persisted across server restarts. Both modes could open existing audits, and separate audits of the same URL kept independent review states.
- `POST /api/audits` returned HTTP `201 Created`. New recommendations began Pending. Approval, rejection, and editing worked. Editing an approved recommendation returned it to Pending. The original and human-edited content remained separate, and review history and timestamps were preserved.
- Markdown and JSON downloads worked, and Markdown rendered correctly. Both approved sections excluded pending and rejected recommendations and used the approved human edit where applicable. JSON preserved original, edited, and effective content. Markdown distinguished human-edited content from original mock recommendations.
- The final JSON `approvedRecommendations` array contained exactly two entries, independently counted using PowerShell.

| Recommendation                           | Status   | Human edited |
| ---------------------------------------- | -------- | ------------ |
| Write a page description                 | Approved | Yes          |
| Check whether a canonical URL would help | Approved | No           |

Reopening a reviewed recommendation and the no-approved export response are covered by automated API tests. Those specific browser actions were not reported in the manual observations. Linux execution and hosted CI were not independently verified in this pass.

## Database and review integrity

The listener opens `.data/audits.sqlite` relative to the repository root by default. Set the server-only `AUDIT_DB_PATH` to override the file location. Startup creates the parent directory and initializes schema version 1 transactionally using `PRAGMA user_version`. An unsupported schema version fails startup. The API returns safe errors for storage failures. Tests use in-memory databases and temporary files for reopen and rollback checks.

| Table             | Stored fields and relationships                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `audits`          | UUID, submitted and final URLs with query and fragment removed, UTC creation time, extracted page snapshot, AI mode, model, status, metrics and optional error.                                              |
| `findings`        | Keyed by audit UUID and stable check ID. Stores the deterministic finding and its evidence.                                                                                                                  |
| `recommendations` | Recommendation instance UUID and an audit-scoped foreign key to its finding. Stores an immutable original and separately stores the optional current human title and action, state, revision and timestamps. |
| `review_events`   | Append-only through the API. Keyed by recommendation UUID and revision. Records action, previous and next states, timestamp and edit text when applicable.                                                   |

Prepared statements, foreign keys, SQLite constraints and Zod validation protect integrity. The database prevents updates to the original recommendation and its evidence reference. A write transaction saves the audit, findings, and recommendations together, including deterministic results when AI fails. Another write transaction updates a recommendation and appends its review event. Each mutation checks `expectedRevision` and increments the revision. Snapshot reads keep reports consistent with one committed set of review decisions.

| Action       | Allowed state        | Result                                                                 |
| ------------ | -------------------- | ---------------------------------------------------------------------- |
| Create audit | New recommendation   | Pending, revision 1                                                    |
| Approve      | Pending              | Approved, with review time                                             |
| Reject       | Pending              | Rejected, with review time                                             |
| Reopen       | Approved or rejected | Pending, current edit retained                                         |
| Edit         | Any state            | Pending, current edit replaced and the old version retained in history |

## API contract

All audit endpoints retain the local Host and Origin checks and send `Cache-Control: no-store`. Mutations require JSON and use a 16 KiB body limit. Audit list and per-recommendation history accept `limit` (default 20, maximum 50) and `offset` (default 0, maximum 1,000,000), with a nullable `nextOffset`. Invalid IDs, query parameters, and bodies return `400`. Unknown and cross-audit IDs return `404`. Stale or invalid transitions return `409`. The JSON error format is `{ error: { code, message, requestId } }`.

| Method and path                                                    | Response                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/health`                                                  | `200` with `{ "status": "ok" }`.                                                                                                                                                                                                                                                                                          |
| `POST /api/audits`                                                 | Accepts `{ url }`. Returns `201` and a `Location` header for a newly saved audit, including when only AI fails. The response retains `page`, `findings`, and `ai`, and adds `id`, `createdAt`, persisted `recommendations` and `review` counts. Retrieval failures retain their existing errors and do not save an audit. |
| `GET /api/audits`                                                  | `200` with paginated audit summaries, including mode, AI status, and review counts.                                                                                                                                                                                                                                       |
| `GET /api/audits/:auditId`                                         | `200` with the saved audit and current review state.                                                                                                                                                                                                                                                                      |
| `PATCH /api/audits/:auditId/recommendations/:id`                   | Accepts `{ action, expectedRevision }` for approve, reject or reopen. Edit also requires `content: { title, action }` with trimmed lengths of 1–100 and 1–500 characters. Returns `200` with the updated audit.                                                                                                           |
| `GET /api/audits/:auditId/recommendations/:id/history`             | `200` with newest-first review events.                                                                                                                                                                                                                                                                                    |
| `GET /api/audits/:auditId/report?format=markdown` or `format=json` | `200` with an attachment or `409 NO_APPROVED_RECOMMENDATIONS` when nothing is approved.                                                                                                                                                                                                                                   |

Both reports use persisted data and include audit URLs, audit time, AI mode and model, relevant deterministic observations, approved recommendations, supporting evidence, and review and update times. The approved text uses the current human edit when present and keeps it distinguishable from the original. Mock recommendations are labeled as such. Markdown escapes untrusted text, and JSON carries structured provenance. Exports are read-only and do not write server-side report files.

Only creating a new audit invokes the retriever and recommendation service. Listing, reopening saved audits, reviewing, reading review history and exporting use local SQLite alone and incur no additional LLM usage.

## Security and operational limits

Phase 2 implements these retrieval controls and the audit route’s JSON, loopback Host and same-origin checks. The listener also bounds incoming header and request time. The outbound resolver makes IPv4 A queries and all returned addresses must pass the policy before the first address can be used. IPv6 literals and any non-IPv4 transport address are rejected. The transport dials the validated IP directly with the original HTTP Host and HTTPS server name, avoiding a second DNS resolution.

- Accept only absolute HTTP(S) URLs, max 2,048 characters, with default scheme ports and no userinfo. Reject IP literals and local or special-use hostnames. Resolve IPv4 only for this MVP. Block nonpublic, loopback, private, link-local, reserved, multicast and shared address space. Fail closed on missing or disallowed results. Connect exclusively to an approved address from that resolution while retaining the original HTTP Host and HTTPS certificate identity. Disable implicit proxying, connection reuse and secondary resolution for this transport. Apply the complete policy on each of at most two manual redirects and block HTTPS downgrades. [Node HTTPS API](https://nodejs.org/docs/latest-v24.x/api/https.html) · [IANA IPv4 special-purpose registry](https://www.iana.org/assignments/iana-ipv4-special-registry/)
- Limit retrieval to 10 seconds total including DNS, redirects and body reading, and 1 MiB streamed HTML. Request identity encoding and reject compressed payloads. Require a successful `text/html` response and decode UTF-8 only. Fetch no subresources and send no cookies or credentials. Abort or close resources when limits are exceeded.
- Bind UI and API to loopback. Allow only expected local Host values and same-origin browser mutations, require JSON for mutations, and leave cross-origin access disabled. Keep `OPENROUTER_API_KEY`, SQLite data and local environment files out of Git and client bundles. Send only bounded evidence to OpenRouter. Treat content in tool responses as data, show untrusted strings as text, and avoid HTML report rendering.

## Technology choices and verification

Official references reviewed November 27, 2026. Phase 1 pins Node 24.22.3 and uses TypeScript 5.9.3, Express 5, React 19, Vite 8, Zod 4, Vitest 4 and Supertest 7, with resolved versions in `package-lock.json`. The Phase 3 implementation and verification sections record the tested Mastra, OpenRouter, and Zod versions and the manual live observations.

| Choice                                    | Planned API and rationale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node 24, Express 5                        | One server. Use `express.json`, async routes and final error middleware. Use Node HTTP(S) requests with controlled address lookup. [Node 24](https://nodejs.org/docs/latest-v24.x/api/) · [Express API](https://expressjs.com/en/5x/api/)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| React 19, Vite 8, TypeScript 5.9          | A small client using the official React plugin and explicit strict checks. [React 19](https://react.dev/blog/2026/09/09/react-19-3) · [Vite 8](https://vite.dev/blog/announcing-vite8.html) · [TypeScript 5.9](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-9.html)                                                                                                                                                                                                                                                                                                                                                                  |
| Mastra core 1, OpenRouter AI SDK provider | Use `createStep`, `createWorkflow`, `Agent.generate`, `createTool` and `createOpenRouter`. Use `structuredOutput` and local validation. Select the adapter patch by peer compatibility and set a concrete `OPENROUTER_MODEL` only after confirming tool calling and structured output together on the selected route. [Workflow](https://mastra.ai/docs/workflows/overview) · [Agent](https://mastra.ai/reference/agents/generate) · [Tool](https://mastra.ai/reference/tools/create-tool) · [OpenRouter integration](https://openrouter.ai/docs/guides/community/mastra) · [Structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs) |
| Cheerio 1, Zod 4                          | Parse already retrieved HTML with `load`. Use `safeParse` at HTTP and model boundaries. [Cheerio](https://cheerio.js.org/docs/basics/loading/) · [Zod](https://zod.dev/basics)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| SQLite via `node:sqlite`                  | `DatabaseSync` and prepared statements avoid a separate database service or ORM. Synchronous operations suit the bounded local workload. [Node SQLite](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Vitest 4, Supertest 7, GitHub Actions     | Test pure logic and use `request(app)` for route integration. Run `npm ci`, typecheck, tests and build on PRs and pushes, then package the successful build as a workflow artifact. [Vitest](https://vitest.dev/guide/) · [Supertest](https://github.com/forwardemail/supertest) · [GitHub Actions](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs)                                                                                                                                                                                                                                                                                    |

## MVP acceptance and limitations

- A permitted public URL yields metadata and deterministic findings. Disallowed targets and redirect hops are blocked before a connection, and limits produce typed errors.
- A live agent call demonstrates evidence lookup and valid proposals, and provider failure or invalid output leaves findings visible with no drafts. A fixture run reproduces review and export offline with no API key after dependency installation.
- Review decisions persist across restart. Edited items need reapproval, stale updates fail, and the report contains exactly the current approved set and its evidence.
- A clean checkout follows documented setup and passes network-free test execution after dependency installation. A successful CI run produces a build artifact.

This is a single-user static HTML audit for IPv4-accessible, UTF-8 public pages. Findings are limited to the response inspected. Future extensions include rendered-page analysis, sitemap audits, provider evaluations and, before hosting, authentication, per-user quotas and isolated outbound networking.

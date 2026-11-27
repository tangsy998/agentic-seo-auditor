# Agentic SEO Auditor project specification

## Objective and scope

Build a 2–3 day local portfolio demo that shows the boundary between deterministic analysis, model judgment, and human approval. In an interview, trace one finding from HTML to an evidence ID, a tool call, a validated draft, a human decision, and an export. Show how the system behaves when the model fails.

The MVP audits one user-supplied public HTTP(S) page per request. It provides one React screen for submission, findings, recommendation review, and export. Use one sequential workflow, one agent, one read-only tool, one SQLite file, and one plain-text report. Defer crawling, headless rendering, accounts, job queues, streaming, agent memory, multiple models, SEO scoring, and cloud deployment.

## Architecture and requirements

1. **React and Express.** A Vite dev proxy serves same-origin API requests during development. The built Express server serves the bundled frontend and API on loopback. Use a single in-flight audit per process and return a retryable busy error for concurrent submissions. Keep audit creation synchronous with a 35-second end-to-end deadline. Review and export are separate requests.
2. **Retrieve and extract.** The server fetches bounded static HTML. Cheerio extracts the first title, meta description, canonical href, H1 count, image counts and a short normalized body excerpt after removing script, style, template and noscript content. Cap stored metadata at 300 characters per field and the transient excerpt at 1,000 characters. Treat blank title and description as missing. Count images with an absent `alt` attribute separately from images with an explicitly empty value.
3. **Check.** Pure rules report missing title, missing description, missing canonical href, zero or multiple H1 elements, and images missing the `alt` attribute. A missing canonical and multiple H1 elements are review signals. Each hit has a stable ID within the audit and bounded observed evidence. Findings describe the fetched HTML and make no ranking or indexing predictions.
4. **Recommend.** Compose Mastra steps for retrieval and extraction, checks, and draft validation. For nonempty findings, a single agent receives the finding IDs and uses `getFindingEvidence` to look up one or more IDs from the current audit. Its scoped context comes from the server and exposes no other audit, network, file, or write access. Skip AI on an empty finding list. Start with a 20-second AI deadline, four model steps, a 1,200-output-token limit, and no automatic retries. Require an observed successful tool call and verify that every cited finding was returned during that run. Persist successful output only after validation.
5. **Persist and review.** Save the audit and its recommendations atomically after checks and the AI attempt. On model failure, timeout or invalid output, save deterministic findings with an explicit AI failure code and zero recommendations. Fetch failures produce a typed API error and no saved audit. The UI shows loading, empty, failure and stale-review states. Reopen the last audit after refresh using its ID in the URL. Edits return items to pending, requiring explicit reapproval.
6. **Export.** Generate a UTF-8 `text/plain` attachment from a consistent read of the audit and current approved recommendations, including their cited observations. Use a filename based on the server-generated audit ID. Exclude pending and rejected items. A later review decision affects the next export. Display status, duration and request ID in local diagnostic logs without logging raw content.

## Data and validation

Use two SQLite tables with foreign keys enabled. Store the bounded findings together as JSON with the audit. Use server-generated UUIDs, UTC ISO timestamps, and stable check keys as finding IDs.

| Record | Fields |
| --- | --- |
| Audit | `id`, `sourceUrl`, `finalUrl`, `createdAt`, `mode` (`live` or `fixture`), `metadata`, `findings`, `aiStatus` (`completed`, `skipped`, `failed`), nullable `aiErrorCode` |
| Finding | `id`, `check`, `observed` (short server-generated observation, max 300 characters) |
| Recommendation | `id`, `auditId`, `title`, `action`, `priority` (`high`, `medium`, `low`), `findingIds`, `status` (`pending`, `approved`, `rejected`), `revision` (starts at 1), `updatedAt` |

URLs stored and displayed in audit records omit queries and fragments. The model schema accepts only `title` (1–100 characters), `action` (1–500), `priority`, and unique `findingIds` (1–3), with trimmed nonblank plain text. Accept one to five drafts after a successful nonempty audit. Reject the entire batch for schema violations, duplicate normalized title/action pairs, unknown or unobserved finding IDs, or missing tool use. Use stored observations in the report. Evidence linkage verifies provenance. The reviewer assesses whether the recommendation follows from that evidence.

## API contract

JSON mutation bodies use strict schemas and a 16 KiB parser limit. Return errors as `{ error: { code, message, requestId } }` with safe messages. Audit responses include `recommendations` and the audit fields above.

| Method and path | Contract |
| --- | --- |
| `POST /api/audits` | `{ url }` in live mode or `{ fixture: "sample" }` when the server is configured for fixture mode. Return `201` and the audit, including partial success when only AI fails. |
| `GET /api/audits/:auditId` | Return `200` and the saved audit or `404`. |
| `PATCH /api/audits/:auditId/recommendations/:id` | Accept `{ decision: "approved" \| "rejected", expectedRevision }` or `{ title, action, expectedRevision }`. Return `200` and the updated record. Reject cross-audit IDs with `404` and stale revisions with `409`. Compare and increment revision atomically. An edit preserves evidence and priority and sets status to pending. |
| `GET /api/audits/:auditId/report` | Return `200` with a plain-text attachment, `404` for an unknown audit or `409 NO_APPROVED_RECOMMENDATIONS` when there is nothing to export. |

Use `400` for malformed bodies and invalid or disallowed URLs, `413` for oversized requests, `415` for unsupported mutation media types, `429 AUDIT_BUSY`, `502 FETCH_FAILED` for DNS/upstream errors, oversized upstream responses or unsupported content, `504 FETCH_TIMEOUT`, and `500 INTERNAL_ERROR` for unexpected server failures. Set `Cache-Control: no-store` on audit APIs.

## Security and operational limits

- Accept only absolute HTTP(S) URLs, max 2,048 characters, with default scheme ports and no userinfo. Reject IP literals and local or special-use hostnames. Resolve IPv4 only for this MVP. Block nonpublic, loopback, private, link-local, reserved, multicast and shared address space. Fail closed on missing or disallowed results. Connect exclusively to an approved address from that resolution while retaining the original HTTP Host and HTTPS certificate identity. Disable implicit proxying, connection reuse and secondary resolution for this transport. Apply the complete policy on each of at most two manual redirects and block HTTPS downgrades. [Node HTTPS API](https://nodejs.org/docs/latest-v24.x/api/https.html) · [IANA IPv4 special-purpose registry](https://www.iana.org/assignments/iana-ipv4-special-registry/)
- Limit retrieval to 10 seconds total including DNS, redirects and body reading, and 1 MiB streamed HTML. Request identity encoding and reject compressed payloads. Require a successful `text/html` response and decode UTF-8 only. Fetch no subresources and send no cookies or credentials. Abort or close resources when limits are exceeded.
- Bind UI and API to loopback. Allow only expected local Host values and same-origin browser mutations, require JSON for mutations, and leave cross-origin access disabled. Keep `OPENROUTER_API_KEY`, SQLite data and local environment files out of Git and client bundles. Send only bounded evidence to OpenRouter. Treat content in tool responses as data, show untrusted strings as text, and avoid HTML report rendering.

## Technology choices and verification

Official references reviewed November 27, 2026. Versions below are planned major lines. Choose stable compatible patches during bootstrap after checking package engines and peers. Pin the Node patch in local setup and CI, and commit an npm lockfile. Validate the full Mastra/provider/Zod tuple with a smoke test before building the UI.

| Choice | Planned API and rationale |
| --- | --- |
| Node 24, Express 5 | One server. Use `express.json`, async routes and final error middleware. Use Node HTTP(S) requests with controlled address lookup. [Node 24](https://nodejs.org/docs/latest-v24.x/api/) · [Express API](https://expressjs.com/en/5x/api/) |
| React 19, Vite 8, TypeScript 6 | A small client using the `react-ts` template and explicit strict checks. [React 19](https://react.dev/blog/2026/09/09/react-19-3) · [Vite 8](https://vite.dev/blog/announcing-vite8.html) · [TypeScript 6](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html) |
| Mastra core 1, OpenRouter AI SDK provider | Use `createStep`, `createWorkflow`, `Agent.generate`, `createTool` and `createOpenRouter`. Use `structuredOutput` and local validation. Select the adapter patch by peer compatibility and set a concrete `OPENROUTER_MODEL` only after confirming tool calling and structured output together on the selected route. [Workflow](https://mastra.ai/docs/workflows/overview) · [Agent](https://mastra.ai/reference/agents/generate) · [Tool](https://mastra.ai/reference/tools/create-tool) · [OpenRouter integration](https://openrouter.ai/docs/guides/community/mastra) · [Structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs) |
| Cheerio 1, Zod 4 | Parse already retrieved HTML with `load`. Use `safeParse` at HTTP and model boundaries. [Cheerio](https://cheerio.js.org/docs/basics/loading/) · [Zod](https://zod.dev/basics) |
| SQLite via `node:sqlite` | `DatabaseSync` and prepared statements avoid a separate database service or ORM. Synchronous operations suit the bounded local workload. [Node SQLite](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html) |
| Vitest 4, Supertest 7, GitHub Actions | Test pure logic and use `request(app)` for route integration. Run `npm ci`, typecheck, tests and build on PRs and pushes, then package the successful build as a workflow artifact. [Vitest](https://vitest.dev/guide/) · [Supertest](https://github.com/forwardemail/supertest) · [GitHub Actions](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs) |

## MVP acceptance and limitations

- A permitted public URL yields metadata and deterministic findings. Disallowed targets and redirect hops are blocked before a connection, and limits produce typed errors.
- A live agent call demonstrates evidence lookup and valid proposals, and provider failure or invalid output leaves findings visible with no drafts. A fixture run reproduces review and export offline with no API key after dependency installation.
- Review decisions persist across restart. Edited items need reapproval, stale updates fail, and the report contains exactly the current approved set and its evidence.
- A clean checkout follows documented setup and passes network-free test execution after dependency installation. A successful CI run produces a build artifact.

This is a single-user static HTML audit for IPv4-accessible, UTF-8 public pages. Findings are limited to the response inspected. Future extensions include rendered-page analysis, sitemap audits, provider evaluations and, before hosting, authentication, per-user quotas and isolated outbound networking.

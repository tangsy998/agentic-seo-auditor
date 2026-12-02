# Technical demo

## Start an isolated demo

Use Node.js 24.22.3 or a newer Node 24 release and npm 11. Follow the [PowerShell or POSIX quick start](../README.md#quick-start) to run `npm ci`, set `AI_MODE=mock`, assign a fresh temporary `AUDIT_DB_PATH`, and run `npm run dev`. Keep the same shell and database path for the restart step. No AI key is needed. The browser audit still fetches public HTML, so it needs network access.

## Walkthrough

1. Open <http://127.0.0.1:5173> and submit `https://example.com/`. If its current HTML yields fewer than two recommendations, choose another public static HTML page with actionable findings.
2. Inspect the six deterministic findings and their evidence. Confirm **Mock mode** and zero model calls. A page with no eligible actions can legitimately show **skipped**.
3. Approve one recommendation and reject another. Check the recommendation evidence and review history.
4. Edit the approved recommendation and save. Confirm it returns to Pending and retains the original content and evidence. Reapprove it.
5. Download Markdown and JSON. Confirm the approved section contains the reapproved edit, excludes rejected and pending items, and identifies mock versus human-edited content.
6. Stop the server with Ctrl+C and rerun `npm run dev` from the same shell. Open the saved audit from history and confirm the review decisions and timestamps persisted.
7. Run `npm run eval` from the repository root. Inspect the new Markdown and JSON paths printed in the terminal. Expect 12 mock fixture cases, 13 simulated scenarios and offline acceptance PASS. This fully offline workflow exercises the pipeline through the CLI. The browser has no built-in offline fixture mode.

## Screenshot walkthrough

### Extracted HTML and deterministic findings

Cheerio extracts the submitted and final URLs, HTTP status, metadata, and visible text from static HTML. Empty sections show what the parser found in this response.

![Extracted Example Domain webpage information with HTTP 200, viewport, and a visible text excerpt](screenshots/06-extracted-webpage-information.webp)

The six deterministic checks show the observed values and flag contextual review where appropriate.

![Six SEO finding cards for Example Domain showing pass, issue, and review statuses with evidence](screenshots/01-seo-findings.webp)

### Mock execution and human review

The mock metrics show no model and zero model calls. Provider token usage and cost are unavailable because this audit did not contact a live model.

![Mock execution metrics showing zero model calls and unavailable provider token and cost measurements](screenshots/02-ai-execution-metrics.webp)

The review card shows the human edit, original mock recommendation, and supporting finding. Its history records approval, the edit returning the item to Pending, and reapproval.

![Approved human edit alongside the original mock recommendation and its review history](screenshots/03-human-review.webp)

### Persistent audit history

SQLite stores each audit and its review state. The history shows separate mock audits of the same public URL with different review counts.

![Saved Example Domain audits with pending, approved, and rejected recommendation counts](screenshots/04-audit-history.webp)

### Historical live evaluation

This image shows the recorded Phase 5 live evaluation, separate from the Phase 7 mock browser walkthrough. It reports 12 fixtures, 9 AI completions, and 13 grounded actions, alongside latency, token usage, and provider-reported cost. Run `npm run eval` to reproduce the offline checks without a key. [Evaluation methodology and limitations](evaluation.md)

![Historical Phase 5 live report showing 12 successful fixture cases, 13 grounded actions, and measured provider usage](screenshots/05-evaluation-results.webp)

## Expected results and troubleshooting

| Check                 | Expected result or recovery                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial submission    | Six deterministic checks, evidence, and a saved audit. A target must serve supported static HTML over public IPv4.                                                                                |
| Pending after edit    | The new wording needs approval. The original remains visible.                                                                                                                                     |
| Exports               | With no approved items, approve an item before downloading. A stale review can be resolved by reopening or refreshing the audit.                                                                  |
| History after restart | Keep the same `AUDIT_DB_PATH` and use a file path. In-memory SQLite does not persist through a restart.                                                                                           |
| Startup fails         | Run `npm run check:runtime` and confirm the active Node executable. PowerShell can use `npm.cmd`. Check the loopback port and stop the previous process before switching to the production build. |
| Web retrieval fails   | Try another public HTML page. Local URLs, IPv6-only hosts, unsupported content and blocked redirects are outside the retrieval policy. Use `npm run eval` without external access.                |

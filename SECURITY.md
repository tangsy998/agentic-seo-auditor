# Security policy

## Supported deployment

Agentic SEO Auditor is a local, single-user MVP. Keep the web and API listeners on loopback. Mock AI is the default. Operate the application under a trusted OS account and keep checkout files, credentials, SQLite data, and generated artifacts private.

GitHub hosts the source and automated checks. The supported application deployment remains local and single-user. Hosted checks use fixtures and simulated providers without live AI credentials. [Publication and verification](docs/publication.md)

## Assets and trust boundaries

| Boundary                             | Untrusted input                                          | Assets and controls                                                                                                                                       |
| ------------------------------------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser or local client → Express    | URLs, JSON, route IDs, pagination and edits              | Local Host and Origin checks, browser Fetch Metadata checks, Zod validation, and bounded JSON.                                                            |
| Express → target site                | DNS responses, redirects, headers and HTML               | Public IPv4 policy, connection pinning, TLS verification, redirect and resource limits.                                                                   |
| Web observations → Mastra/OpenRouter | Page metadata, excerpts, model output and tool arguments | Three scoped read-only tools, server-owned action catalog, independent structured-output and evidence validation, and bounded request and response sizes. |
| Express → SQLite                     | Audit outputs and human review mutations                 | Prepared statements, foreign keys, transactions, revision checks, and immutable original recommendations.                                                 |
| SQLite → browser and downloads       | Stored page and edited text                              | React text rendering, browser hardening headers, Markdown escaping, JSON serialization, and approved-only attachments.                                    |
| Source and evaluation tooling        | Dependencies, local configuration, generated evidence    | Lockfile and runtime pin, ignored local data, synthetic test providers, offline-by-default evaluation, and explicit live authorization.                   |

## Web retrieval and SSRF

Only HTTP and HTTPS on standard ports are accepted. Credentials, IP literals, and local or special-use hostnames are rejected. Each redirect receives its own DNS policy check. All returned addresses must be public IPv4 according to the policy. The connection dials a validated address directly, keeping the URL hostname for HTTP Host, TLS SNI, and certificate verification. IPv6-only targets and HTTPS downgrades are rejected. Retrieval allows at most two redirects, a 10-second overall deadline, and 1 MiB of uncompressed UTF-8 HTML. Cheerio parses HTML without running scripts or loading subresources. [Node HTTPS reference](https://nodejs.org/api/https.html)

## AI, credentials, and costs

Page text and model output are untrusted. The agent can inspect only the current audit through bounded read-only tools. It has no arbitrary file, credential, database, shell, or network tools. Mastra's final stage disables tools. The backend rejects invalid structured output and recommendations that do not match eligible, observed evidence. Unread, invented, unrelated, and duplicate references fail validation. Offline tests exercise both malicious text reaching the simulated provider and rejection of unsupported output or tools. These checks do not establish general prompt-injection immunity.

Keep `OPENROUTER_API_KEY` server-side in a local ignored environment file or shell environment. Vite does not expose custom environment prefixes to client code. Live mode requires a valid configuration and key and refuses the Node setting that disables TLS certificate checks. Provider failures return safe error codes while retaining deterministic findings and never silently use mock recommendations.

One audit runs at a time per API process. Configured model steps, tool calls, cumulative input bytes, output tokens, and deadlines bound live execution. Each provider HTTP response is limited to 1 MiB before SDK parsing. Live evaluation requires explicit authorization and budgets. Request and cost controls do not guarantee a hard billing ceiling, and timeouts cannot undo provider usage already processed.

## Database and reports

The default local database is plaintext. API reads and mutations validate UUIDs and scope recommendation access to its audit. Prepared statements, foreign keys, transaction boundaries, and optimistic revisions enforce review integrity. Reports include only approved actions and identify original content and human edits. Download names use validated UUIDs. JSON and Markdown are served as attachments with `nosniff`. Production sends a same-origin resource policy through CSP and denies framing. The development server also denies framing. The audit API rejects cross-site and same-site browser requests when Fetch Metadata identifies a different origin. [Fetch Metadata](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Fetch_metadata)

## Limits and public deployment prerequisites

Phase 6 remediated the critical Windows batch-file command injection advisory by updating the runtime and development trees to `cross-spawn@7.1.2`. Full and runtime-only npm audits each reported zero known vulnerabilities after remediation. This is a point-in-time result. [Dependency remediation and verification](docs/security-review.md#dependency-remediation)

A local process or browser extension running with the operator's permissions can access the local service and files. Browser headers are defense in depth and are not authentication. The DNS policy cannot know how a particular organization routes globally numbered addresses. The parser and SQLite run in the application process, and a hostile page can still consume resources within the configured limits. SQLite files, local reports, and model observations need operator-managed privacy and retention. The provider receives bounded observations in live mode.

Before exposing the service beyond loopback, require authentication and per-resource authorization, tenant isolation, CSRF and origin policy, throttling and quotas, independent egress restrictions, isolated retrieval and parser workloads, credential and storage controls, privacy and retention policy, monitoring, and a current dependency and deployment review.

## Reporting a vulnerability

Use the repository's private vulnerability reporting feature if enabled, or an established private channel to the maintainer. Provide affected versions or commit IDs, impact, and minimal reproduction steps using synthetic data. Keep credentials, stored audit content, and exploit details out of public issues. Coordinate disclosure with the maintainer.

[Phase 6 review and test evidence](docs/security-review.md)

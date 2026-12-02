# Architecture

## System

```mermaid
flowchart LR
    Browser["React UI"] --> Express["Express REST API"]
    Browser -.-> Contracts["Shared Zod + TypeScript"]
    Express -.-> Contracts
    Express --> Fetcher["Public IPv4 retrieval"]
    Fetcher --> Target["Target website"]
    Fetcher --> Extract["Cheerio extraction"]
    Extract --> Checks["Deterministic findings"]
    Checks --> Service["Recommendation service"]
    Service --> Mock["Mock selector"]
    Service --> Agent["Mastra"]
    Agent --> Provider["OpenRouter adapter"]
    Service --> Validate["Zod and evidence checks"]
    Validate --> SQLite[("SQLite")]
    Express --> Review["Review and report routes"]
    Review --> SQLite
```

The React app uses relative same-origin API URLs. Vite proxies requests during development. The production Express server serves the built frontend and API on loopback. `packages/shared` provides Zod contracts for requests and responses and inferred TypeScript types. Express validates inputs, including identifiers, review updates, and pagination.

| Endpoint                                                           | Responsibility                        |
| ------------------------------------------------------------------ | ------------------------------------- |
| `GET /api/health`                                                  | Process health                        |
| `POST /api/audits`                                                 | Fetch, analyze, and save an audit     |
| `GET /api/audits`                                                  | Paginated history                     |
| `GET /api/audits/:auditId`                                         | Saved audit                           |
| `PATCH /api/audits/:auditId/recommendations/:id`                   | Review or edit with expected revision |
| `GET /api/audits/:auditId/recommendations/:id/history`             | Paginated review events               |
| `GET /api/audits/:auditId/report?format=markdown` or `format=json` | Approved-only attachment              |

## Audit and AI sequence

```mermaid
sequenceDiagram
    participant UI as React
    participant API as Express
    participant Page as Retriever and Cheerio
    participant AI as Recommendation service
    participant OR as OpenRouter
    participant DB as SQLite
    UI->>API: POST audit URL
    API->>Page: Validate, pin address, fetch, extract
    Page-->>API: Structured HTML observations
    API->>API: Compute six deterministic findings
    API->>AI: Assess eligible actions
    alt No eligible actions
        AI-->>API: Skipped
    else Mock mode
        AI-->>API: Select validated catalog actions
    else Live mode
        AI->>OR: Inspect current audit with scoped tools
        OR-->>AI: Tool selections
        AI->>OR: Request structured output with tools disabled
        OR-->>AI: Action IDs and finding references
        AI-->>API: Validated actions or safe failure
    end
    API->>DB: Save snapshot in one transaction
    API-->>UI: 201 with findings and AI outcome
```

The fetcher accepts HTTP and HTTPS on standard ports and rejects credentials, IP literals, and local hostnames. It resolves and checks all returned IPv4 addresses at each hop, dials a validated address directly, and retains the hostname for the HTTP Host header and HTTPS identity verification. It rejects unsafe redirects and HTTPS downgrades. Limits include two redirects, a ten-second retrieval deadline, and 1 MiB of uncompressed UTF-8 HTML. A retrieval failure returns an error before persistence. Cheerio parses static HTML without scripts or subresources.

The checks cover page title, meta description, image alt attributes, canonical, H1 count, and viewport. Findings include stable IDs, status, severity, and evidence. Some findings signal review because the correct action depends on context.

The live agent can use `inspectMetadata`, `inspectContent`, and `inspectFindings` on the current audit alone. It has no tools for arbitrary network, filesystem, credentials, database, shell, or publishing access. Page text is untrusted. Mastra asks OpenRouter for native structured output after the tool phase. Independent Zod and evidence checks reject unsupported catalog actions, invented or unread evidence, unrelated actions, and duplicates. The server supplies the final catalog wording.

The service bounds model requests, tool use, input bytes, requested output tokens, response bytes, and execution time. It records AI latency, model calls, tool calls, and provider token and cost totals when available. Provider errors, timeouts, and invalid output preserve deterministic findings with a safe AI failure status and no recommendations. Live failures never fall back to mock. Mock selection shares the catalog and validation without contacting OpenRouter.

## Persistence and review

```mermaid
stateDiagram-v2
    [*] --> Pending: create
    Pending --> Approved: approve
    Pending --> Rejected: reject
    Pending --> Pending: edit
    Approved --> Pending: edit or reopen
    Rejected --> Pending: edit or reopen
```

A mutation must include the expected revision. The transaction checks the revision and state, updates the current recommendation, and appends an event. A stale or illegal update returns 409. Audit-scoped identifiers prevent cross-audit review. Original content and finding references remain immutable. Human edits are stored separately and return the item to Pending.

```mermaid
erDiagram
    AUDITS ||--o{ FINDINGS : contains
    FINDINGS ||--o| RECOMMENDATIONS : supports
    RECOMMENDATIONS ||--o{ REVIEW_EVENTS : records
    AUDITS {
        text id PK
        text page_json
        text ai_status
        text metrics_json
    }
    FINDINGS {
        text audit_id PK, FK
        text check_id PK
        text finding_json
    }
    RECOMMENDATIONS {
        text id PK
        text audit_id FK
        text check_id FK
        text original_json
        text edited_title
        text edited_action
        text status
        int revision
    }
    REVIEW_EVENTS {
        text recommendation_id PK, FK
        int revision PK
        text action
        text occurred_at
    }
```

The recommendation foreign key is the pair `(audit_id, check_id)`. A uniqueness constraint permits at most one recommendation per finding in an audit. Review events use `(recommendation_id, revision)` as their primary key. The diagram shows selected columns. SQLite foreign keys and prepared statements support integrity. Saved history, review, and export operate on stored data without fetching webpages or invoking AI again.

Reports use one saved snapshot. They include only approved actions with evidence and review metadata, identify any human edits, and distinguish mock selection from live AI. No approvals yields 409. Markdown escapes untrusted text, and JSON preserves structured fields.

## Engineering trade-offs

| Decision                                      | Benefit and cost                                                                                                                  |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Deterministic observations plus LLM selection | Reproducible facts and contextual prioritization. The agent does not measure ranking impact.                                      |
| Controlled action catalog                     | Limits unsupported output and makes evidence validation testable. Advice cannot extend beyond the catalog.                        |
| Node's bundled SQLite                         | One local file and transactional updates without a database service. Synchronous access and plaintext data suit this local scope. |
| Static HTML extraction                        | Smaller attack surface and predictable resource use. Pages that need JavaScript rendering are outside scope.                      |
| Mock and live paths                           | Mock is repeatable and free of model calls. Live exercises actual tool choice and can fail or incur costs.                        |
| Human approval                                | Reviewers control exports. The app performs no automatic website changes.                                                         |

Potential future work includes rendered-page analysis or additional evaluation datasets. A public deployment would require independent security and architecture work. [Security policy](../SECURITY.md)

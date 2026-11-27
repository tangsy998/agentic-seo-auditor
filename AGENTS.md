# Repository instructions

## Before each task

- Read [PROJECT.md](PROJECT.md) and [PLAN.md](PLAN.md). Identify the applicable task and its acceptance criteria before editing.
- Keep changes within the requested phase and check for existing work. The documentation phase authorizes only the four planning files.

## Coding and architecture

- Use strict TypeScript and ESM. Prefer explicit domain types inferred from shared Zod schemas where they cross boundaries. Keep browser imports free of server code and secrets.
- Keep Express handlers thin. Keep retrieval, parsing, deterministic rules, agent integration, validation, and persistence independently testable. Keep SEO rules pure and reusable by live and fixture modes.
- Create the Express app separately from the listener. Inject the resolver, transport, and recommendation generator at the relevant seams. Use parameterized SQLite statements and transactions for multi-record changes.
- Prefer small, reviewable changes. Add dependencies only for an identified need. Verify APIs, engine ranges and peer dependencies in official docs and package metadata, then commit the npm lockfile.

## Security and reliability

- Implement the URL, address validation, connection binding, redirect, resource limit, and loopback controls in PROJECT.md before enabling live retrieval. Keep network access out of the agent tool.
- Treat webpage text and model responses as untrusted data. Keep keys server-side, render text safely, minimize evidence sent to the provider, and validate tool inputs, model output, and review mutations at their boundaries.
- Preserve approval and evidence invariants. Redact secrets, URL queries, raw HTML, model prompts and stack traces from client errors and routine logs.

## Testing and AI-assisted work

- Use Vitest for pure rules and boundary tests and Supertest for API integration. Use bundled fixtures, mocked external boundaries, and isolated SQLite databases. Keep live network and paid calls out of CI.
- Give AI assistants a bounded task and its acceptance criteria. Review generated diffs, tests, package choices, and security-sensitive behavior manually. Verify cited APIs against primary sources. Keep credentials and private data out of prompts.
- Record commands and actual outcomes. Disclose skipped checks and unresolved compatibility or security issues. Never report generated tests or features as verified without evidence.

## Definition of done

- The task satisfies its acceptance criteria through the normal entry point, including applicable failure paths, with focused verification.
- For implementation tasks, run the relevant tests, typecheck and build. For documentation tasks, check completeness, links, and consistency with the repository state.
- After each task, update PLAN.md progress and verification notes. Update PROJECT.md when an agreed contract or architecture changes and README.md when setup, usage, or feature availability changes. Mark items complete only after verification.

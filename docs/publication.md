# Publication and hosted verification

The Agentic SEO Auditor source was published to GitHub at commit `438f37b`. The supported application remains a local, single-user MVP that binds to loopback. [Published repository](https://github.com/tangsy998/agentic-seo-auditor)

## Publication results

- All nine existing commits were published and attributed to the intended GitHub account.
- GitHub recognized the [MIT License](../LICENSE).
- The README and its Mermaid architecture diagram rendered correctly on GitHub.
- All six demonstration screenshots were present in the published repository. [Screenshot walkthrough](demo.md#screenshot-walkthrough)

Historical evaluation results retain their original development commit references. The Phase 5 reports recorded the Phase 4 base HEAD `1b04081` while the evaluation changes were still uncommitted. [Historical evaluation results](evaluation.md#verified-historical-results)

## Hosted Linux verification

Checks #1 passed at published commit `438f37b` in 2 minutes and 5 seconds. The workflow ran the runtime check, `npm ci`, formatting, lint, typecheck, tests, build, and the default offline evaluation. [GitHub Actions](https://github.com/tangsy998/agentic-seo-auditor/actions)

| Check                         | Result                                                            |
| ----------------------------- | ----------------------------------------------------------------- |
| Runner                        | Ubuntu 26.04.1 LTS, GitHub Actions runner 2.338.2                 |
| Runtime compatibility         | Passed                                                            |
| Vitest                        | 120 tests passed across 10 files in 3.75 seconds                  |
| Offline dataset               | `seo-fixtures-v1`                                                 |
| Mock fixtures                 | Exact findings in all 12 cases                                    |
| Simulated provider            | Exact findings in all 13 scenarios, with all 12 expected failures |
| Unexpected execution outcomes | 0                                                                 |
| Offline acceptance            | PASS                                                              |

The hosted run used fixtures and simulated providers. GitHub Actions did not run live AI evaluation. The operator verified the mock browser workflow separately on Windows. [Windows browser observations](../PROJECT.md#phase-4-verification)

## Local data and source privacy

- The lockfile is tracked and `.nvmrc` pins Node 24.22.3. Runtime scripts do not require ignored tooling.
- Ignore rules cover local environment files, SQLite databases and sidecars, evaluation output, tooling, npm caches, dependencies, builds, and generated reports. `.env.example` has safe defaults and an empty key. Keep actual credentials in ignored local configuration or outside the checkout.
- The pre-publication scan reported no matches for the checked OpenRouter, GitHub, AWS access-key, and private-key patterns in tracked content and reachable commits. The scan covered known patterns only.

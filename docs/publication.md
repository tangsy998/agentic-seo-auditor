# Publication checklist

The source can be prepared for GitHub separately from running the application. Public application deployment is outside the supported scope.

## Local review

- The lockfile is tracked. `.nvmrc` pins Node 24.22.3, package engines allow `>=24.22.3 <25` and npm 11, and CI uses `npm ci`. Runtime scripts do not require ignored tooling.
- CI uses fixture tests, fake provider transports, and default offline evaluation. It does not run live evaluation or require a model key. Hosted GitHub Actions and Linux execution have yet to be verified.
- Ignore rules cover local environment files, SQLite databases and sidecars, evaluation output, tooling, npm caches, dependencies, builds, and generated reports. `.env.example` has safe defaults and an empty key. Keep actual credential material outside the checkout or in ignored local configuration.
- A path-only scan of tracked content and reachable Git commits found no matches for the checked OpenRouter, GitHub, AWS access-key, and private-key formats. This scan covers known patterns only. Review new staged changes and any capture assets before publishing.

## Operator decisions and steps

1. Decide whether and under what terms to publish. There is no license file. A public repository without a license does not grant general reuse rights. Options include leaving the source unlicensed, choosing a permissive license such as MIT or Apache-2.0, or choosing a copyleft license such as GPL if its distribution terms fit the intent. The operator should review the terms and make the licensing and ownership decisions. [GitHub licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)
2. Review the Phase 7 diff and the six operator-captured images in the [demo walkthrough](demo.md#screenshot-walkthrough). Stage only the intended source, documentation, and reviewed screenshots. Keep generated reports, local storage, and credentials out of Git.
3. Commit the reviewed source and documentation. Create a GitHub repository, configure its remote, and push only after deciding on visibility and license terms.
4. Confirm README links and Mermaid rendering on GitHub. Inspect the first hosted Actions run before reporting it as passing. Verify Linux separately if the hosted result is unavailable. [GitHub Mermaid guidance](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams)

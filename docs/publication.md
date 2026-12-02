# Publication checklist

The source can be prepared for GitHub separately from running the application. Public application deployment is outside the supported scope.

## Local review

- The lockfile is tracked. `.nvmrc` pins Node 24.22.3, package engines allow `>=24.22.3 <25` and npm 11, and CI uses `npm ci`. Runtime scripts do not require ignored tooling.
- CI uses fixture tests, fake provider transports, and default offline evaluation. It does not run live evaluation or require a model key. Hosted GitHub Actions and Linux execution have yet to be verified.
- Ignore rules cover local environment files, SQLite databases and sidecars, evaluation output, tooling, npm caches, dependencies, builds, and generated reports. `.env.example` has safe defaults and an empty key. Keep actual credential material outside the checkout or in ignored local configuration.
- A path-only scan of tracked content and reachable Git commits found no matches for the checked OpenRouter, GitHub, AWS access-key, and private-key formats. This scan covers known patterns only. Review new staged changes and any capture assets before publishing.

## License and email privacy

The operator selected the [MIT License](../LICENSE), with a 2026 copyright notice using the existing Git author name. The repository's configured email is a GitHub noreply address. Existing commits still record non-noreply addresses for both author and committer. Review and approve the proposed identity rewrite before publishing the existing history.

### Proposed history rewrite

1. Keep a private backup of the original repository and preserve the local evaluation reports separately. Use a fresh disposable clone made from local Git data. Keep the backup and any identity mapping outside the publishable checkout.
2. After approval, use `git filter-repo` with a private mailmap to replace the historical author and committer emails with the confirmed noreply address while retaining names. Use `--preserve-commit-hashes`, `--preserve-commit-encoding`, `--prune-empty never`, and `--prune-degenerate never` to preserve messages, encoding, and topology. The hash-preservation option keeps hash references in messages. Rewritten commits themselves receive new IDs. [git-filter-repo documentation](https://github.com/newren/git-filter-repo/blob/main/Documentation/git-filter-repo.txt)
3. Save the old-to-new commit map and compare each original and rewritten file tree, commit message, and mapped parent sequence. Check all publishable refs for remaining non-noreply identities. Keep historical evaluation reports unchanged, and document the original base HEAD and its rewritten equivalent so the old run provenance remains interpretable. The historical HEAD still identifies a base commit and cannot identify uncommitted evaluation changes exactly.

## Operator steps

1. Complete the approved identity rewrite and review its verification before publishing.
2. Review the Phase 7 diff and the six operator-captured images in the [demo walkthrough](demo.md#screenshot-walkthrough). Stage only the intended source, documentation, and reviewed screenshots. Keep generated reports, local storage, and credentials out of Git.
3. Commit the reviewed source and documentation. Create a GitHub repository, configure its remote, and push only after deciding on visibility and license terms.
4. Confirm README links and Mermaid rendering on GitHub. Inspect the first hosted Actions run before reporting it as passing. Verify Linux separately if the hosted result is unavailable. [GitHub Mermaid guidance](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams)

# Development

## Build

Install [Bun](https://bun.com/docs/installation) 1.4.2 or newer and run `bun install --frozen-lockfile`. Use `bun run build` to build both targets, or `bun run build:tampermonkey` and `bun run build:puppeteer` to build them individually.

| Source | Role |
| --- | --- |
| [`snap/testing-blocks.xml`](../snap/testing-blocks.xml) | Snap! library with `expect`, `tests`, `run`, and `test report`. Import it directly into Snap! or use the userscript button. |
| [`src/core/`](../src/core/) | Shared Snap! runtime, standalone grader generation, and grading result validation. |
| [`src/puppeteer/`](../src/puppeteer/) | Commander CLI and headless Chrome runner for single assignments and batches. |
| [`src/tampermonkey/`](../src/tampermonkey/) | Userscript, Tampermonkey metadata, editor hooks, and test report review. |

The generated JavaScript files live in `dist/`. Run `bun run typecheck` to check the TypeScript source.

Run `bun run lint` to check lint rules and import order. `bun run format` formats files and sorts imports. `bun run format:check` checks both without writing changes.

The editor integration uses internal methods beyond the [documented Snap! API](https://github.com/jmoenig/Snap/blob/master/docs/API.md). If Snap! changes one of these methods, the affected feature reports the missing capability. Exported JavaScript graders run in the Snap! page context and should come from a source you trust.

For manual review during development, install `dist/snap-grading-review.user.js` in Tampermonkey after building. See the [README](../README.md#author-tests-and-review-in-snap) for the review workflow.

## Publish a release

The [release workflow](../.github/workflows/publish-userscript.yml) builds from the tagged commit when a GitHub release is published, attaches `snap-grading-review.user.js` and `testing-blocks.xml`, and appends the [install and update instructions](../.github/release-notes.md) to the release notes. Tags such as `1.6.1` and `v1.6.1` both build with `@version 1.6.1`.

The release build adds `@updateURL` and `@downloadURL` pointing to the `snap-grading-review.user.js` asset on the repository's **Latest** release. Install from that asset to receive updates from a publicly accessible repository.

To produce the same release build locally, supply the tag and asset URL explicitly:

```sh
bun run build:tampermonkey --version v1.6.1 \
  --update-url https://github.com/OWNER/REPO/releases/latest/download/snap-grading-review.user.js
```

If the repository uses immutable releases, attach the local userscript build and `snap/testing-blocks.xml` to a draft before publishing. GitHub locks asset uploads on immutable releases once published.

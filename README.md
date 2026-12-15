# Snap! Autograder

Write a suite in Snap!, then review submissions in the editor or grade a folder of project exports with Puppeteer. Both tools run the same Snap! grading code.

## Build

Install [Bun](https://bun.com/docs/installation) 1.4.2 or newer. Bun installs dependencies, builds both targets, and runs the Puppeteer CLI. `bun run build` builds both targets without installing project dependencies. Use `bun run build:tampermonkey` or `bun run build:puppeteer` to build one target.

| Source | Role |
| --- | --- |
| [`snap/testing-blocks.xml`](snap/testing-blocks.xml) | Snap! library with `expect`, `tests`, `run`, and `test report`. Import it directly into Snap! or use the userscript button. |
| [`src/snap-runtime.ts`](src/snap-runtime.ts) | Checks the Snap! methods used to open projects, run test reporters, and read Snap! lists. |
| [`src/snap-editor.ts`](src/snap-editor.ts) | Checks and wraps the Snap! editor internals used by the toolbar, exporter, library import, and authoring tools. |
| [`src/grader.ts`](src/grader.ts) | Packages the standalone grader and validates the returned results with Zod. |
| [`src/tampermonkey.user.ts`](src/tampermonkey.user.ts) | Editor toolbar, authoring helpers, test suite export, and rubric review. The build embeds the shared grader and XML library. |
| [`src/tampermonkey.meta.txt`](src/tampermonkey.meta.txt) | Tampermonkey metadata that Bun places at the top of the generated userscript. |
| [`src/puppeteer.ts`](src/puppeteer.ts) | Batch CLI. The build embeds the shared grader. Each assignment's tests and block definitions come from its own exported grader file. |

The generated JavaScript files live in `dist/`. Run `bun install --frozen-lockfile`, `bun run typecheck`, and `bun test` to check the source and runtime validation.

The editor integration uses internal methods beyond the [documented Snap! API](https://github.com/jmoenig/Snap/blob/master/docs/API.md). If Snap! changes one of these methods, the affected feature reports the missing capability. Exported JavaScript graders run in the Snap! page context and should come from a source you trust.

## Author tests and review in Snap!

1. Install `dist/snap-grading-review.user.js` in Tampermonkey and open the [Snap! editor](https://snap.berkeley.edu/snap/snap.html).
2. Open **Autograder** in the Snap! toolbar and select **Add testing blocks**. Use `expect` rows inside `tests` to define a suite. `test report` runs the suite in Snap!.
3. Right-click `tests` or `test report` and choose **Export as autograder**. The downloaded `.js` file contains the assignment's tests and can run in both tools. **Export autograder as XML** produces the suite alone for use with the Puppeteer CLI. The testing library XML is for authoring.
4. For manual review, load the `.js` grader with **Load grader…**. Open a submitted project, select the target sprite or stage, and click **Grade open project**. Use **Copy rubric** or **Download rubric** to get the full results table.

Tampermonkey's menu has switches for each editor feature and a command to open the panel.

## Batch grading with Puppeteer

```sh
bun install --frozen-lockfile
bunx --bun puppeteer browsers install chrome
bun run build:puppeteer
bun dist/snap-grade.mjs assignment-autograder.xml submissions/ > report.json
```

The first argument can also be an existing `*-autograder.js` export. The second can be one full Snap! project export or a directory of project XML files. Pass the sprite or stage name as a third argument when the tests target it explicitly.

The CLI opens the hosted Snap! editor in headless Chrome and writes a JSON array with the test rows and summary for each project. A project that fails to load or grade gets an `error` entry, and the CLI continues with the remaining files. The process exits with a nonzero status if any project hits a grading error. Failed expectations appear in the test results.

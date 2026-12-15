# Snap! Autograder

Write a suite in Snap!, then review submissions in the editor or grade a folder of project exports with Puppeteer. Both tools run the same Snap! grading code.

## Build

Install [Bun](https://bun.com/docs/installation) 1.4.2 or newer. Bun installs dependencies, builds both targets, and runs the Puppeteer CLI. `bun run build` builds both targets without installing project dependencies. Use `bun run build:tampermonkey` or `bun run build:puppeteer` to build one target.

| Source | Role |
| --- | --- |
| [`snap/testing-blocks.xml`](snap/testing-blocks.xml) | Snap! library with `expect`, `tests`, `run`, and `test report`. Import it directly into Snap! or use the userscript button. |
| [`src/grader.js`](src/grader.js) | Shared code that runs an exported test suite inside Snap! and reads its results. |
| [`src/tampermonkey.user.js`](src/tampermonkey.user.js) | Editor toolbar, authoring helpers, test suite export, and rubric review. The build embeds the shared grader and XML library. |
| [`src/tampermonkey.meta.txt`](src/tampermonkey.meta.txt) | Tampermonkey metadata that Bun places at the top of the generated userscript. |
| [`src/puppeteer.mjs`](src/puppeteer.mjs) | Batch CLI. The build embeds the shared grader. Each assignment's tests and block definitions come from its own exported grader file. |

The generated files live in `dist/`.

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

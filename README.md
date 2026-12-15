# Snap! Autograder

Write a suite in Snap!, then review submissions in the editor or grade a folder of project exports with Puppeteer. Both tools run the same Snap! grading code.

## Build

Install [Bun](https://bun.com/docs/installation) 1.4.2 or newer and run `bun install --frozen-lockfile`. Use `bun run build` to build both targets, or `bun run build:tampermonkey` and `bun run build:puppeteer` to build them individually.

| Source | Role |
| --- | --- |
| [`snap/testing-blocks.xml`](snap/testing-blocks.xml) | Snap! library with `expect`, `tests`, `run`, and `test report`. Import it directly into Snap! or use the userscript button. |
| [`src/snap-runtime.ts`](src/snap-runtime.ts) | Checks the Snap! methods used to open projects, run test reporters, and read Snap! lists. |
| [`src/snap-editor.ts`](src/snap-editor.ts) | Checks and wraps the Snap! editor internals used by the toolbar, exporter, library import, and authoring tools. |
| [`src/grader.ts`](src/grader.ts) | Packages the standalone grader and validates the returned results with Zod. |
| [`src/tampermonkey.user.ts`](src/tampermonkey.user.ts) | Editor toolbar, authoring helpers, test suite export, and rubric review. The build embeds the shared grader and XML library. |
| [`src/tampermonkey.meta.txt`](src/tampermonkey.meta.txt) | Tampermonkey metadata that Bun places at the top of the generated userscript. |
| [`src/cli.ts`](src/cli.ts) | Commander CLI for grading one assignment or running a batch. |
| [`src/puppeteer.ts`](src/puppeteer.ts) | Runs each assignment's exported grader in headless Chrome. |

The generated JavaScript files live in `dist/`. Run `bun run typecheck` to check the TypeScript source.

The editor integration uses internal methods beyond the [documented Snap! API](https://github.com/jmoenig/Snap/blob/master/docs/API.md). If Snap! changes one of these methods, the affected feature reports the missing capability. Exported JavaScript graders run in the Snap! page context and should come from a source you trust.

## Author tests and review in Snap!

1. Install `dist/snap-grading-review.user.js` in Tampermonkey and open the [Snap! editor](https://snap.berkeley.edu/snap/snap.html).
2. Open **Autograder** in the Snap! toolbar and select **Add testing blocks**. Use `expect` rows inside `tests` to define a suite. `test report` runs the suite in Snap!.
3. Right-click `tests` or `test report` and choose **Export as autograder**. The downloaded `.js` file contains the assignment's tests and can run in both tools. **Export autograder as XML** produces the suite alone for use with the Puppeteer CLI. The testing library XML is for authoring.
4. For manual review, load the `.js` grader with **Load grader…**. Open a submitted project, select the target sprite or stage, and click **Grade open project**. Use **Copy rubric** or **Download rubric** to get the full results table.

Tampermonkey's menu has switches for each editor feature and a command to open the panel.

## Grade one assignment with Puppeteer

```sh
bun install --frozen-lockfile
bunx --bun puppeteer browsers install chrome
bun run build:puppeteer
bun dist/snap-grade.mjs grade assignment-autograder.xml submissions/ > report.json
```

`grade` accepts a `.js` or `.xml` autograder export and either one full Snap! project XML file or a directory of project XML files. Pass the sprite or stage name as the last argument if the tests target it explicitly. You can omit `grade` in existing shell scripts.

The CLI opens the hosted Snap! editor in headless Chrome and writes a JSON array with the test rows and summary for each project. A project that fails to load or grade gets an `error` entry, and the CLI continues with the remaining files. Grading errors set exit status `1`. Failed expectations appear in the test results and still produce exit status `0` when all projects finish grading.

## Grade several assignments in one browser

Create a JSON manifest with a unique `id` and a grader and submission paths for each assignment. `submissions` can contain project files, directories, or both. `sprite` is optional. Relative paths are resolved from the manifest's directory.

```json
{
  "assignments": [
    {"id": "factorials", "grader": "factorials.xml", "submissions": ["factorials/"]},
    {"id": "primes", "grader": "primes.js", "submissions": ["projects/one.xml", "projects/two.xml"], "sprite": "Turtle"}
  ]
}
```

```sh
bun dist/snap-grade.mjs batch batch.json > reports.json
```

The batch report contains one entry per assignment with its `id` and `submissions`. Each submission includes a manifest-relative `path` to distinguish projects with the same filename. If an assignment's grader or submission paths cannot be read, its entry contains `error` and the batch continues. One browser serves the batch, with a fresh browser context for each project.

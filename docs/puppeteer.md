# Batch grading with Puppeteer

The CLI grades Snap! project exports using test suites exported from the editor. Install [Bun](https://bun.com/docs/installation) 1.4.2 or newer and run these commands from the repository root.

## Grade one assignment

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

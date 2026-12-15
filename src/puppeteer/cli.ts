import {Command} from "commander";
import {readFile} from "node:fs/promises";
import {dirname, relative, resolve} from "node:path";
import * as z from "zod/mini";
import {gradeAssignments} from "./puppeteer.ts";

const nonempty = z.string().check(z.minLength(1));
const manifestSchema = z.strictObject({
  assignments: z
    .array(
      z.strictObject({
        id: nonempty,
        grader: nonempty,
        submissions: z.array(nonempty).check(z.minLength(1)),
        sprite: z.optional(nonempty),
      }),
    )
    .check(z.minLength(1)),
});

async function readManifest(path: string) {
  const source = await readFile(path, "utf8");
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch (error) {
    throw new Error(`Could not parse ${path} as JSON.`, {cause: error});
  }
  const parsed = manifestSchema.safeParse(value);
  if (!parsed.success) {
    const details = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "manifest"}: ${issue.message}`,
    );
    throw new Error(`Invalid batch manifest ${path}\n${details.join("\n")}`);
  }

  const ids = new Set<string>();
  const base = dirname(resolve(path));
  return parsed.data.assignments.map((assignment) => {
    if (ids.has(assignment.id)) throw new Error(`Duplicate assignment ID: ${assignment.id}`);
    ids.add(assignment.id);
    return {
      ...assignment,
      grader: resolve(base, assignment.grader),
      submissions: assignment.submissions.map((input) => resolve(base, input)),
    };
  });
}

const cli = new Command()
  .name("snap-grade")
  .description("Grade Snap! project exports and write JSON reports to stdout.");

cli
  .command("grade", {isDefault: true})
  .description("Grade one assignment using a Snap! autograder export")
  .argument("<grader>", "exported Snap! autograder (.js or .xml)")
  .argument("<submission>", "project XML or a directory of project XML files")
  .argument("[sprite]", "target sprite or stage name")
  .action(async (grader: string, submission: string, sprite?: string) => {
    const [report] = await gradeAssignments([{id: grader, grader, submissions: [submission], sprite}]);
    if ("error" in report) throw new Error(report.error);
    const rows = report.submissions.map(({path, ...result}) => result);
    console.log(JSON.stringify(rows, null, 2));
    if (rows.some((result) => "error" in result)) process.exitCode = 1;
  });

cli
  .command("batch")
  .description("Grade several assignments with one browser using a JSON manifest")
  .argument("<manifest>", "batch manifest with paths relative to that file")
  .action(async (manifest: string) => {
    const assignments = await readManifest(manifest);
    const base = dirname(resolve(manifest));
    const reports = (await gradeAssignments(assignments)).map((report) =>
      "error" in report
        ? report
        : {
            ...report,
            submissions: report.submissions.map((result) => ({...result, path: relative(base, result.path)})),
          },
    );
    console.log(JSON.stringify(reports, null, 2));
    if (
      reports.some((report) => "error" in report || report.submissions.some((result) => "error" in result))
    ) {
      process.exitCode = 1;
    }
  });

try {
  await cli.parseAsync();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

import {readdir, readFile, stat} from "node:fs/promises";
import {basename, extname, join, resolve} from "node:path";
import type {Browser, BrowserContext} from "puppeteer";
import puppeteer from "puppeteer";
import type {GradeResult} from "../core/grader.ts";
import {graderSource, parseGradeResult} from "../core/grader.ts";
import {createSnapRuntime} from "../core/snap-runtime.ts";

export interface Assignment {
  id: string;
  grader: string;
  submissions: string[];
  sprite?: string;
}

type SubmissionReport = {submission: string; path: string} & (GradeResult | {error: string});
type AssignmentReport = {id: string} & ({submissions: SubmissionReport[]} | {error: string});

const snapURL = "https://snap.berkeley.edu/snap/snap.html";
const runtimeSource = `(${createSnapRuntime.toString()})(window)`;

async function findSubmissions(path: string) {
  if (!(await stat(path)).isDirectory()) return [path];

  return (await readdir(path, {withFileTypes: true}))
    .filter((entry) => entry.isFile() && extname(entry.name).toLowerCase() === ".xml")
    .map((entry) => join(path, entry.name))
    .sort();
}

async function gradeWithDeadline(browser: Browser, file: string, source: string, sprite?: string) {
  const context = await browser.createBrowserContext();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Submission timed out after 60 seconds.")), 60_000);
    });
    return await Promise.race([grade(context, file, source, sprite), deadline]);
  } finally {
    clearTimeout(timer);
    await context.close();
  }
}

async function grade(
  context: BrowserContext,
  file: string,
  source: string,
  sprite?: string,
): Promise<GradeResult> {
  const project = await readFile(file, "utf8");
  const page = await context.newPage();
  await page.goto(snapURL, {waitUntil: "load"});
  await page.waitForFunction(`Boolean(${runtimeSource}.findIDE()?.stage)`);
  await page.evaluate(
    `${runtimeSource}.openProject(${JSON.stringify(project)}, ${JSON.stringify(sprite ?? null)});`,
  );
  return parseGradeResult(await page.evaluate(source));
}

async function prepare(assignment: Assignment) {
  const [grader, paths] = await Promise.all([
    readFile(assignment.grader, "utf8"),
    Promise.all(assignment.submissions.map(findSubmissions)),
  ]);
  const files = [...new Set(paths.flat().map((path) => resolve(path)))];
  if (files.length === 0) throw new Error("No .xml projects found in the submission directories.");
  const source = extname(assignment.grader).toLowerCase() === ".xml" ? graderSource(grader) : grader;
  return {files, source};
}

export async function gradeAssignments(assignments: Assignment[]): Promise<AssignmentReport[]> {
  let browser: Browser | undefined;
  const reports: AssignmentReport[] = [];
  try {
    for (const assignment of assignments) {
      let prepared: Awaited<ReturnType<typeof prepare>>;
      try {
        prepared = await prepare(assignment);
      } catch (error) {
        reports.push({id: assignment.id, error: error instanceof Error ? error.message : String(error)});
        continue;
      }

      browser ??= await puppeteer.launch();
      const submissions: SubmissionReport[] = [];
      for (const path of prepared.files) {
        const submission = basename(path);
        try {
          const result = await gradeWithDeadline(browser, path, prepared.source, assignment.sprite);
          submissions.push({submission, path, ...result});
        } catch (error) {
          submissions.push({submission, path, error: error instanceof Error ? error.message : String(error)});
        }
      }
      reports.push({id: assignment.id, submissions});
    }
  } finally {
    await browser?.close();
  }
  return reports;
}

import {readFile, readdir, stat} from "node:fs/promises";
import {basename, extname, join} from "node:path";
import puppeteer from "puppeteer";
import type {Browser, BrowserContext} from "puppeteer";
import {graderSource, parseGradeResult, projectSource, readinessSource} from "./grader.ts";
import type {GradeResult} from "./grader.ts";

type Grader = {xml: string; source?: never} | {source: string; xml?: never};
type SubmissionResult = {submission: string} & (GradeResult | {error: string});

const snapURL = "https://snap.berkeley.edu/snap/snap.html";
const [graderFile, submissionPath, spriteName] = process.argv.slice(2);

async function findSubmissions(path: string) {
  if (!(await stat(path)).isDirectory()) return [path];

  return (await readdir(path, {withFileTypes: true}))
    .filter(entry => entry.isFile() && extname(entry.name).toLowerCase() === ".xml")
    .map(entry => join(path, entry.name))
    .sort();
}

async function gradeWithDeadline(browser: Browser, file: string, grader: Grader) {
  const context = await browser.createBrowserContext();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Submission timed out after 60 seconds.")), 60_000);
    });
    return await Promise.race([grade(context, file, grader), deadline]);
  } finally {
    clearTimeout(timer);
    await context.close();
  }
}

async function grade(context: BrowserContext, file: string, grader: Grader): Promise<GradeResult> {
  const project = await readFile(file, "utf8");
  const page = await context.newPage();
  await page.goto(snapURL, {waitUntil: "load"});
  await page.waitForFunction(readinessSource());
  await page.evaluate(projectSource(project, spriteName ?? null));
  return parseGradeResult(await page.evaluate(grader.xml === undefined ? grader.source : graderSource(grader.xml)));
}

async function main() {
  if (!graderFile || !submissionPath || process.argv.length > 5) {
    throw new Error("Usage: bun dist/snap-grade.mjs GRADER.js_OR_XML PROJECT.xml_OR_DIRECTORY [SPRITE_NAME]");
  }
  const [source, submissions] = await Promise.all([
    readFile(graderFile, "utf8"),
    findSubmissions(submissionPath)
  ]);
  if (submissions.length === 0) throw new Error("No .xml projects found in that directory.");

  const grader: Grader = extname(graderFile).toLowerCase() === ".xml" ? {xml: source} : {source};
  const browser = await puppeteer.launch();
  const report: SubmissionResult[] = [];
  try {
    for (const file of submissions) {
      const submission = basename(file);
      try {
        report.push({submission, ...await gradeWithDeadline(browser, file, grader)});
      } catch (error) {
        report.push({submission, error: error instanceof Error ? error.message : String(error)});
      }
    }
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify(report, null, 2));
  if (report.some(result => "error" in result)) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

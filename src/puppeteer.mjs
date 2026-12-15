import {readFile, readdir, stat} from "node:fs/promises";
import {basename, extname, join} from "node:path";
import puppeteer from "puppeteer";
import {gradeSnapSuite} from "./grader.js";

const snapURL = "https://snap.berkeley.edu/snap/snap.html";
const [graderFile, submissionPath, spriteName] = process.argv.slice(2);

async function findSubmissions(path) {
  if (!(await stat(path)).isDirectory()) return [path];

  return (await readdir(path, {withFileTypes: true}))
    .filter(entry => entry.isFile() && extname(entry.name).toLowerCase() === ".xml")
    .map(entry => join(path, entry.name))
    .sort();
}

async function gradeWithDeadline(browser, file, grader) {
  const context = await browser.createBrowserContext();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("Submission timed out after 60 seconds.")), 60_000);
    });
    return await Promise.race([grade(context, file, grader), deadline]);
  } finally {
    clearTimeout(timer);
    await context.close();
  }
}

async function grade(context, file, grader) {
  const project = await readFile(file, "utf8");
  const page = await context.newPage();
  await page.goto(snapURL, {waitUntil: "load"});
  await page.waitForFunction(() => Boolean(window.world?.childThatIsA(window.IDE_Morph)?.stage));

  await page.evaluate(({xml, name}) => {
    const ide = window.world.childThatIsA(window.IDE_Morph);
    const initialStage = ide.stage;
    const projectXML = new DOMParser().parseFromString(xml, "application/xml");
    if (projectXML.documentElement.localName !== "project") {
      throw new Error("Expected a full Snap! project XML export.");
    }
    return new Promise((resolve, reject) => {
      ide.openProjectString(xml, () => {
        if (ide.stage === initialStage) {
          reject(new Error("Snap! did not load the project."));
          return;
        }
        if (name) {
          const sprite = [ide.stage, ...ide.sprites.itemsArray()].find(item => item.name === name);
          if (!sprite) {
            reject(new Error(`Sprite or stage not found: ${name}`));
            return;
          }
          ide.selectSprite(sprite);
        }
        resolve();
      });
    });
  }, {xml: project, name: spriteName ?? null});

  const results = grader.xml === undefined
    ? await page.evaluate(grader.source)
    : await page.evaluate(gradeSnapSuite, grader.xml);
  if (!Array.isArray(results?.rows) || !Object.hasOwn(results, "summary")) {
    throw new Error("The grader did not return a results table. Export a fresh grader from Snap!.");
  }
  return results;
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

  const grader = extname(graderFile).toLowerCase() === ".xml" ? {xml: source} : {source};
  const browser = await puppeteer.launch();
  const report = [];
  try {
    for (const file of submissions) {
      const submission = basename(file);
      try {
        report.push({submission, ...await gradeWithDeadline(browser, file, grader)});
      } catch (error) {
        report.push({submission, error: error.message});
      }
    }
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify(report, null, 2));
  if (report.some(result => result.error)) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

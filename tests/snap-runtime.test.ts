import {expect, test} from "bun:test";
import {runInNewContext} from "node:vm";
import {graderSource, parseGradeResult} from "../src/grader.ts";
import {createSnapRuntime} from "../src/snap-runtime.ts";

class List {
  constructor(private readonly items: unknown[]) {}
  itemsArray() {
    return this.items;
  }
}

function samplePage(result: unknown) {
  const script = {allChildren: () => []};
  const sprite = {name: "Turtle"};
  const threads = {
    startProcess(this: unknown, block: unknown, receiver: unknown, _threadSafe: boolean, exportResult: boolean,
      done: (result: unknown) => void) {
      expect(this).toBe(threads);
      expect(block).toBe(script);
      expect(receiver).toBe(sprite);
      expect(exportResult).toBeTrue();
      done(result);
    },
    stopProcess() {}
  };
  const ide = {stage: {threads}, currentSprite: sprite, deserializeScriptString: () => script};
  const page = {world: {childThatIsA: () => ide}, IDE_Morph: class {}, List};
  return {page, ide};
}

test("reports a missing Snap! method before trying to run the test", async () => {
  const {page, ide} = samplePage(null);
  Object.assign(ide.stage.threads, {stopProcess: undefined});
  await expect(createSnapRuntime(page).grade("<script/>")).rejects.toThrow("stage.threads.stopProcess is not callable");
});

test("reports malformed Snap! list results at the row where they came from", async () => {
  const {page} = samplePage(new List([new List(["Test", "Expected", "Actual", "Pass?"]), {}]));
  await expect(createSnapRuntime(page).grade("<script/>")).rejects.toThrow("test results row 2 is not a Snap! list");
});

test("rejects an incomplete Snap! result row before it reaches the rubric", async () => {
  const {page} = samplePage(new List([
    new List(["Test", "Expected", "Actual", "Pass?"]),
    new List(["(test)", 3, 3])
  ]));
  await expect(createSnapRuntime(page).grade("<script/>")).rejects.toThrow("test results row 2 must contain four cells");
});

test("the exported grader runs independently and passes plain results through the schema", async () => {
  const ring = {expression: {toLisp: () => "(+ 1 2)"}};
  const {page} = samplePage(new List([
    new List(["Test", "Expected", "Actual", "Pass?"]),
    new List([ring, new List([3]), new List([3]), true]),
    new List(["", "", "", ""]),
    new List(["Completion", "1/1", "100%", ""])
  ]));

  const source = graderSource("<script/>");
  const result: unknown = await runInNewContext(source, {
    window: page, setTimeout, clearTimeout, console: {table() {}, log() {}}
  });
  expect(parseGradeResult(result)).toStrictEqual({
    rows: [{test: "(+ 1 2)", expected: [3], actual: [3], pass: true}],
    summary: {score: "1/1", percent: "100%"}
  });
});

test("rejects a legacy grader result with missing cells", () => {
  expect(() => parseGradeResult({rows: [{test: "(+ 1 2)", expected: 3, actual: 3}], summary: null}))
    .toThrow("rows.0.pass");
});

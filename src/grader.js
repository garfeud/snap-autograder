export async function gradeSnapSuite(xml) {
  "use strict";
  const ide = window.world?.childThatIsA(window.IDE_Morph);
  if (!ide?.stage || !ide.currentSprite) {
    throw new Error("Open a Snap! project and select the sprite to grade first.");
  }

  const suite = ide.deserializeScriptString(xml);
  if (!suite || suite.allChildren().some(block => block.selector === "errorObsolete")) {
    throw new Error("A test references a missing block. Check the project and selected sprite.");
  }

  const result = await new Promise((resolve, reject) => {
    const threads = ide.stage.threads;
    const timeout = setTimeout(() => {
      threads.stopProcess(suite);
      reject(new Error("The test suite did not finish within 20 seconds. Check for a Snap! error or a test that never finishes."));
    }, 20_000);
    try {
      threads.startProcess(suite, ide.currentSprite, false, true, value => {
        clearTimeout(timeout);
        resolve(value);
      });
    } catch (error) {
      clearTimeout(timeout);
      reject(error);
    }
  });
  if (!(result instanceof List)) {
    throw new Error("The test runner did not report a results table.");
  }

  function toJS(value, ancestors = new Set()) {
    if (value instanceof List) {
      if (ancestors.has(value)) return "[circular list]";
      const next = new Set(ancestors).add(value);
      return value.itemsArray().map(item => toJS(item, next));
    }
    if (value == null) return null;
    if (["string", "number", "boolean"].includes(typeof value)) return value;
    return value.expression?.toLisp?.() ?? String(value);
  }

  const rows = [];
  let summary = null;
  for (const row of result.itemsArray().slice(1)) {
    if (row == null || row === "") continue;
    const cells = row.itemsArray();
    if (cells.every(cell => cell == null || cell === "")) continue;

    const [test, expected, actual, pass] = cells;
    if (typeof test === "string" && ["completion", "total"].includes(test.trim().toLowerCase())) {
      summary = {score: toJS(expected), percent: toJS(actual)};
      continue;
    }
    rows.push({
      test: test?.expression?.toLisp?.() ?? "(empty test)",
      expected: toJS(expected),
      actual: toJS(actual),
      pass: toJS(pass)
    });
  }
  console.table(rows);
  if (summary) console.log("Total: " + summary.score + " (" + summary.percent + ")");
  return {rows, summary};
}

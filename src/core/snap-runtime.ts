type SnapObject = Record<PropertyKey, unknown>;
type SnapMethod = (...args: unknown[]) => unknown;
type SnapConstructor = new (...args: unknown[]) => SnapObject;

type GradeValue = string | number | boolean | null | GradeValue[];

export interface GradeResult {
  rows: {test: string; expected: GradeValue; actual: GradeValue; pass: GradeValue}[];
  summary: {score: GradeValue; percent: GradeValue} | null;
}

// Puppeteer and exported graders run this function in the page. Keep its runtime
// dependencies inside the function so its source can run on its own.
export function createSnapRuntime(browserPage: unknown) {
  function asObject(value: unknown): SnapObject | null {
    return value != null && (typeof value === "object" || typeof value === "function")
      ? (value as SnapObject)
      : null;
  }

  function object(value: unknown, path: string): SnapObject {
    const result = asObject(value);
    if (!result) throw new Error(`Snap! compatibility error: ${path} is unavailable.`);
    return result;
  }

  function methods<Key extends string>(value: unknown, path: string, ...keys: Key[]) {
    const result = object(value, path);
    for (const key of keys) {
      if (typeof result[key] !== "function") {
        throw new Error(`Snap! compatibility error: ${path}.${key} is not callable.`);
      }
    }
    return result as SnapObject & Record<Key, SnapMethod>;
  }

  function constructorFor(value: unknown, path: string): SnapConstructor {
    if (typeof value !== "function" || !asObject(value.prototype)) {
      throw new Error(`Snap! compatibility error: ${path} is not a constructor.`);
    }
    return value as SnapConstructor;
  }

  function array(value: unknown, path: string): unknown[] {
    if (!Array.isArray(value))
      throw new Error(`Snap! compatibility error: ${path} did not provide an array.`);
    return value;
  }

  const page = object(browserPage, "window");

  function findIDE() {
    if (page.world == null) return null;
    const world = methods(page.world, "world", "childThatIsA");
    const IDE = constructorFor(page.IDE_Morph, "IDE_Morph");
    const ide = world.childThatIsA(IDE);
    return ide == null ? null : object(ide, "world.childThatIsA(IDE_Morph)");
  }

  function listItems(value: unknown, path: string) {
    const List = constructorFor(page.List, "List");
    if (!(value instanceof List)) throw new Error(`Snap! compatibility error: ${path} is not a Snap! list.`);
    const list = methods(value, path, "itemsArray");
    return array(list.itemsArray(), `${path}.itemsArray()`);
  }

  function ringLabel(value: unknown) {
    const expression = asObject(asObject(value)?.expression);
    if (!expression) return undefined;
    const ring = methods(expression, "reporter expression", "toLisp");
    const label = ring.toLisp();
    if (typeof label !== "string") {
      throw new Error("Snap! compatibility error: reporter expression toLisp() did not return text.");
    }
    return label;
  }

  async function grade(xml: string): Promise<GradeResult> {
    const ide = findIDE();
    if (!ide?.stage || !ide.currentSprite) {
      throw new Error("Open a Snap! project and select the sprite to grade first.");
    }

    const stage = object(ide.stage, "IDE.stage");
    const sprite = object(ide.currentSprite, "IDE.currentSprite");
    const editor = methods(ide, "IDE", "deserializeScriptString");
    const threads = methods(stage.threads, "stage.threads", "startProcess", "stopProcess");
    const List = constructorFor(page.List, "List");
    const suite = editor.deserializeScriptString(xml);
    if (!suite) throw new Error("A test references a missing block. Check the project and selected sprite.");
    const script = methods(suite, "deserialized script", "allChildren");
    const blocks = array(script.allChildren(), "script.allChildren()");
    if (blocks.some((block) => object(block, "script child").selector === "errorObsolete")) {
      throw new Error("A test references a missing block. Check the project and selected sprite.");
    }

    const result = await new Promise<unknown>((resolve, reject) => {
      const timeout = setTimeout(() => {
        try {
          threads.stopProcess(suite);
          reject(
            new Error(
              "The test suite did not finish within 20 seconds. Check for a Snap! error or a test that never finishes.",
            ),
          );
        } catch (error) {
          reject(error);
        }
      }, 20_000);
      try {
        threads.startProcess(suite, sprite, false, true, (value: unknown) => {
          clearTimeout(timeout);
          resolve(value);
        });
      } catch (error) {
        clearTimeout(timeout);
        reject(error);
      }
    });

    function toJS(value: unknown, ancestors = new Set<object>()): GradeValue {
      if (value instanceof List) {
        if (ancestors.has(value)) return "[circular list]";
        const next = new Set(ancestors).add(value);
        return listItems(value, "test cell").map((item) => toJS(item, next));
      }
      if (value == null) return null;
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
      return ringLabel(value) ?? String(value);
    }

    const rows: GradeResult["rows"] = [];
    let summary: GradeResult["summary"] = null;
    const [header, ...testRows] = listItems(result, "test results");
    const columns = listItems(header, "test results header");
    if (columns.length !== 4 || columns.some((column) => typeof column !== "string")) {
      throw new Error("Snap! compatibility error: the test results header must contain four text columns.");
    }
    for (const [index, row] of testRows.entries()) {
      if (row == null || row === "") continue;
      const cells = listItems(row, `test results row ${index + 2}`);
      if (cells.every((cell) => cell == null || cell === "")) continue;
      const [test, expected, actual, pass] = cells;
      if (typeof test === "string" && ["completion", "total"].includes(test.trim().toLowerCase())) {
        if (cells.length < 3)
          throw new Error(
            "Snap! compatibility error: the completion row is missing its score or percentage.",
          );
        summary = {score: toJS(expected), percent: toJS(actual)};
        continue;
      }
      if (cells.length !== 4)
        throw new Error(`Snap! compatibility error: test results row ${index + 2} must contain four cells.`);
      rows.push({
        test: ringLabel(test) ?? "(empty test)",
        expected: toJS(expected),
        actual: toJS(actual),
        pass: toJS(pass),
      });
    }
    console.table(rows);
    if (summary) console.log(`Total: ${summary.score} (${summary.percent})`);
    return {rows, summary};
  }

  async function openProject(xml: string, name: string | null) {
    const ide = methods(findIDE(), "IDE", "openProjectString");
    const initialStage = object(ide.stage, "IDE.stage");
    const projectXML = new DOMParser().parseFromString(xml, "application/xml");
    if (projectXML.documentElement.localName !== "project") {
      throw new Error("Expected a full Snap! project XML export.");
    }
    await new Promise<void>((resolve, reject) => {
      ide.openProjectString(xml, () => {
        try {
          const stage = object(ide.stage, "IDE.stage");
          if (stage === initialStage) throw new Error("Snap! did not load the project.");
          if (name) {
            const target = [stage, ...listItems(ide.sprites, "IDE.sprites")].find(
              (item) => object(item, "sprite").name === name,
            );
            if (!target) throw new Error(`Sprite or stage not found: ${name}`);
            methods(ide, "IDE", "selectSprite").selectSprite(target);
          }
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  return {asObject, object, methods, constructorFor, array, findIDE, grade, openProject};
}

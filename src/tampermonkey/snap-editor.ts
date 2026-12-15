import {createSnapRuntime} from "../core/snap-runtime.ts";

const runnerSpec = "test report %l";
const previousRunnerSpec = "report test results %l";
const singleTest = {definition: "run %'test'", call: "run %l"};
const alternateSingleTest = {definition: "testing run case %'test'", call: "testing run case %l"};
const suiteSpec = "tests %mult%s";
const expectSpec = "expect %repRing to be %n";
const installKey = Symbol.for("snap-tests-authoring.autograder-export");

export function createSnapEditor(browserPage: unknown) {
  const {asObject, object, methods, constructorFor, array, findIDE} = createSnapRuntime(browserPage);
  const page = object(browserPage, "window");

  function text(value: unknown, path: string) {
    if (typeof value !== "string")
      throw new Error(`Snap! compatibility error: ${path} did not provide text.`);
    return value;
  }

  function number(value: unknown, path: string) {
    if (typeof value !== "number")
      throw new Error(`Snap! compatibility error: ${path} did not provide a number.`);
    return value;
  }

  function inputs(block: unknown) {
    return array(methods(block, "block", "inputs").inputs(), "block.inputs()");
  }

  function readDefinition(value: unknown) {
    const definition = methods(value, "custom block definition", "blockSpec");
    return {
      definition,
      name: text(definition.blockSpec(), "custom block definition.blockSpec()"),
      spec: text(definition.spec, "custom block definition.spec"),
    };
  }

  function stageDefinitions(stage: unknown) {
    return array(object(stage, "IDE.stage").globalBlocks, "stage.globalBlocks").map(readDefinition);
  }

  function customBlock(value: unknown) {
    const block = asObject(value);
    if (!block?.isCustomBlock || !block.isGlobal) return null;
    return {block, ...readDefinition(block.definition)};
  }

  function isRunner(value: ReturnType<typeof customBlock>) {
    return (
      value &&
      (value.name === runnerSpec ||
        value.name === previousRunnerSpec ||
        (value.name === singleTest.call && value.spec !== singleTest.definition))
    );
  }

  function gradingXML(runner: NonNullable<ReturnType<typeof customBlock>>, receiver: unknown) {
    const serialized = methods(runner.block, "test reporter", "toXMLString").toXMLString(receiver);
    const root = new DOMParser().parseFromString(
      text(serialized, "test reporter.toXMLString()"),
      "application/xml",
    ).documentElement;
    const library = Array.from(root.children).find((child) => child.localName === "blocks");
    if (root.localName !== "script" || !library) {
      throw new Error("Snap! did not export the test script and its definitions.");
    }

    const suite = customBlock(inputs(runner.block)[0]);
    if (suite?.name !== suiteSpec)
      throw new Error("Plug a tests block into the test reporter before exporting.");
    const cases = inputs(inputs(suite.block)[0]);
    const expect = cases.map(customBlock).find((block) => block?.name === expectSpec);
    if (!expect) throw new Error("Add at least one expect row before exporting.");

    const helperSpecs = new Map([runner, suite, expect].map((block) => [block.spec, block.name]));
    if (runner.name === runnerSpec) {
      const definitions = Array.from(library.children).filter(
        (node) => node.localName === "block-definition",
      );
      const report = definitions.find((node) => node.getAttribute("s") === runner.spec);
      const calls = Array.from(report?.querySelectorAll("custom-block[s]") ?? []);
      const caseRunner = [singleTest, alternateSingleTest].find(
        (helper) =>
          calls.some((node) => node.getAttribute("s") === helper.call && !node.hasAttribute("scope")) &&
          definitions.some(
            (node) => node.getAttribute("s") === helper.definition && !node.hasAttribute("scope"),
          ),
      );
      if (!caseRunner) throw new Error("The export is missing the single-test run block.");
      helperSpecs.set(caseRunner.definition, caseRunner.call);
    }
    const exportedSpecs = new Set();
    for (const child of Array.from(library.children)) {
      const spec = child.getAttribute("s");
      if (
        child.localName === "block-definition" &&
        spec !== null &&
        helperSpecs.has(spec) &&
        !child.hasAttribute("scope")
      ) {
        exportedSpecs.add(spec);
        child.setAttribute("s", `autograder ${spec}`);
      } else if (child.localName !== "palette") {
        child.remove();
      }
    }
    if (exportedSpecs.size !== helperSpecs.size) {
      throw new Error("The export is missing the test reporter, tests, or expect definition.");
    }

    const helperCalls = new Set(helperSpecs.values());
    for (const block of root.querySelectorAll("custom-block[s]")) {
      const spec = block.getAttribute("s");
      if (spec !== null && !block.hasAttribute("scope") && helperCalls.has(spec)) {
        block.setAttribute("s", `autograder ${spec}`);
      }
    }
    return new XMLSerializer().serializeToString(root);
  }

  function projectName(ide: unknown) {
    const name = methods(ide, "IDE", "getProjectName").getProjectName();
    return name == null ? "" : text(name, "IDE.getProjectName()");
  }

  function exportSuite(block: NonNullable<ReturnType<typeof customBlock>>) {
    const ide = object(findIDE(), "IDE");
    const receiver = object(
      methods(block.block, "test block", "scriptTarget").scriptTarget(),
      "test block.scriptTarget()",
    );
    let runner = block;
    if (block.name === suiteSpec) {
      const parent = customBlock(block.block.parent);
      if (parent && isRunner(parent) && inputs(parent.block)[0] === block.block) {
        runner = parent;
      } else {
        const reporters = stageDefinitions(ide.stage).filter((item) => item.definition.type === "reporter");
        const definition =
          reporters.find((item) => item.name === runnerSpec) ||
          reporters.find((item) => item.name === previousRunnerSpec) ||
          reporters.find((item) => item.name === singleTest.call && item.spec !== singleTest.definition);
        if (!definition) throw new Error("Add the testing blocks before exporting.");
        const instance = methods(
          definition.definition,
          "test reporter definition",
          "blockInstance",
        ).blockInstance();
        const reporter = customBlock(instance);
        if (!reporter) throw new Error("Snap! did not create a custom test reporter.");
        const copy = object(
          methods(block.block, "tests block", "fullCopy").fullCopy(),
          "tests block.fullCopy()",
        );
        const input = object(inputs(reporter.block)[0], "test reporter input");
        methods(reporter.block, "test reporter", "replaceInput").replaceInput(input, copy);
        runner = reporter;
      }
    }
    return {
      name: (projectName(ide) || "snap").replace(/[^a-zA-Z0-9_-]+/g, "-"),
      xml: gradingXML(runner, receiver),
    };
  }

  function installExport(
    enabled: () => boolean,
    save: (name: string, xml: string, format: "js" | "xml") => void,
    onError: (error: unknown) => void,
  ) {
    if (page[installKey]) return;
    const Reporter = constructorFor(page.CustomReporterBlockMorph, "CustomReporterBlockMorph");
    const Scripts = constructorFor(page.ScriptsMorph, "ScriptsMorph");
    const prototype = methods(Reporter.prototype, "CustomReporterBlockMorph.prototype", "userMenu");
    const original = prototype.userMenu;
    prototype.userMenu = function (this: unknown, ...args: unknown[]) {
      const menu = original.apply(this, args);
      if (!enabled() || !menu) return menu;
      try {
        const block = customBlock(this);
        if (!block || block.block.isTemplate || !findIDE()?.stage) return menu;
        if (!methods(block.block, "test block", "parentThatIsA").parentThatIsA(Scripts)) return menu;
        if (
          block.name !== suiteSpec &&
          (!isRunner(block) || customBlock(inputs(block.block)[0])?.name !== suiteSpec)
        ) {
          return menu;
        }
        const actions = methods(menu, "block menu", "addLine", "addItem");
        const exportAs = (format: "js" | "xml") => {
          if (!enabled()) return;
          try {
            const {name, xml} = exportSuite(block);
            save(name, xml, format);
          } catch (error) {
            onError(error);
          }
        };
        actions.addLine();
        actions.addItem("Export as autograder", () => exportAs("js"));
        actions.addItem("Export autograder as XML", () => exportAs("xml"));
      } catch (error) {
        onError(error);
      }
      return menu;
    };
    page[installKey] = true;
  }

  function installAuthoring(
    autofill: () => boolean,
    deleteRows: () => boolean,
    onError: (error: unknown) => void,
  ) {
    const InputSlot = constructorFor(page.InputSlotMorph, "InputSlotMorph");
    const MultiArg = constructorFor(page.MultiArgMorph, "MultiArgMorph");
    const Block = constructorFor(page.BlockMorph, "BlockMorph");
    const Scripts = constructorFor(page.ScriptsMorph, "ScriptsMorph");
    const slots = methods(InputSlot.prototype, "InputSlotMorph.prototype", "dynamicContents", "isEmptySlot");
    const lists = methods(MultiArg.prototype, "MultiArgMorph.prototype", "mouseClickLeft", "removeInput");
    if (page.snapExpectAutofill != null)
      methods(page.snapExpectAutofill, "snapExpectAutofill", "remove").remove();
    const originalFill = slots.dynamicContents;
    const originalClick = lists.mouseClickLeft;

    const findExpect = () => {
      const stage = findIDE()?.stage;
      if (!stage) return;
      return stageDefinitions(stage).find(
        (item) => item.definition.type === "reporter" && item.name === expectSpec,
      );
    };
    const isTestsList = (value: unknown) =>
      value instanceof MultiArg && customBlock(value.parent)?.name === suiteSpec;

    function fillExpectRow(this: unknown, ...args: unknown[]) {
      if (autofill()) {
        try {
          const slot = methods(this, "input slot", "isEmptySlot");
          const rows = slot.parent;
          if (isTestsList(rows) && slot.isEmptySlot()) {
            const expect = findExpect();
            if (expect) {
              const block = methods(expect.definition, "expect definition", "blockInstance").blockInstance();
              const instance = methods(block, "expect block", "fixBlockColor");
              methods(rows, "tests inputs", "replaceInput").replaceInput(slot, block);
              instance.fixBlockColor(null, true);
              return;
            }
          }
        } catch (error) {
          onError(error);
        }
      }
      return originalFill.apply(this, args);
    }

    function handleTestsClick(this: unknown, ...args: unknown[]) {
      let shouldDelete = false;
      try {
        shouldDelete = deleteRows() && isTestsList(this) && Boolean(findExpect());
      } catch (error) {
        onError(error);
      }
      if (!shouldDelete) return originalClick.apply(this, args);

      const {removeInput} = methods(lists, "MultiArgMorph.prototype", "removeInput");
      lists.removeInput = function (this: unknown, ...removeArgs: unknown[]) {
        let block: ReturnType<typeof methods<"destroy">> | undefined;
        let scripts: unknown;
        try {
          const removed = isTestsList(this) ? inputs(this).at(-1) : null;
          if (removed instanceof Block) {
            block = methods(removed, "removed block", "destroy");
            scripts = methods(this, "tests inputs", "parentThatIsA").parentThatIsA(Scripts);
          }
        } catch (error) {
          onError(error);
        }
        const result = removeInput.apply(this, removeArgs);
        if (block && scripts && block.parent === scripts) block.destroy();
        return result;
      };
      try {
        return originalClick.apply(this, args);
      } finally {
        lists.removeInput = removeInput;
      }
    }

    slots.dynamicContents = fillExpectRow;
    lists.mouseClickLeft = handleTestsClick;
    page.snapExpectAutofill = {
      remove() {
        if (slots.dynamicContents !== fillExpectRow || lists.mouseClickLeft !== handleTestsClick) {
          throw new Error(
            "The editor hooks changed after installation. Reload Snap! to remove authoring tools.",
          );
        }
        slots.dynamicContents = originalFill;
        lists.mouseClickLeft = originalClick;
        delete page.snapExpectAutofill;
      },
    };
  }

  function installToolbar(toggle: () => void, onError: (error: unknown) => void) {
    const ide = methods(findIDE(), "IDE", "createControlBar");
    const Button = constructorFor(page.PushButtonMorph, "PushButtonMorph");
    const Point = constructorFor(page.Point, "Point");
    const addButton = () => {
      const bar = methods(ide.controlBar, "IDE.controlBar", "updateLabel", "add", "center");
      const reference = object(bar.settingsButton, "IDE.controlBar.settingsButton");
      const button = methods(
        new Button(null, toggle, "Autograder", null, "Open or close the autograder"),
        "Autograder button",
        "fixLayout",
        "rerender",
        "hide",
        "show",
        "width",
        "setCenter",
        "setRight",
      );
      for (const property of [
        "corner",
        "color",
        "highlightColor",
        "pressColor",
        "labelColor",
        "labelShadowColor",
        "labelShadowOffset",
        "contrast",
      ]) {
        button[property] = reference[property];
      }
      const extent = object(reference.labelMinExtent, "settings button.labelMinExtent");
      button.labelMinExtent = new Point(0, number(extent.y, "settings button.labelMinExtent.y"));
      button.fixLayout();
      button.rerender();
      button.hide();
      bar.add(button);

      const updateLabel = bar.updateLabel;
      bar.updateLabel = function (this: unknown, ...args: unknown[]) {
        const result = updateLabel.apply(this, args);
        try {
          const title = asObject(bar.label);
          if (title?.parent === bar) {
            const label = methods(title, "project label", "width", "right", "setWidth");
            const width = number(label.width(), "project label.width()");
            const reserved = number(button.width(), "Autograder button.width()") + 6;
            if (width >= reserved + 28) {
              button.setCenter(bar.center());
              button.setRight(number(label.right(), "project label.right()"));
              label.setWidth(width - reserved);
              button.show();
              return result;
            }
          }
          button.hide();
        } catch (error) {
          onError(error);
        }
        return result;
      };
      if (asObject(bar.label)?.parent === bar) bar.updateLabel();
    };

    const createControlBar = ide.createControlBar;
    ide.createControlBar = function (this: unknown, ...args: unknown[]) {
      const result = createControlBar.apply(this, args);
      try {
        addButton();
      } catch (error) {
        onError(error);
      }
      return result;
    };
    addButton();
  }

  function addTestingBlocks(libraryXML: string) {
    const ide = methods(findIDE(), "IDE", "rawOpenBlocksString");
    const installed = () => new Map(stageDefinitions(ide.stage).map((item) => [item.name, item.spec]));
    const existing = installed();
    const runNameTaken =
      existing.has(singleTest.call) && existing.get(singleTest.call) !== singleTest.definition;
    const useAlternate =
      runNameTaken || existing.get(alternateSingleTest.call) === alternateSingleTest.definition;
    const caseRunner = useAlternate ? alternateSingleTest : singleTest;
    if (existing.has(caseRunner.call) && existing.get(caseRunner.call) !== caseRunner.definition) {
      throw new Error("A custom block already uses the single-test runner's name in this project.");
    }

    const specs = new Map([
      ["expect %'test' to be %'expected'", expectSpec],
      ["test report %'tests'", runnerSpec],
      ["tests %'test'", suiteSpec],
      [caseRunner.definition, caseRunner.call],
    ]);
    const missing = [...specs.values()].filter((spec) => !existing.has(spec));
    if (missing.length === 0) return false;

    const {documentElement: library} = new DOMParser().parseFromString(libraryXML, "application/xml");
    if (useAlternate) {
      for (const definition of library.querySelectorAll("block-definition[s]")) {
        if (definition.getAttribute("s") === singleTest.definition)
          definition.setAttribute("s", alternateSingleTest.definition);
      }
      for (const block of library.querySelectorAll("custom-block[s]")) {
        if (block.getAttribute("s") === singleTest.call) block.setAttribute("s", alternateSingleTest.call);
      }
    }
    for (const definition of library.querySelectorAll("block-definition[s]")) {
      const spec = specs.get(definition.getAttribute("s") ?? "");
      if (spec !== undefined && existing.has(spec)) definition.remove();
    }
    ide.rawOpenBlocksString(new XMLSerializer().serializeToString(library), "Testing", true);
    const added = installed();
    if (!missing.every((spec) => added.has(spec))) {
      throw new Error("Snap! did not add all the missing testing blocks.");
    }
    if (ide.recordUnsavedChanges != null) methods(ide, "IDE", "recordUnsavedChanges").recordUnsavedChanges();
    return true;
  }

  function selection() {
    const ide = findIDE();
    const stage = asObject(ide?.stage);
    const sprite = asObject(ide?.currentSprite);
    if (!ide || !stage || !sprite) return null;
    return {stage, sprite, name: () => projectName(ide)};
  }

  async function evaluate(source: string): Promise<unknown> {
    return methods(page, "window", "eval").eval(source);
  }

  function showMessage(message: string) {
    const ide = findIDE();
    if (ide && typeof ide.showMessage === "function")
      methods(ide, "IDE", "showMessage").showMessage(message, 5);
  }

  return {
    installExport,
    installAuthoring,
    installToolbar,
    addTestingBlocks,
    selection,
    evaluate,
    showMessage,
  };
}

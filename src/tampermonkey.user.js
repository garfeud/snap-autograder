import {gradeSnapSuite} from "./grader.js";
import testingLibraryXML from "../snap/testing-blocks.xml" with {type: "text"};

(() => {
  "use strict";

  const runnerSpec = "test report %l";
  const previousRunnerSpec = "report test results %l";
  const singleTest = {definition: "run %'test'", call: "run %l"};
  const alternateSingleTest = {definition: "testing run case %'test'", call: "testing run case %l"};
  const suiteSpec = "tests %mult%s";
  const expectSpec = "expect %repRing to be %n";
  const installKey = Symbol.for("snap-tests-authoring.autograder-export");
  const settingsKey = "features";
  const defaultFeatures = {
    review: true,
    export: true,
    library: true,
    autofill: true,
    deleteRows: true
  };
  const featureLabels = {
    review: "Grading review",
    export: "Right-click export",
    library: "Add testing blocks",
    autofill: "Autofill new test rows",
    deleteRows: "Delete collapsed test rows"
  };
  let features = {...defaultFeatures, ...GM_getValue(settingsKey, {})};

  function isBlock(block, spec) {
    return block?.isCustomBlock && block.isGlobal &&
      block.definition?.blockSpec() === spec;
  }

  function isRunnerBlock(block) {
    return isBlock(block, runnerSpec) || isBlock(block, previousRunnerSpec) ||
      (isBlock(block, singleTest.call) && block.definition.spec !== singleTest.definition);
  }

  function gradingXML(runner, receiver) {
    const xml = new DOMParser().parseFromString(runner.toXMLString(receiver), "application/xml");
    const root = xml.documentElement;
    const library = Array.from(root.children).find(child => child.localName === "blocks");
    if (root.localName !== "script" || !library) {
      throw new Error("Snap! did not export the test script and its definitions.");
    }

    const suite = runner.inputs()[0];
    const cases = suite.inputs()[0].inputs();
    const expect = cases.find(block => isBlock(block, expectSpec));
    if (!expect) throw new Error("Add at least one expect row before exporting.");

    const helperSpecs = new Map([runner, suite, expect].map(block => [
      block.definition.spec, block.definition.blockSpec()
    ]));
    if (isBlock(runner, runnerSpec)) {
      const definitions = Array.from(library.children).filter(node => node.localName === "block-definition");
      const report = definitions.find(node => node.getAttribute("s") === runner.definition.spec);
      const calls = Array.from(report?.querySelectorAll("custom-block[s]") ?? []);
      const caseRunner = [singleTest, alternateSingleTest].find(helper =>
        calls.some(node => node.getAttribute("s") === helper.call && !node.hasAttribute("scope")) &&
        definitions.some(node => node.getAttribute("s") === helper.definition && !node.hasAttribute("scope"))
      );
      if (!caseRunner) throw new Error("The export is missing the single-test run block.");
      helperSpecs.set(caseRunner.definition, caseRunner.call);
    }
    const exportedSpecs = new Set();
    for (const child of Array.from(library.children)) {
      const spec = child.getAttribute("s");
      if (child.localName === "block-definition" && helperSpecs.has(spec) && !child.hasAttribute("scope")) {
        exportedSpecs.add(spec);
        child.setAttribute("s", `autograder ${spec}`);
      } else if (child.localName !== "palette") {
        // Keep the target project's solution blocks and variables in place.
        child.remove();
      }
    }
    if (exportedSpecs.size !== helperSpecs.size) {
      throw new Error("The export is missing the test reporter, tests, or expect definition.");
    }

    const helperCalls = new Set(helperSpecs.values());
    for (const block of root.querySelectorAll("custom-block[s]")) {
      const spec = block.getAttribute("s");
      if (!block.hasAttribute("scope") && helperCalls.has(spec)) {
        block.setAttribute("s", `autograder ${spec}`);
      }
    }
    return new XMLSerializer().serializeToString(root);
  }

  function downloadFile(filename, source, type) {
    const file = new Blob([source], {type});
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  function exportGrader(block, ide, format) {
    try {
      const receiver = block.scriptTarget();
      let runner = block;
      if (isBlock(block, suiteSpec)) {
        if (isRunnerBlock(block.parent) && block.parent.inputs()[0] === block) {
          runner = block.parent;
        } else {
          const reporters = ide.stage.globalBlocks.filter(def => def.type === "reporter");
          const definition = reporters.find(def => def.blockSpec() === runnerSpec) ||
            reporters.find(def => def.blockSpec() === previousRunnerSpec) ||
            reporters.find(def => def.blockSpec() === singleTest.call && def.spec !== singleTest.definition);
          if (!definition) throw new Error("Add the testing blocks before exporting.");
          runner = definition.blockInstance();
          runner.replaceInput(runner.inputs()[0], block.fullCopy());
        }
      }
      const project = (ide.getProjectName() || "snap").replace(/[^a-zA-Z0-9_-]+/g, "-");
      const xml = gradingXML(runner, receiver);
      if (format === "xml") {
        downloadFile(`${project}-autograder.xml`, xml, "application/xml;charset=utf-8");
      } else {
        const source = `// Open the project to grade in Snap!, select its target sprite, and run this in DevTools.
(async () => {
  const {rows, summary} = await (${gradeSnapSuite.toString()})(${JSON.stringify(xml)});
  return {rows, summary};
})();
`;
        downloadFile(`${project}-autograder.js`, source, "text/javascript;charset=utf-8");
      }
    } catch (error) {
      console.error("Snap! autograder export failed:", error);
      ide.showMessage(`Autograder export failed: ${error.message}`, 5);
    }
  }

  function installExportMenu() {
    if (unsafeWindow[installKey] || typeof unsafeWindow.CustomReporterBlockMorph !== "function") return;
    const prototype = unsafeWindow.CustomReporterBlockMorph.prototype;
    const originalMenu = prototype.userMenu;
    prototype.userMenu = function (...args) {
      const menu = originalMenu.apply(this, args);
      const ide = getIDE();
      if (!features.export || !menu || !ide?.stage || this.isTemplate ||
          !this.parentThatIsA(unsafeWindow.ScriptsMorph)) return menu;

      const isSuite = isBlock(this, suiteSpec);
      const isRunner = isRunnerBlock(this) && isBlock(this.inputs()[0], suiteSpec);
      if (isSuite || isRunner) {
        menu.addLine();
        menu.addItem("Export as autograder", () => {
          if (features.export) exportGrader(this, ide);
        });
        menu.addItem("Export autograder as XML", () => {
          if (features.export) exportGrader(this, ide, "xml");
        });
      }
      return menu;
    };
    unsafeWindow[installKey] = true;
  }

  function installAuthoring() {
    const {InputSlotMorph, MultiArgMorph, BlockMorph, ScriptsMorph} = unsafeWindow;
    const slotPrototype = InputSlotMorph?.prototype;
    const listPrototype = MultiArgMorph?.prototype;
    if (typeof slotPrototype?.dynamicContents !== "function" ||
        typeof listPrototype?.mouseClickLeft !== "function") return;

    unsafeWindow.snapExpectAutofill?.remove();
    const originalFill = slotPrototype.dynamicContents;
    const originalClick = listPrototype.mouseClickLeft;

    // Look up the currently open project's block, including after a library import.
    const findExpect = () => getIDE()?.stage?.globalBlocks.find(definition =>
      definition.type === "reporter" && definition.blockSpec() === expectSpec
    );
    const isTestsList = rows => rows instanceof MultiArgMorph && isBlock(rows.parent, suiteSpec);

    function fillExpectRow(...args) {
      const rows = this.parent;
      if (features.autofill && isTestsList(rows) && this.isEmptySlot()) {
        const definition = findExpect();
        if (definition) {
          const expect = definition.blockInstance();
          rows.replaceInput(this, expect);
          expect.fixBlockColor(null, true);
          return;
        }
      }
      return originalFill.apply(this, args);
    }

    function handleTestsClick(...args) {
      if (!features.deleteRows || !isTestsList(this) || !findExpect()) {
        return originalClick.apply(this, args);
      }

      const removeInput = listPrototype.removeInput;
      listPrototype.removeInput = function (...removeArgs) {
        const removed = isTestsList(this) ? this.inputs().at(-1) : null;
        const scripts = removed instanceof BlockMorph && this.parentThatIsA(ScriptsMorph);
        const result = removeInput.apply(this, removeArgs);
        if (scripts && removed.parent === scripts) removed.destroy();
        return result;
      };

      try {
        return originalClick.apply(this, args);
      } finally {
        listPrototype.removeInput = removeInput;
      }
    }

    slotPrototype.dynamicContents = fillExpectRow;
    listPrototype.mouseClickLeft = handleTestsClick;
    unsafeWindow.snapExpectAutofill = {
      remove() {
        if (slotPrototype.dynamicContents !== fillExpectRow ||
            listPrototype.mouseClickLeft !== handleTestsClick) {
          throw new Error("The editor hooks changed after installation. Reload Snap! to remove authoring tools.");
        }
        slotPrototype.dynamicContents = originalFill;
        listPrototype.mouseClickLeft = originalClick;
        delete unsafeWindow.snapExpectAutofill;
      }
    };
  }

  const storageKey = "assignmentGrader";
  if (document.getElementById("snap-grading-review")) return;

  const host = document.createElement("div");
  host.id = "snap-grading-review";
  host.hidden = true;
  const shadow = host.attachShadow({mode: "open"});
  shadow.innerHTML = `
    <style>
      :host {
        position: fixed; right: 14px; top: 44px; z-index: 10000;
        width: min(415px, calc(100vw - 28px)); color-scheme: light dark;
        font: 14px/1.4 system-ui, sans-serif;
      }
      :host([hidden]) { display: none; }
      #panel {
        color: CanvasText; background: Canvas; border: 1px solid GrayText;
        border-radius: 10px; box-shadow: 0 6px 24px #0004;
        overflow: auto; max-height: calc(100vh - 58px);
      }
      header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
      h2 { margin: 0; font-size: 15px; }
      section { padding: 12px 14px 14px; }
      .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      [hidden] { display: none !important; }
      button { font: inherit; padding: 5px 10px; cursor: pointer; }
      button:disabled { cursor: default; }
      p { margin: 8px 0; overflow-wrap: anywhere; }
      #preview { margin: 12px 0; }
    </style>
      <section id="panel" role="dialog" aria-labelledby="panel-title">
        <header>
          <h2 id="panel-title">Autograder</h2>
          <button type="button" id="close">Close</button>
        </header>
        <div class="row">
          <div class="row" id="review-controls">
            <button type="button" id="load">Load grader…</button>
            <button type="button" id="run" disabled>Grade open project</button>
          </div>
          <button type="button" id="library">Add testing blocks</button>
          <input type="file" id="file" accept=".js,text/javascript,application/javascript" hidden>
        </div>
        <p id="status" role="status" aria-live="polite"></p>
        <div id="report" hidden>
          <div id="preview"></div>
          <div class="row">
            <button type="button" id="copy">Copy rubric</button>
            <button type="button" id="download">Download rubric</button>
          </div>
        </div>
      </section>`;
  document.body.append(host);

  const byId = id => shadow.getElementById(id);
  const fileInput = byId("file");
  const runButton = byId("run");
  const preview = byId("preview");
  const status = message => { byId("status").textContent = message; };
  const getIDE = () => unsafeWindow.world?.childThatIsA(unsafeWindow.IDE_Morph);
  const libraryButton = byId("library");
  const featureCommands = new Map();
  let grading = false;
  let review = null;

  function togglePanel() {
    host.hidden = !host.hidden;
    if (host.hidden) document.getElementById("world")?.focus({preventScroll: true});
    else byId("close").focus();
  }

  function installToolbarButton() {
    const ide = getIDE();
    const {PushButtonMorph, Point} = unsafeWindow;
    if (!ide || typeof ide.createControlBar !== "function" ||
        typeof PushButtonMorph !== "function" || typeof Point !== "function") return;

    function addButton() {
      const bar = ide.controlBar;
      if (!bar?.settingsButton || typeof bar.updateLabel !== "function") return;

      const reference = bar.settingsButton;
      const button = new PushButtonMorph(null, togglePanel, "Autograder", null, "Open or close the autograder");
      button.corner = reference.corner;
      button.color = reference.color;
      button.highlightColor = reference.highlightColor;
      button.pressColor = reference.pressColor;
      button.labelColor = reference.labelColor;
      button.labelShadowColor = reference.labelShadowColor;
      button.labelShadowOffset = reference.labelShadowOffset;
      button.contrast = reference.contrast;
      button.labelMinExtent = new Point(0, reference.labelMinExtent.y);
      button.fixLayout();
      button.rerender();
      button.hide();
      bar.add(button);

      const updateLabel = bar.updateLabel;
      bar.updateLabel = function (...args) {
        const result = updateLabel.apply(this, args);
        const title = this.label;
        const reserved = button.width() + 6;
        if (title?.parent === this && title.width() >= reserved + 28) {
          button.setCenter(this.center());
          button.setRight(title.right());
          title.setWidth(title.width() - reserved);
          button.show();
        } else {
          button.hide();
        }
        return result;
      };
      if (bar.label?.parent === bar) bar.updateLabel();
    }

    const createControlBar = ide.createControlBar;
    ide.createControlBar = function (...args) {
      const result = createControlBar.apply(this, args);
      addButton();
      return result;
    };
    addButton();
  }

  function addTestingBlocks() {
    if (!features.library) return;
    const ide = getIDE();
    if (!ide?.stage || typeof ide.rawOpenBlocksString !== "function") {
      status("Open a project in the Snap! editor first.");
      return;
    }
    const installed = () => new Map(ide.stage.globalBlocks.map(definition => [definition.blockSpec(), definition.spec]));
    const existing = installed();
    const runNameTaken = existing.has(singleTest.call) && existing.get(singleTest.call) !== singleTest.definition;
    const useAlternate = runNameTaken || existing.get(alternateSingleTest.call) === alternateSingleTest.definition;
    const caseRunner = useAlternate ? alternateSingleTest : singleTest;
    if (existing.has(caseRunner.call) && existing.get(caseRunner.call) !== caseRunner.definition) {
      status("A custom block already uses the single-test runner's name in this project.");
      return;
    }
    const specs = new Map([
      ["expect %'test' to be %'expected'", expectSpec],
      ["test report %'tests'", runnerSpec],
      ["tests %'test'", suiteSpec],
      [caseRunner.definition, caseRunner.call]
    ]);
    const missing = [...specs.values()].filter(spec => !existing.has(spec));
    if (missing.length === 0) {
      status("The testing blocks are already in this project.");
      return;
    }

    try {
      const {documentElement: library} = new DOMParser().parseFromString(testingLibraryXML, "application/xml");
      if (useAlternate) {
        for (const definition of library.querySelectorAll("block-definition[s]")) {
          if (definition.getAttribute("s") === singleTest.definition) {
            definition.setAttribute("s", alternateSingleTest.definition);
          }
        }
        for (const block of library.querySelectorAll("custom-block[s]")) {
          if (block.getAttribute("s") === singleTest.call) {
            block.setAttribute("s", alternateSingleTest.call);
          }
        }
      }
      for (const definition of library.querySelectorAll("block-definition[s]")) {
        if (existing.has(specs.get(definition.getAttribute("s")))) definition.remove();
      }
      ide.rawOpenBlocksString(new XMLSerializer().serializeToString(library), "Testing", true);
      const added = installed();
      if (!missing.every(spec => added.has(spec))) {
        throw new Error("Snap! did not add all the missing testing blocks.");
      }
      ide.recordUnsavedChanges?.();
      status("Testing blocks added. Look in the Testing category.");
    } catch (error) {
      status(`Library import failed: ${error.message}`);
    }
  }

  function refreshGrader() {
    const grader = GM_getValue(storageKey, null);
    runButton.disabled = grading || !features.review || !grader;
    if (!grading && features.review) {
      status(grader ? `Grader loaded: ${grader.name}` : "Load an exported autograder to start.");
    }
  }

  function refreshFeatures() {
    features = {...defaultFeatures, ...GM_getValue(settingsKey, {})};
    for (const [key, label] of Object.entries(featureLabels)) {
      const enabled = features[key];
      const previous = featureCommands.get(key);
      if (previous && previous.enabled === enabled) continue;
      if (previous) GM_unregisterMenuCommand(previous.id);

      const id = GM_registerMenuCommand(`${enabled ? "On" : "Off"} · ${label}`, () => {
        const current = {...defaultFeatures, ...GM_getValue(settingsKey, {})};
        GM_setValue(settingsKey, {...current, [key]: !current[key]});
        refreshFeatures();
      }, {autoClose: false});
      featureCommands.set(key, {id, enabled});
    }

    byId("review-controls").hidden = !features.review;
    byId("report").hidden = grading || !features.review || !review;
    libraryButton.hidden = !features.library;
    if (!features.review && !grading) status("");
    refreshGrader();
  }

  function rubricElement(parent, tag, content) {
    const element = document.createElement(tag);
    if (content !== undefined) element.textContent = content;
    parent.append(element);
    return element;
  }

  function rubricCell(row, tag, content) {
    const cell = rubricElement(row, tag, content);
    cell.style.cssText = "padding: 4px 8px; border: 1px solid #999; text-align: left; overflow-wrap: anywhere;";
    return cell;
  }

  function updateFeedback() {
    if (!review) return null;
    const {rows, summary} = review;
    const headings = ["Test", "Expected", "Actual", "Pass?"];
    const cells = rows.map(({test, expected, actual, pass}) => [test, expected, actual, pass]);
    if (summary) cells.push(["", "", "", ""], ["Completion", summary.score, summary.percent, ""]);

    const lines = [headings.join("\t")];
    preview.replaceChildren();
    const table = rubricElement(preview, "table");
    table.setAttribute("aria-label", "Test rubric");
    table.style.cssText = "width: 100%; border-collapse: collapse;";
    const header = rubricElement(rubricElement(table, "thead"), "tr");
    headings.forEach(heading => { rubricCell(header, "th", heading).scope = "col"; });
    const body = rubricElement(table, "tbody");
    for (const row of cells) {
      const entry = rubricElement(body, "tr");
      const formatted = row.map(value => Array.isArray(value) ? JSON.stringify(value) : String(value ?? ""));
      formatted.forEach(value => rubricCell(entry, "td", value));
      lines.push(formatted.map(value => value.replace(/[\t\r\n]+/g, " ")).join("\t"));
    }
    return {text: lines.join("\n"), html: preview.innerHTML};
  }

  function currentFeedback() {
    if (!features.review) return null;
    const ide = getIDE();
    if (!review || ide?.stage !== review.stage || ide.currentSprite !== review.sprite) {
      status("The open project or selected sprite changed. Grade it before creating feedback.");
      return null;
    }
    return updateFeedback();
  }

  byId("load").addEventListener("click", () => fileInput.click());
  libraryButton.addEventListener("click", addTestingBlocks);
  byId("close").addEventListener("click", togglePanel);
  shadow.addEventListener("keydown", event => {
    if (event.key === "Escape" && !host.hidden) {
      event.stopPropagation();
      togglePanel();
    }
  });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!features.review || !file) return;
    try {
      const source = await file.text();
      if (!source.startsWith("// Open the project to grade in Snap!") ||
          !source.includes("return {rows, summary};")) {
        throw new Error("Choose a .js file from Snap! Autograder Export 1.1.0 or newer.");
      }
      GM_setValue(storageKey, {name: file.name, source});
      refreshGrader();
    } catch (error) {
      status(error.message);
    }
  });

  runButton.addEventListener("click", async () => {
    const grader = GM_getValue(storageKey, null);
    const ide = getIDE();
    if (!features.review || grading || !grader) return;
    if (!ide?.stage || !ide.currentSprite) {
      status("Wait for Snap! to load and select the sprite to grade.");
      return;
    }

    const stage = ide.stage;
    const sprite = ide.currentSprite;
    const project = ide.getProjectName() || "Untitled project";
    review = null;
    grading = true;
    runButton.disabled = true;
    byId("load").disabled = true;
    libraryButton.disabled = true;
    byId("report").hidden = true;
    status(`Grading ${project}…`);
    try {
      const {rows, summary} = await unsafeWindow.eval(grader.source);
      if (!Array.isArray(rows)) throw new Error("The grader did not return test results.");
      if (ide.stage !== stage || ide.currentSprite !== sprite) {
        throw new Error("The open project or selected sprite changed during grading. Run the grader again.");
      }
      review = {stage, sprite, project, rows, summary};
      updateFeedback();
      byId("report").hidden = !features.review;
      status("");
    } catch (error) {
      status(`Grading failed: ${error.message}`);
    } finally {
      grading = false;
      runButton.disabled = !features.review || !GM_getValue(storageKey, null);
      byId("load").disabled = false;
      libraryButton.disabled = false;
    }
  });

  byId("copy").addEventListener("click", async () => {
    const rubric = currentFeedback();
    if (!rubric) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([rubric.html], {type: "text/html"}),
        "text/plain": new Blob([rubric.text], {type: "text/plain"})
      })]);
      status("Rubric copied.");
    } catch {
      GM_setClipboard(rubric.text, "text", () => status("Rubric copied as plain text."));
    }
  });
  byId("download").addEventListener("click", () => {
    const rubric = currentFeedback();
    if (!rubric) return;
    const filename = review.project.replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-").trim() || "snap";
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Test rubric</title><body>${rubric.html}</body></html>`;
    downloadFile(`${filename}-rubric.html`, html, "text/html;charset=utf-8");
  });

  GM_addValueChangeListener(storageKey, refreshGrader);
  GM_addValueChangeListener(settingsKey, refreshFeatures);
  GM_registerMenuCommand("Open or close Autograder", togglePanel);
  refreshFeatures();

  function installEditorHooks() {
    installToolbarButton();
    installExportMenu();
    installAuthoring();
  }
  if (document.readyState === "complete") installEditorHooks();
  else window.addEventListener("load", installEditorHooks, {once: true});
})();

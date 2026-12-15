import {graderSource, parseGradeResult} from "../core/grader.ts";
import {createSnapEditor} from "./snap-editor.ts";
import type {GradeResult} from "../core/grader.ts";
import testingLibraryXML from "../../snap/testing-blocks.xml" with {type: "text"};

interface SavedGrader {
  name: string;
  source: string;
}

interface Review extends GradeResult {
  stage: object;
  sprite: object;
  project: string;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

(() => {
  "use strict";

  const editor = createSnapEditor(unsafeWindow);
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
  type Feature = keyof typeof defaultFeatures;
  type FeatureSettings = Partial<typeof defaultFeatures>;
  let features = {...defaultFeatures, ...GM_getValue<FeatureSettings>(settingsKey, {})};

  function downloadFile(filename: string, source: string, type: string) {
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

  function byId(id: "file"): HTMLInputElement;
  function byId(id: "load" | "run" | "library"): HTMLButtonElement;
  function byId(id: string): HTMLElement;
  function byId(id: string) {
    const element = shadow.getElementById(id);
    if (!element) throw new Error(`Missing autograder control: ${id}`);
    return element;
  }

  const fileInput = byId("file");
  const runButton = byId("run");
  const preview = byId("preview");
  const status = (message: string) => { byId("status").textContent = message; };
  const libraryButton = byId("library");
  const featureCommands = new Map<Feature, {enabled: boolean; id: ReturnType<typeof GM_registerMenuCommand>}>();
  let grading = false;
  let review: Review | null = null;

  function togglePanel() {
    host.hidden = !host.hidden;
    if (host.hidden) document.getElementById("world")?.focus({preventScroll: true});
    else byId("close").focus();
  }

  function addTestingBlocks() {
    if (!features.library) return;
    try {
      const added = editor.addTestingBlocks(testingLibraryXML);
      status(added ? "Testing blocks added. Look in the Testing category." : "The testing blocks are already in this project.");
    } catch (error) {
      status(`Library import failed: ${errorMessage(error)}`);
    }
  }

  function refreshGrader() {
    const grader = GM_getValue<SavedGrader | null>(storageKey, null);
    runButton.disabled = grading || !features.review || !grader;
    if (!grading && features.review) {
      status(grader ? `Grader loaded: ${grader.name}` : "Load an exported autograder to start.");
    }
  }

  function refreshFeatures() {
    features = {...defaultFeatures, ...GM_getValue<FeatureSettings>(settingsKey, {})};
    for (const key of Object.keys(featureLabels) as Feature[]) {
      const label = featureLabels[key];
      const enabled = features[key];
      const previous = featureCommands.get(key);
      if (previous && previous.enabled === enabled) continue;
      if (previous) GM_unregisterMenuCommand(previous.id);

      const id = GM_registerMenuCommand(`${enabled ? "On" : "Off"} · ${label}`, () => {
        const current = {...defaultFeatures, ...GM_getValue<FeatureSettings>(settingsKey, {})};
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

  function rubricElement<Tag extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: Tag, content?: string) {
    const element = document.createElement(tag);
    if (content !== undefined) element.textContent = content;
    parent.append(element);
    return element;
  }

  function rubricCell(row: HTMLTableRowElement, tag: "td" | "th", content: string) {
    const cell = rubricElement(row, tag, content);
    cell.style.cssText = "padding: 4px 8px; border: 1px solid #999; text-align: left; overflow-wrap: anywhere;";
    return cell;
  }

  function updateFeedback(review: Review) {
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
    return {text: lines.join("\n"), html: preview.innerHTML, project: review.project};
  }

  function currentFeedback() {
    if (!features.review) return null;
    let selection;
    try {
      selection = editor.selection();
    } catch (error) {
      status(errorMessage(error));
      return null;
    }
    if (!review || selection?.stage !== review.stage || selection.sprite !== review.sprite) {
      status("The open project or selected sprite changed. Grade it before creating feedback.");
      return null;
    }
    return updateFeedback(review);
  }

  byId("load").addEventListener("click", () => fileInput.click());
  libraryButton.addEventListener("click", addTestingBlocks);
  byId("close").addEventListener("click", togglePanel);
  shadow.addEventListener("keydown", event => {
    if (event instanceof KeyboardEvent && event.key === "Escape" && !host.hidden) {
      event.stopPropagation();
      togglePanel();
    }
  });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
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
      status(errorMessage(error));
    }
  });

  runButton.addEventListener("click", async () => {
    const grader = GM_getValue<SavedGrader | null>(storageKey, null);
    if (!features.review || grading || !grader) return;
    let selection;
    let project;
    try {
      selection = editor.selection();
      if (!selection) {
        status("Wait for Snap! to load and select the sprite to grade.");
        return;
      }
      project = selection.name() || "Untitled project";
    } catch (error) {
      status(`Grading failed: ${errorMessage(error)}`);
      return;
    }
    const {stage, sprite} = selection;
    review = null;
    grading = true;
    runButton.disabled = true;
    byId("load").disabled = true;
    libraryButton.disabled = true;
    byId("report").hidden = true;
    status(`Grading ${project}…`);
    try {
      const {rows, summary} = parseGradeResult(await editor.evaluate(grader.source));
      const current = editor.selection();
      if (current?.stage !== stage || current.sprite !== sprite) {
        throw new Error("The open project or selected sprite changed during grading. Run the grader again.");
      }
      review = {stage, sprite, project, rows, summary};
      updateFeedback(review);
      byId("report").hidden = !features.review;
      status("");
    } catch (error) {
      status(`Grading failed: ${errorMessage(error)}`);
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
    const filename = rubric.project.replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-").trim() || "snap";
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Test rubric</title><body>${rubric.html}</body></html>`;
    downloadFile(`${filename}-rubric.html`, html, "text/html;charset=utf-8");
  });

  GM_addValueChangeListener(storageKey, refreshGrader);
  GM_addValueChangeListener(settingsKey, refreshFeatures);
  GM_registerMenuCommand("Open or close Autograder", togglePanel);
  refreshFeatures();

  function installEditorHooks() {
    const report = (feature: string, error: unknown) => {
      const message = `${feature}: ${errorMessage(error)}`;
      console.warn(message);
      status(message);
    };
    const exportError = (error: unknown) => {
      report("Autograder export failed", error);
      editor.showMessage(`Autograder export failed: ${errorMessage(error)}`);
    };
    const hooks = {
      "Autograder toolbar": (onError: (error: unknown) => void) => editor.installToolbar(togglePanel, onError),
      "Autograder export": () => editor.installExport(() => features.export, (name, xml, format) => {
        if (format === "xml") {
          downloadFile(`${name}-autograder.xml`, xml, "application/xml;charset=utf-8");
        } else {
          downloadFile(`${name}-autograder.js`, graderSource(xml), "text/javascript;charset=utf-8");
        }
      }, exportError),
      "Test authoring": (onError: (error: unknown) => void) =>
        editor.installAuthoring(() => features.autofill, () => features.deleteRows, onError)
    };
    for (const [feature, install] of Object.entries(hooks)) {
      try {
        install(error => report(feature, error));
      } catch (error) {
        report(feature, error);
      }
    }
  }
  if (document.readyState === "complete") installEditorHooks();
  else window.addEventListener("load", installEditorHooks, {once: true});
})();

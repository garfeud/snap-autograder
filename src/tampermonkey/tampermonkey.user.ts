import testingLibraryXML from "@text/snap/testing-blocks.xml" with {type: "text"};
import panelCSS from "@text/src/tampermonkey/templates/partials/panel.css" with {type: "text"};
import panelHTML from "@text/src/tampermonkey/templates/partials/panel.html" with {type: "text"};
import type {GradeResult} from "../core/grader.ts";
import {graderSource, parseGradeResult} from "../core/grader.ts";
import {createSnapEditor} from "./snap-editor.ts";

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
  const editor = createSnapEditor(unsafeWindow);
  const settingsKey = "features";
  const defaultFeatures = {
    review: true,
    export: true,
    library: true,
    autofill: true,
    deleteRows: true,
  };
  const featureLabels = {
    review: "Grading review",
    export: "Right-click export",
    library: "Add testing blocks",
    autofill: "Autofill new test rows",
    deleteRows: "Delete collapsed test rows",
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
  shadow.innerHTML = panelHTML;
  const style = document.createElement("style");
  style.textContent = panelCSS;
  shadow.prepend(style);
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
  const status = (message: string) => {
    byId("status").textContent = message;
  };
  const libraryButton = byId("library");
  const featureCommands = new Map<
    Feature,
    {enabled: boolean; id: ReturnType<typeof GM_registerMenuCommand>}
  >();
  let grading = false;
  let review: Review | null = null;
  let activeGrader = GM_getValue<SavedGrader | null>(storageKey, null);
  let graderRevision = 0;

  function togglePanel() {
    host.hidden = !host.hidden;
    if (host.hidden) document.getElementById("world")?.focus({preventScroll: true});
    else byId("close").focus();
  }

  function addTestingBlocks() {
    if (!features.library) return;
    try {
      const added = editor.addTestingBlocks(testingLibraryXML);
      status(
        added
          ? "Testing blocks added. Look in the Testing category."
          : "The testing blocks are already in this project.",
      );
    } catch (error) {
      status(`Library import failed: ${errorMessage(error)}`);
    }
  }

  function syncGrader() {
    const saved = GM_getValue<SavedGrader | null>(storageKey, null);
    if (saved?.name !== activeGrader?.name || saved?.source !== activeGrader?.source) {
      activeGrader = saved;
      graderRevision++;
      review = null;
      preview.replaceChildren();
      byId("report").hidden = true;
    }
    return activeGrader;
  }

  function refreshGrader() {
    const grader = syncGrader();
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

      const id = GM_registerMenuCommand(
        `${enabled ? "On" : "Off"} · ${label}`,
        () => {
          const current = {...defaultFeatures, ...GM_getValue<FeatureSettings>(settingsKey, {})};
          GM_setValue(settingsKey, {...current, [key]: !current[key]});
          refreshFeatures();
        },
        {autoClose: false},
      );
      featureCommands.set(key, {id, enabled});
    }

    byId("review-controls").hidden = !features.review;
    byId("report").hidden = grading || !features.review || !review;
    libraryButton.hidden = !features.library;
    if (!features.review && !grading) status("");
    refreshGrader();
  }

  function reportElement<Tag extends keyof HTMLElementTagNameMap>(
    parent: HTMLElement,
    tag: Tag,
    content?: string,
  ) {
    const element = document.createElement(tag);
    if (content !== undefined) element.textContent = content;
    parent.append(element);
    return element;
  }

  function reportCell(row: HTMLTableRowElement, tag: "td" | "th", content: string) {
    const cell = reportElement(row, tag, content);
    cell.style.cssText =
      "padding: 4px 8px; border: 1px solid #999; text-align: left; overflow-wrap: anywhere;";
    return cell;
  }

  function updateFeedback(review: Review) {
    const {rows, summary} = review;
    const headings = ["Test", "Expected", "Actual", "Pass?"];
    const cells = rows.map(({test, expected, actual, pass}) => [test, expected, actual, pass]);
    if (summary) cells.push(["", "", "", ""], ["Completion", summary.score, summary.percent, ""]);

    const lines = [headings.join("\t")];
    preview.replaceChildren();
    const table = reportElement(preview, "table");
    table.setAttribute("aria-label", "Test report");
    table.style.cssText = "width: 100%; border-collapse: collapse;";
    const header = reportElement(reportElement(table, "thead"), "tr");
    headings.forEach((heading) => {
      reportCell(header, "th", heading).scope = "col";
    });
    const body = reportElement(table, "tbody");
    for (const row of cells) {
      const entry = reportElement(body, "tr");
      const formatted = row.map((value) =>
        Array.isArray(value) ? JSON.stringify(value) : String(value ?? ""),
      );
      for (const value of formatted) reportCell(entry, "td", value);
      lines.push(formatted.map((value) => value.replace(/[\t\r\n]+/g, " ")).join("\t"));
    }
    return {text: lines.join("\n"), html: preview.innerHTML, project: review.project};
  }

  function currentFeedback() {
    if (!features.review) return null;
    syncGrader();
    let selection: ReturnType<typeof editor.selection>;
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
  shadow.addEventListener("keydown", (event) => {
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
      if (
        !source.startsWith("// Open the project to grade in Snap!") ||
        !source.includes("return {rows, summary};")
      ) {
        throw new Error("Choose a .js file created with Export as autograder.");
      }
      GM_setValue(storageKey, {name: file.name, source});
      refreshGrader();
    } catch (error) {
      status(errorMessage(error));
    }
  });

  runButton.addEventListener("click", async () => {
    const grader = syncGrader();
    if (!features.review || grading || !grader) return;
    const revision = graderRevision;
    let selection: ReturnType<typeof editor.selection>;
    let project: string;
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
      syncGrader();
      if (revision !== graderRevision) {
        throw new Error("The loaded grader changed during grading. Run the current grader again.");
      }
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
      runButton.disabled = !features.review || !syncGrader();
      byId("load").disabled = false;
      libraryButton.disabled = false;
    }
  });

  byId("copy").addEventListener("click", async () => {
    const report = currentFeedback();
    if (!report) return;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([report.html], {type: "text/html"}),
          "text/plain": new Blob([report.text], {type: "text/plain"}),
        }),
      ]);
      status("Report copied.");
    } catch {
      GM_setClipboard(report.text, "text", () => status("Report copied as plain text."));
    }
  });
  byId("download").addEventListener("click", () => {
    const report = currentFeedback();
    if (!report) return;
    // biome-ignore lint/suspicious/noControlCharactersInRegex: Strip control characters from download filenames.
    const filename = report.project.replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-").trim() || "snap";
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Test report</title><body>${report.html}</body></html>`;
    downloadFile(`${filename}-test-report.html`, html, "text/html;charset=utf-8");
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
      "Autograder toolbar": (onError: (error: unknown) => void) =>
        editor.installToolbar(togglePanel, onError),
      "Autograder export": () =>
        editor.installExport(
          () => features.export,
          (name, xml, format) => {
            if (format === "xml") {
              downloadFile(`${name}-autograder.xml`, xml, "application/xml;charset=utf-8");
            } else {
              downloadFile(`${name}-autograder.js`, graderSource(xml), "text/javascript;charset=utf-8");
            }
          },
          exportError,
        ),
      "Test authoring": (onError: (error: unknown) => void) =>
        editor.installAuthoring(
          () => features.autofill,
          () => features.deleteRows,
          onError,
        ),
    };
    for (const [feature, install] of Object.entries(hooks)) {
      try {
        install((error) => report(feature, error));
      } catch (error) {
        report(feature, error);
      }
    }
  }
  if (document.readyState === "complete") installEditorHooks();
  else window.addEventListener("load", installEditorHooks, {once: true});
})();

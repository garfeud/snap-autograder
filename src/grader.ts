import * as z from "zod/mini";
import {createSnapRuntime} from "./snap-runtime.ts";
import type {GradeResult} from "./snap-runtime.ts";

export type {GradeResult} from "./snap-runtime.ts";

type GradeValue = GradeResult["rows"][number]["actual"];
const cell: z.ZodMiniType<GradeValue> = z.lazy(() =>
  z.union([z.string(), z.custom<number>(value => typeof value === "number"), z.boolean(), z.null(), z.array(cell)])
);
const resultSchema = z.object({
  rows: z.array(z.object({test: z.string(), expected: cell, actual: cell, pass: cell})),
  summary: z.nullable(z.object({score: cell, percent: cell}))
});

export function parseGradeResult(value: unknown): GradeResult {
  const parsed = resultSchema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join(".");
    throw new Error(`The grader did not return a valid results table${path ? ` (${path})` : ""}.`);
  }
  return parsed.data;
}

export function projectSource(xml: string, name: string | null) {
  return `(${createSnapRuntime.toString()})(window).openProject(${JSON.stringify(xml)}, ${JSON.stringify(name)});`;
}

export function readinessSource() {
  return `Boolean((${createSnapRuntime.toString()})(window).findIDE()?.stage)`;
}

export function graderSource(xml: string) {
  return `// Open the project to grade in Snap!, select its target sprite, and run this in DevTools.
(async () => {
  const {rows, summary} = await (${createSnapRuntime.toString()})(window).grade(${JSON.stringify(xml)});
  return {rows, summary};
})();
`;
}

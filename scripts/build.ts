import {build, file} from "bun";

const targets = {
  tampermonkey: {
    entrypoints: ["src/tampermonkey/tampermonkey.user.ts"],
    naming: "snap-grading-review.user.js",
    target: "browser",
    format: "iife",
  },
  puppeteer: {
    entrypoints: ["src/puppeteer/cli.ts"],
    naming: "snap-grade.mjs",
    target: "bun",
    format: "esm",
    external: ["puppeteer"],
  },
} satisfies Record<string, Bun.BuildConfig>;

type Target = keyof typeof targets;
const targetNames = Object.keys(targets) as Target[];

const [target, ...extraArgs] = process.argv.slice(2);
if (extraArgs.length || (target !== undefined && target !== "tampermonkey" && target !== "puppeteer")) {
  throw new Error("Usage: bun scripts/build.ts [tampermonkey|puppeteer]");
}

const selectedTargets: Target[] = target === undefined ? targetNames : [target];
for (const name of selectedTargets) {
  const banner =
    name === "tampermonkey" ? await file("src/tampermonkey/tampermonkey.meta.txt").text() : undefined;
  await build({...targets[name], outdir: "dist", banner});
}

const targets = {
  tampermonkey: {
    entrypoints: ["src/tampermonkey.user.js"],
    naming: "snap-grading-review.user.js",
    target: "browser",
    format: "iife"
  },
  puppeteer: {
    entrypoints: ["src/puppeteer.mjs"],
    naming: "snap-grade.mjs",
    target: "bun",
    format: "esm",
    external: ["puppeteer"]
  }
};

const [target, ...extraArgs] = process.argv.slice(2);
if (extraArgs.length || (target && !Object.hasOwn(targets, target))) {
  throw new Error("Usage: bun scripts/build.mjs [tampermonkey|puppeteer]");
}

for (const name of target ? [target] : Object.keys(targets)) {
  const banner = name === "tampermonkey" ? await Bun.file("src/tampermonkey.meta.txt").text() : undefined;
  await Bun.build({...targets[name], outdir: "dist", banner});
}

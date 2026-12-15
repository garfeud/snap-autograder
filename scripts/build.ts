import {build, file} from "bun";
import {Argument, Command, InvalidArgumentError} from "commander";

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

const cli = new Command()
  .name("build.ts")
  .addArgument(new Argument("[target]", "build one target or omit it to build both").choices(targetNames))
  .option("--version <tag>", "override the Tampermonkey version using a release tag", parseVersion)
  .option("--update-url <url>", "set the Tampermonkey update and download URL", parseUpdateURL)
  .parse();

const [target] = cli.args as [Target?];
const {version, updateUrl} = cli.opts<{version?: string; updateUrl?: string}>();
if (target === "puppeteer" && (version !== undefined || updateUrl !== undefined)) {
  cli.error("--version and --update-url apply to the Tampermonkey build.");
}

function parseVersion(tag: string) {
  const version = tag.trim().replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+(?:-[\da-z-]+(?:\.[\da-z-]+)*)?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i.test(version)) {
    throw new InvalidArgumentError("Use a release tag like 1.6.1 or v1.6.1.");
  }
  return version;
}

function parseUpdateURL(value: string) {
  const url = URL.parse(value);
  if (url?.protocol !== "https:" || url.username || url.password) {
    throw new InvalidArgumentError("Use an HTTPS URL without credentials.");
  }
  return url.href;
}

async function userscriptMetadata() {
  let metadata = await file("src/tampermonkey/tampermonkey.meta.txt").text();
  if (version !== undefined) {
    metadata = metadata.replace(/^(\/\/ @version[ \t]+).*$/m, (_, prefix) => `${prefix}${version}`);
  }
  if (updateUrl !== undefined) {
    metadata = metadata.replace(
      "// ==/UserScript==",
      () => `// @updateURL    ${updateUrl}\n// @downloadURL  ${updateUrl}\n// ==/UserScript==`,
    );
  }
  return metadata;
}

const selectedTargets: Target[] = target === undefined ? targetNames : [target];
for (const name of selectedTargets) {
  const banner = name === "tampermonkey" ? await userscriptMetadata() : undefined;
  await build({...targets[name], outdir: "dist", banner});
}

// Bundles each entry point into dist/ and copies static files. Load dist/ as an unpacked extension.
import * as esbuild from "esbuild";
import { cp, rm } from "node:fs/promises";

const watch = process.argv.includes("--watch");

await rm("dist", { recursive: true, force: true });
await cp("static", "dist", { recursive: true });
for (const file of ["content/content.css", "options/options.html", "options/options.css", "popup/popup.html", "popup/popup.css"]) {
  await cp(`src/${file}`, `dist/${file}`);
}

const options = {
  entryPoints: {
    "content/content": "src/content/index.ts",
    "options/options": "src/options/options.ts",
    "popup/popup": "src/popup/popup.ts",
  },
  outdir: "dist",
  bundle: true,
  format: "iife",
  target: "chrome120",
  logLevel: "info",
};

if (watch) {
  await (await esbuild.context(options)).watch();
} else {
  await esbuild.build(options);
}

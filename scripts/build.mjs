// Bundles each entry point into dist/ and copies static files. Load dist/ as an unpacked extension.
import * as esbuild from "esbuild";
import { execFileSync, spawn } from "node:child_process";
import { cp, rm } from "node:fs/promises";

const watch = process.argv.includes("--watch");

await rm("dist", { recursive: true, force: true });
await cp("static", "dist", { recursive: true });
for (const file of ["content/content.css", "options/options.html", "popup/popup.html"]) {
  await cp(`src/${file}`, `dist/${file}`);
}

const options = {
  entryPoints: {
    "background/background": "src/background/index.ts",
    "content/content": "src/content/index.ts",
    "options/options": "src/options/options.ts",
    "popup/popup": "src/popup/popup.ts",
  },
  outdir: "dist",
  bundle: true,
  minify: true,
  format: "iife",
  target: "chrome125",
  logLevel: "info",
};

// The settings page and toolbar menu share one stylesheet: fff's Tailwind theme, compiled for the classes src/ uses.
const tailwind = ["node_modules/.bin/tailwindcss", ["-i", "src/ui/app.css", "-o", "dist/ui/app.css", "--minify"]];

if (watch) {
  spawn(tailwind[0], [...tailwind[1], "--watch"], { stdio: "inherit" });
  await (await esbuild.context(options)).watch();
} else {
  execFileSync(...tailwind, { stdio: "inherit" });
  const { metafile } = await esbuild.build({ ...options, metafile: true });
  // The content script runs on every page, so it must not bundle the Effect runtime or the fff components and their libraries.
  const leaked = Object.keys(metafile.outputs["dist/content/content.js"].inputs).filter((f) =>
    /node_modules\/(effect|motion|motion-dom|motion-utils|clsx|tailwind-merge)\/|src\/fluid\//.test(f),
  );
  if (leaked.length) throw new Error(`content script bundles effect or fff via ${leaked[0]}`);
}

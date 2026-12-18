// Builds the Swapsies test page into dist/test-page/ (ignored with dist/). Run it after npm run build, which clears dist/: node src/content/test-page/build.mjs
// Then serve that folder, for example: npx serve dist/test-page
import * as esbuild from "esbuild";
import { cp, mkdir } from "node:fs/promises";

const out = "dist/test-page";
await mkdir(out, { recursive: true });
await cp("src/content/test-page/index.html", `${out}/index.html`);
await cp("src/content/content.css", `${out}/content.css`);
await esbuild.build({
  entryPoints: { page: "src/content/test-page/page.ts" },
  outdir: out,
  bundle: true,
  format: "iife",
  target: "chrome120",
});

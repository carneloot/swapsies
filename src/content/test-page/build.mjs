// Builds the Swapsies test page into dist/test-page/ (ignored with dist/). Run it after npm run build, which clears dist/: node src/content/test-page/build.mjs
// Then serve that folder, for example: npx serve dist/test-page
import { build } from "vite";
import { cp, mkdir } from "node:fs/promises";

const out = "dist/test-page";
await mkdir(out, { recursive: true });
await cp("src/content/test-page/index.html", `${out}/index.html`);
await cp("src/content/content.css", `${out}/content.css`);
await build({
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  build: {
    outDir: out,
    emptyOutDir: false,
    minify: false,
    target: "chrome120",
    rolldownOptions: {
      input: { page: "src/content/test-page/page.ts" },
      output: { format: "iife", entryFileNames: "[name].js" },
    },
  },
});

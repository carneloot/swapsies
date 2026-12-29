// Builds the extension into dist/. Load dist/ as an unpacked extension.
// The settings page and toolbar menu build as ES modules and share chunks and fff's Tailwind stylesheet. The page script and
// the background worker each build as one classic script: Chrome loads content scripts that way,
// and the manifest names the worker without "type": "module".
/// <reference types="vitest/config" />
import { readFile, rm } from "node:fs/promises";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

// The page script runs on every page, so it must not bundle the Effect runtime or the fff components and their libraries.
const CONTENT_FORBIDDEN = /node_modules\/(effect|motion|motion-dom|motion-utils|clsx|tailwind-merge|onnxruntime-web)\/|src\/fluid\//;

function contentScriptGuard(): Plugin {
  return {
    name: "swapsies:content-script",
    async generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        const leaked = Object.keys(chunk.modules).find((id) => CONTENT_FORBIDDEN.test(id));
        if (leaked) this.error(`content script bundles ${leaked}`);
      }
      // The manifest injects this stylesheet next to the script.
      this.emitFile({ type: "asset", fileName: "content/content.css", source: await readFile("src/content/content.css") });
    },
  };
}

// One classic script per environment, named as the manifest expects.
const script = (name: string, entry: string) => ({
  consumer: "client" as const,
  build: {
    copyPublicDir: false,
    rolldownOptions: {
      input: { [name]: entry },
      output: { format: "iife" as const, entryFileNames: "[name].js" },
    },
  },
});

export default defineConfig({
  root: "src",
  publicDir: "../static",
  base: "./",
  build: {
    outDir: "../dist",
    emptyOutDir: false,
    target: "chrome125",
    modulePreload: false,
  },
  builder: {
    // Clears dist/ once: emptying it per environment would drop the others' files on a watch rebuild.
    async buildApp(builder) {
      await rm("dist", { recursive: true, force: true });
      for (const environment of Object.values(builder.environments)) await builder.build(environment);
    },
  },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          input: { options: "src/options/options.html", popup: "src/popup/popup.html", ocr: "src/ocr/offscreen.html" },
          output: {
            entryFileNames: "[name]/[name].js",
            chunkFileNames: "shared/[name].js",
            // Both pages link one stylesheet; keep it where their source links it.
            assetFileNames: (asset) => (asset.names.some((n) => n.endsWith(".css")) ? "ui/app[extname]" : "shared/[name][extname]"),
          },
        },
      },
    },
    content: script("content/content", "src/content/index.ts"),
    background: script("background/background", "src/background/index.ts"),
  },
  // Sources live under src/, tests under test/.
  test: { root: "." },
  plugins: [
    // Compiles src/ui/app.css, which both pages link, for the classes src/ uses.
    ...tailwindcss().map((plugin) => ({ ...plugin, applyToEnvironment: (env: { name: string }) => env.name === "client" })),
    { ...contentScriptGuard(), applyToEnvironment: (env) => env.name === "content" },
  ],
});

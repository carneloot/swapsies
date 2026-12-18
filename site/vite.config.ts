// Builds the landing page into site/dist/: Effect UI prerenders every page to static HTML,
// and the browser hydrates it for the live demo. Separate from the extension's build.
import tailwindcss from "@tailwindcss/vite";
import { plugin as effectUi } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";

export default defineConfig({
  build: { target: "es2022" },
  plugins: [tailwindcss(), effectUi({ entry: "/src/entry.server.ts" })],
});

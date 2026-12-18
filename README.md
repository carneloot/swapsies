# Swapsies

A Chrome extension (Manifest V3) that converts times and units on the page in place. It swaps the value where it stands, marks it with a dotted underline, and shows the original when you tap it. You choose the time zones and units once in settings; there is no popup to type numbers into.

## Develop

```sh
npm install
npm run check   # typecheck, lint, tests, build
npm run watch   # rebuild on change
```

The build uses Vite (with Rolldown and the Oxc minifier), configured in `vite.config.ts`, and compiles the Tailwind stylesheet for the settings page and toolbar menu; tests run on Vitest and linting on oxlint. Load `dist/` in `chrome://extensions` with Developer mode on and "Load unpacked". Swapsies needs Chrome 125 or later.

To skip building, download the `swapsies-<version>` artifact from the latest [Build](../../actions/workflows/build.yml) run on main and unzip it. The same zip uploads to the Chrome Web Store as is.

To release, bump `version` in `static/manifest.json`, then push a matching tag such as `v0.2.0`. The Build workflow attaches `swapsies-0.2.0.zip` to a GitHub Release for that tag. A tag with a suffix, such as `v0.2.0-rc.1`, makes a prerelease.

For a page to try the content script without installing it, run `node src/content/test-page/build.mjs` after `npm run build` and open `dist/test-page/index.html`. It accepts `?rows=N`, `?style=` and `?animation=`.

## Layout

| Path | What it holds |
|---|---|
| `src/shared/` | The settings shape, defaults, storage helpers, and the `Conversion` type every part uses |
| `src/engine/` | Finds and converts times and units in plain text. Uses Effect; runs only in the background worker |
| `src/background/` | Service worker that answers the page script's conversion requests with the engine and shows each tab's count of converted values on the toolbar badge, with a grey icon on tabs whose site is off |
| `src/content/` | Page scanning and the Flip display with its six animations. Plain TypeScript, no Effect, since it runs on every page |
| `src/options/` | The settings page |
| `src/popup/` | The toolbar menu with the per-site on/off switch and the page's count of converted values |
| `static/` | Manifest, icons, and the product name in `_locales/en/messages.json` |
| `assets/` | Icon sources: `icon.svg` for the 32, 48 and 128 px PNGs, and the heavier `icon-16.svg` for 16 px. The `icon-off` pair is the grey icon shown while a site is off |

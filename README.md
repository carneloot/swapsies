<p align="center">
  <img src="docs/banner.png" alt="Swapsies: 55 mph becomes 89 km/h, 9:00 AM PT becomes 18:00 CET, 72°F becomes 22 °C" width="100%">
</p>

**Every number, your units.** Swapsies is a Chrome extension that rewrites times and measurements on the page you're reading into your own time zone and units, right where they stand. "55 mph" becomes "88.5 km/h", "Saturday at 6:00 PM PT" becomes your local time, and a dotted underline marks each swap. Tap one to see your other time zones, then the original text.

There's no popup to type numbers into. You pick your zones and units once, and Swapsies handles every site after that.

<p align="center">
  <img src="docs/demo.gif" alt="An article about the Pacific Coast Highway. Miles, mph, feet and °F scramble into km, km/h, m and °C as the page loads. Tapping the event time cycles it through Amsterdam, Tokyo and the original Pacific time." width="840">
</p>

## What it does

- **Converts in place:** times with a time zone, plus distance, speed, temperature, weight and volume.
- **Tap to cycle:** each swapped time steps through up to five of your zones, then the original. Units flip back to the original.
- **Stays out of the way:** it skips inputs, editable text, `code` and `pre` blocks, and copy and find-in-page still see the page's own text.
- **Three styles and six animations:** Flip swaps the value in place (the default), Brackets and Sticker keep the original next to the conversion. Animations go from None and Fade to Roll, Scramble (the default), Squish and Board flip, and all respect `prefers-reduced-motion`.
- **Video text on YouTube:** off until you turn it on in settings. Then pause a video and Swapsies reads the numbers in the picture, such as a speedometer or a recipe overlay, and shows each one converted under it. PaddleOCR runs on your computer in an offscreen extension page, only on pause, and loads on the first one.
- **Per-site switch:** turn it off for a site in one click from the toolbar. The badge counts the swaps on the current tab, and the icon goes grey where Swapsies is off.
- **Quick convert:** type a value into the toolbar menu, like `30 miles` or `3pm EST`, and it converts as you type with your settings. Handy for values you hear in a video. It works on any tab, even where Swapsies is off.
- **Pages can opt out:** a page with `<meta name="swapsies" content="off">` stays as written, whatever the toolbar switch says. The Swapsies site uses it so its live demo runs alone.
- **Private:** no network requests, no accounts, no analytics. See [PRIVACY.md](PRIVACY.md).

<table>
  <tr>
    <td><img src="docs/units.png" alt="A travel article with km, km/h, °C and m swapped in and underlined"></td>
    <td><img src="docs/time-zones.png" alt="A launch week schedule with every session time shown in JST and CET"></td>
  </tr>
  <tr>
    <td><img src="docs/settings.png" alt="The settings page with a live preview, the time zone list and the units section"></td>
    <td><img src="docs/toolbar-menu.png" alt="The toolbar menu with the site's on/off switch and the count of swapped values"></td>
  </tr>
</table>

<p align="center">
  <img src="docs/styles.png" alt="The same ingredient list in the Flip, Brackets and Sticker styles, above the six animation choices">
</p>

## Install it

[**Add Swapsies to Chrome**](https://chromewebstore.google.com/detail/swapsies/dbgongeddfegljbibacipghjfpegmbgd) from the Chrome Web Store. Chrome keeps it up to date. Then pin Swapsies to the toolbar and open **Settings** from its menu to choose your zones and units.

Swapsies needs Chrome 125 or later.

### Install the zip instead

Each [GitHub release](https://github.com/carneloot/swapsies/releases/latest) also comes as a zip you can load unpacked:

1. Download `swapsies-<version>.zip` from the [latest release](https://github.com/carneloot/swapsies/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder (the one with `manifest.json` in it).

Chrome won't update an unpacked extension for you, so repeat these steps with a new release's zip to upgrade.

## How it's built

Swapsies runs a content script on every page you open, so most of the design keeps that script small and the page fast. The conversion logic lives in the background service worker instead, and the page script sends it text in batches.

```text
 each tab                                       background service worker
┌─────────────────────────┐      texts        ┌─────────────────────────┐
│ page script, 17 KB      │ ────────────────▶ │ Engine (Effect service) │
│ plain TypeScript        │                   │ times, zones and units  │
│ scan → batch → render   │ ◀──────────────── │ settings read per batch │
└─────────────────────────┘    conversions    └─────────────────────────┘
             │                                             ▲
             └────────── swap count, site on/off ──────────┘
                    (worker sets the tab's badge and icon)
```

**The page script is plain TypeScript with no dependencies.** It's 17 KB (7 KB gzipped). It walks text nodes in idle time and skips any node without a digit. It converts an element only once it comes within 300 px of the viewport, so nothing shifts while you read. A `MutationObserver` picks up content added later, and every swap can be undone, which is how turning a site off restores the page. The build fails if the page script ever bundles Effect, ONNX Runtime, the UI components or their libraries ([`vite.config.ts`](vite.config.ts)).

**The engine runs in the worker as an [Effect](https://effect.website) service.** `findConversions` in [`src/engine`](src/engine/index.ts) is plain and synchronous, so matching each text has no Effect overhead. The `Engine` service wraps it and gets its settings and clock from Effect layers. The worker reads settings on every batch, about 1 ms, so a settings change applies on the next scan without a cache to invalidate. Tests use the same `Engine` with fixed settings.

**The settings page and toolbar menu use Effect UI** with [Fluid Functionalism](https://www.fluidfunctionalism.com) (fff) components and Tailwind. They load only when you open them, so they can be heavier than the page script.

| Path | What it holds |
|---|---|
| `src/content/` | Page scanning, rendering and the six animations. No Effect, since it runs on every page |
| `src/content/test-page/` | A standalone page that runs the real page script and engine without installing the extension |
| `src/ocr/` | The offscreen page that reads paused video frames with PaddleOCR models from `static/ocr/` |
| `src/engine/` | Finds and converts times, zones and units in plain text. Runs only in the background worker |
| `src/background/` | Service worker: answers conversion requests and sets each tab's badge count and icon |
| `src/options/` | The settings page, with a live preview |
| `src/popup/` | The toolbar menu with the quick-convert box, the per-site switch and the page's swap count |
| `src/shared/` | Settings shape, defaults, storage helpers, messages and the `Conversion` type |
| `src/fluid/` | The fff components, copied in under their MIT license |
| `static/` | Manifest, icons, and the product name and summary in `_locales/en/messages.json` |
| `assets/` | Icon sources: `icon.svg` for 32, 48 and 128 px, the heavier `icon-16.svg` for 16 px, and the grey `icon-off` pair |
| `test/` | Vitest suites for the engine, page script, settings and settings page |
| `site/` | The landing page at swapsies.carneloot.com, and its Alchemy deploy |

## Run it locally

You need Node.js (the LTS release) and Chrome 125 or later.

```sh
npm install
npm run watch   # rebuild dist/ on every change
npm run check   # typecheck, lint and test
npm run verify  # check, then build, as CI runs it
```

Load `dist/` with **Load unpacked** in `chrome://extensions`, then click the reload icon on the Swapsies card after each rebuild. The build uses Vite with Rolldown and the Oxc minifier, tests run on Vitest, and oxlint lints with warnings treated as errors.

To work on the page script without the extension, build the test page and serve it:

```sh
npm run build
node src/content/test-page/build.mjs
npx serve dist/test-page
```

Open the root URL it prints. The page runs the real page script and engine against a short article, a live feed and a 400-row spec table, with buttons for each style and animation. Add `?rows=N` to change the table length, or `?style=` and `?animation=` to start with a given style and animation, as in `/?rows=50&style=sticker`. It also reports long tasks, so you can check that scanning never blocks the page.

## Landing page

[swapsies.carneloot.com](https://swapsies.carneloot.com) lives in `site/`. It's one Effect UI component with the fff components, the same setup as the settings page. The build prerenders it to static HTML, so the page shows before any script loads, and the browser then hydrates it for the live demo, which runs the real page script and engine on a sample article.

```sh
npm install                # the page uses the root install
cd site
npm install                # Alchemy, only needed to deploy
npm run dev                # local server with the live demo
npm run build              # prerendered site in site/dist
npm run deploy             # build and deploy to Cloudflare
```

[Alchemy](https://alchemy.run) deploys `site/dist` as an assets-only Cloudflare Worker on the custom domain, as declared in [`site/alchemy.run.ts`](site/alchemy.run.ts). The extension's build and the Build workflow don't touch `site/`.

Pushes to `main` that change the page deploy it through the [Deploy site](.github/workflows/deploy-site.yml) workflow, which you can also run by hand. The `production` environment needs the `OP_SERVICE_ACCOUNT_TOKEN` secret for a 1Password service account with access to:

- Vault: `Secrets`
- Item: `swapsies`
- Fields: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`

The Cloudflare token needs Workers Scripts and Secrets Store edit access on the account, plus Workers Routes and DNS edit access on the `carneloot.com` zone. Alchemy keeps its state in a `swapsies-state` Worker in the same account, with its credentials in the Secrets Store, and creates it on the first deploy. To deploy from your machine instead, run `npx alchemy profile edit --add Cloudflare` once in `site/` to sign in.

## Releases

Every pull request, push to `main` and version tag runs the [Build](.github/workflows/build.yml) workflow, which runs `npm run check`, then `npm run build`, and uploads `dist/` as a `swapsies-<version>` artifact. That zip loads unpacked and uploads to the Chrome Web Store as it is.

To cut a release:

1. Bump `version` in `static/manifest.json` and `package.json`.
2. Merge to `main`, then push a matching tag, such as `v1.0.2`.
3. The workflow builds `swapsies-1.0.2.zip` and `swapsies-1.0.2.crx` and attaches both to a new GitHub Release with generated notes.

The workflow fails if the tag doesn't match the manifest version. A tag with a suffix, such as `v1.1.0-rc.1`, publishes a prerelease. Uploading to the Chrome Web Store is still a manual step: upload the `.crx`, which Chrome signs with the key that the store's Verified CRX Uploads setting checks.

The release job runs in the `production` environment and loads the signing key from 1Password at `op://Secrets/swapsies/CRX_PRIVATE_KEY_BASE64`. That field holds the PEM private key as one line of base64, made with `openssl base64 -A -in privatekey.pem`. The key never lives in the repository, and pull request builds never see it.

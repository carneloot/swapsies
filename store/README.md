# Chrome Web Store listing

What the [Chrome Web Store dashboard](https://chrome.google.com/webstore/devconsole) holds for Swapsies, in dashboard order. When a change makes any of it wrong, update this file in the same pull request, then copy the changed fields into the dashboard when you publish.

## Publishing a version

1. Bump `version` in `package.json`, `package-lock.json` and `static/manifest.json`, then commit, as in `chore: release 1.0.3`.
2. Push a tag `v<version>`. The Build workflow attaches `swapsies-<version>.zip` to a GitHub Release.
3. In the dashboard, open **Package** and upload that zip. Then update any fields below that changed since the last version, and submit for review.

## Title and summary come from the manifest

The dashboard has no fields for these. It reads `name` (75 characters max) and `description` (132 characters max) from the uploaded zip, and Swapsies fills both from [`static/_locales/en/messages.json`](../static/_locales/en/messages.json) (`appName` and `appDescription`).

## Store listing tab

**Category:** Productivity → Tools

**Language:** English

**Detailed description** (16,000 characters max):

```text
Every number, your units. Tap to swap back.

Swapsies finds times, distances, speeds, temperatures, weights and volumes on the pages you read and swaps them for your own time zone and units, right where they stand. "55 mph" becomes "89 km/h". "Saturday at 6:00 PM PT" becomes your local time. On pages, it happens on its own, with nothing to type.

HOW IT WORKS
• Each swapped value gets a dotted underline, so you always know what changed.
• Tap a swap to see your other time zones, then the original text. Tap again to cycle back.
• Copy and find-in-page still see the page's own text.
• Text you type, editable fields and code blocks stay as written.

VIDEO TEXT ON YOUTUBE
• Turn on "Read numbers in paused YouTube videos" in Settings. It's off until you do.
• Pause a YouTube video and Swapsies reads the numbers in the picture, like a speedometer, a recipe overlay or a weather map. Each value it finds gets an outline and its conversion just under it.
• Press play and they disappear. Nothing runs while the video plays.
• The text recognition runs on your computer with a model that ships inside the extension. Video frames never leave your browser.

QUICK CONVERT
• Heard "30 miles" or "3pm EST" in a video? Type it into the box at the top of the toolbar menu and see it in your units and time zones as you type.
• It works on any tab, even where Swapsies is off.

SET IT ONCE
• Pick up to five time zones. Swapsies starts with your computer's zone and clock style.
• Choose the unit for each kind of number: km, m, mi or ft for distance; km/h, m/s or mph for speed; °C or °F; kg or lb; L, mL, gal or fl oz. Set any kind to Off to leave it alone.
• Turn Swapsies off for any site in one tap from the toolbar menu. Docs and code sites start switched off.

MAKE IT YOURS
• Flip (default) swaps the value in place.
• Brackets keeps the original and adds the conversion after it.
• Sticker adds a small chip with an icon after the original.
• Six animations, from calm to goofy: None, Fade, Roll, Scramble (default), Squish and Board flip. Swapsies follows your system's reduced-motion setting.

LIGHT ON YOUR BROWSER
• Swapsies only looks at what's on screen, and only when the browser is idle.
• The script on each page is small. The conversion runs in the extension's background worker.
• Video text is read only when you pause, and the recognition model loads only the first time you do.
• The toolbar badge counts the swaps on the current page. The icon turns grey on sites where Swapsies is off.

PRIVATE BY DESIGN
Swapsies works entirely inside your browser. It makes no network requests, has no accounts, no analytics and no ads, and never sends page text or video frames anywhere. Your settings sync through your own Chrome profile.

Needs Chrome 125 or later.
```

**Graphic assets**, from [`images/`](images):

| Field | File | Size |
| --- | --- | --- |
| Store icon | `store-icon-128.png` | 128×128, 96 px artwork with 16 px transparent padding |
| Screenshots, in this order | `screenshot-1.png` to `screenshot-5.png` | 1280×800 |
| Small promo tile | `promo-small-440x280.png` | 440×280 |
| Marquee promo tile | `promo-marquee-1400x560.png` | 1400×560. Optional, but the store only features items in the marquee if they have one |

| # | Caption in the image |
| --- | --- |
| 1 | Every number, in your units |
| 2 | Times in your time zone |
| 3 | Pick a style, and how it moves |
| 4 | Set it once |
| 5 | Convert what you hear |

**YouTube video:** empty.

**Homepage URL:** https://github.com/carneloot/swapsies

**Support URL:** https://github.com/carneloot/swapsies/issues

**Mature content:** off.

## Privacy practices tab

**Single purpose** (1,000 characters max):

```text
Swapsies shows times and measurements on web pages in the user's own time zone and units. It finds times with a time zone, distances, speeds, temperatures, weights and volumes in the visible text of a page and replaces them in place with the converted value. Tapping a converted value shows the original or other zones. When the user turns on video text in settings and then pauses a YouTube video, it reads the times and measurements shown in the paused frame on the device and shows them converted over the video. The toolbar menu also converts a time or measurement the user types into it.
```

**storage justification:**

```text
Saves the user's settings: chosen time zones, 12- or 24-hour clock, preferred unit for each kind of measurement, display style, animation, whether video text is on, and the list of sites where Swapsies is turned off. Settings are kept in chrome.storage.sync so they follow the user's Chrome profile. Nothing else is stored.
```

**activeTab justification:**

```text
When the user opens the toolbar menu, Swapsies reads the current tab's address to show the site's on/off switch for that site and to ask the page for its count of converted values. It reads nothing until the user clicks the toolbar button, and it keeps nothing beyond a hostname the user chooses to turn off.
```

**offscreen justification:**

```text
When the user has turned on video text in settings and pauses a YouTube video, Swapsies reads the numbers shown in the paused frame with a text recognition model that ships inside the extension. The model runs with WebAssembly in an offscreen document, so it stays out of the web page and out of the background service worker. The document opens on the first pause, handles one frame at a time, and closes itself after five minutes without use. Frames and the text read from them never leave the browser.
```

**Host permission justification** (the content script runs on `http://*/*` and `https://*/*`):

```text
Swapsies's single purpose is converting times and measurements wherever the user reads them, so its content script must run on every http and https page. The script reads the visible text of the page, sends that text to the extension's own background service worker for conversion, and replaces matched values in place. Page text never leaves the browser: the extension makes no network requests. Users can turn Swapsies off for any site from the toolbar menu.
```

**Remote code:** No, I am not using remote code. All scripts are bundled in the package, including the ONNX Runtime WebAssembly file and the PaddleOCR models used to read paused video frames. The manifest's `'wasm-unsafe-eval'` lets the extension's own pages compile that bundled WebAssembly; it does not allow scripts from anywhere else.

**Data usage:** tick **Website content** only. Swapsies reads page text, and the paused frame of a YouTube video, to find values to convert, and the store's User Data FAQ asks for that to be disclosed even when it never leaves the device. Leave every other category unticked.

Tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://github.com/carneloot/swapsies/blob/main/PRIVACY.md. Keep [PRIVACY.md](../PRIVACY.md) and its date current; the store links to it rather than copying it.

## Distribution tab

**Payments:** free. **Visibility:** public, all regions.

**Test instructions** (for reviewers):

```text
No account or login is needed. Open any page that mentions times with a time zone or imperial units, for example a US news article or weather page. Values such as "55 mph", "72°F" or "6:00 PM PT" are replaced in place with a dotted underline; click one to see the original. To check video text, open Settings, turn on "Read numbers in paused YouTube videos", then on YouTube open a video that shows a number with a unit on screen, such as a car's speedometer or a recipe overlay, and pause it: after about a second the value is outlined with its conversion underneath, and pressing play removes it. The first pause takes a little longer while the recognition model loads. Typing a value such as "30 miles" into the box at the top of the toolbar menu shows it converted, on any tab. The toolbar menu turns Swapsies off for the current site, and the settings page (Settings in the menu) changes zones, units, style, animation and video text.
```

## Rebuilding the images

[`mockups/`](mockups) holds the demo pages and the pages that compose each image. Screenshots 1 to 5 combine captures of the real extension (`mockups/compose/raw-*.png`) with a drawn browser window and caption, so changing a caption only needs a re-render. Retake a `raw-*.png` capture when the part of the UI it shows changes.

The demo pages need Swapsies running, so the screenshots render over http with headless Chrome. Run these from the repository root after `npm run build`:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 &
chrome --headless=new --user-data-dir=/tmp/swapsies-store --remote-debugging-port=9333 \
  "--host-resolver-rules=MAP *.example 127.0.0.1:8765" \
  --load-extension=dist --disable-extensions-except=dist about:blank &
for n in 1 2 3 4 5; do
  node store/mockups/shot.mjs "http://coastline.example/store/mockups/compose/shots.html?n=$n" store/images/screenshot-$n.png 1280 800
done
```

The promo tiles render from `file://`, where Swapsies doesn't run and so leaves their sample values alone:

```sh
node store/mockups/shot.mjs "file://$PWD/store/mockups/compose/tiles.html?t=small" store/images/promo-small-440x280.png 440 280
node store/mockups/shot.mjs "file://$PWD/store/mockups/compose/tiles.html?t=marquee" store/images/promo-marquee-1400x560.png 1400 560
```

The raw captures used the settings Amsterdam and Tokyo time zones, metric units, Flip style and Scramble animation. Page captures are `agent-browser --cdp 9333` screenshots of `http://coastline.example/store/mockups/road.html` (and `event.html`, `recipe.html`) at viewport `896 483 2.5`, which the composed shots show at 125%. The toolbar menu capture, `raw-popup.png`, opens `popup/popup.html` in a tab with `chrome.tabs.query` replaced to return the article's tab, at a 260 px wide viewport and scale 2.5, with "30 miles" typed into the convert box. `shots.html` turns Swapsies off with its meta tag, so captions keep their own values.

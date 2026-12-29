// Background service worker: runs the engine for the page script.
import { Effect, Layer, ManagedRuntime } from "effect";
import { Engine, EngineSettings } from "../engine";
import { badgeText, isConvertRequest, isCountReport, isOcrRequest, type ConvertResponse, type OcrResponse, type OcrRun } from "../shared/messages";
import { loadSettings } from "../shared/settings";

// Reads storage on every batch (about 1 ms) rather than caching it: a cache updated by
// storage.onChanged can lag the page's own re-scan after a settings change.
const LiveSettings = Layer.succeed(EngineSettings, EngineSettings.of({ get: Effect.promise(loadSettings) }));
const runtime = ManagedRuntime.make(Engine.layer.pipe(Layer.provide(LiveSettings)));

// Global colors: Chrome clears per-tab ones on every page load. White on this orange passes 4.5:1.
chrome.action.setBadgeBackgroundColor({ color: "#c2410c" });
chrome.action.setBadgeTextColor({ color: "#ffffff" });

// Rooted paths: Chrome resolves setIcon paths against this worker's folder, not the extension root.
const icons = (prefix: string) => ({ 16: `/icons/${prefix}16.png`, 32: `/icons/${prefix}32.png`, 48: `/icons/${prefix}48.png`, 128: `/icons/${prefix}128.png` });
const ON_ICONS = icons("");
const OFF_ICONS = icons("off-");

const OFFSCREEN = "ocr/offscreen.html";
let opening: Promise<void> | null = null;

/** Opens the offscreen OCR page unless it is open. It closes itself when idle. */
async function openOcr(): Promise<void> {
  const open = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] });
  if (open.length) return;
  opening ??= chrome.offscreen
    .createDocument({ url: OFFSCREEN, reasons: [chrome.offscreen.Reason.WORKERS], justification: "Reads the text in a paused video frame on the device" })
    .finally(() => (opening = null));
  await opening;
}

// Listeners must be registered synchronously at startup so Chrome can wake the worker for them.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (isCountReport(message)) {
    // Per-tab text and icon reset when the tab loads another page, so a stale count or grey icon never carries over.
    const tabId = sender.tab?.id;
    if (tabId !== undefined && tabId >= 0) {
      chrome.action.setBadgeText({ tabId, text: badgeText(message.count) }).catch(() => {});
      chrome.action.setIcon({ tabId, path: message.off ? OFF_ICONS : ON_ICONS }).catch(() => {});
    }
    return false;
  }
  if (isOcrRequest(message)) {
    openOcr()
      .then(() => chrome.runtime.sendMessage({ type: "swapsies/ocr-run", image: message.image } satisfies OcrRun))
      .then(
        (response: OcrResponse) => sendResponse(response),
        (error) => sendResponse({ ok: false, error: String(error) } satisfies OcrResponse),
      );
    return true;
  }
  if (!isConvertRequest(message)) return false;
  runtime.runPromise(Effect.flatMap(Engine, (engine) => engine.convert(message.texts))).then(
    (results) => sendResponse({ ok: true, results } satisfies ConvertResponse),
    (error) => sendResponse({ ok: false, error: String(error) } satisfies ConvertResponse),
  );
  return true; // Keeps the channel open for the async response.
});

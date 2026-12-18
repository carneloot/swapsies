// Background service worker: runs the engine for the page script.
import { Effect } from "effect";
import { findConversions } from "../engine";
import { isConvertRequest, type ConvertResponse } from "../shared/messages";
import { loadSettings, watchSettings } from "../shared/settings";

// Cache settings for the worker's lifetime instead of reading storage on every batch.
let settings = loadSettings();
watchSettings((next) => (settings = Promise.resolve(next)));

const convert = Effect.fn("Background.convert")(function* (texts: readonly string[]) {
  const current = yield* Effect.promise(() => settings);
  const now = new Date();
  return texts.map((text) => findConversions(text, current, now));
});

// Listeners must be registered synchronously at startup so Chrome can wake the worker for them.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!isConvertRequest(message)) return false;
  Effect.runPromise(convert(message.texts)).then(
    (results) => sendResponse({ ok: true, results } satisfies ConvertResponse),
    (error) => sendResponse({ ok: false, error: String(error) } satisfies ConvertResponse),
  );
  return true; // Keeps the channel open for the async response.
});

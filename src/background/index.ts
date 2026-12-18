// Background service worker: runs the engine for the page script.
import { Effect, Layer, ManagedRuntime } from "effect";
import { Engine, EngineSettings } from "../engine";
import { isConvertRequest, type ConvertResponse } from "../shared/messages";
import { loadSettings } from "../shared/settings";

// Reads storage on every batch (about 1 ms) rather than caching it: a cache updated by
// storage.onChanged can lag the page's own re-scan after a settings change.
const LiveSettings = Layer.succeed(EngineSettings, EngineSettings.of({ get: Effect.promise(loadSettings) }));
const runtime = ManagedRuntime.make(Engine.layer.pipe(Layer.provide(LiveSettings)));

// Listeners must be registered synchronously at startup so Chrome can wake the worker for them.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!isConvertRequest(message)) return false;
  runtime.runPromise(Effect.flatMap(Engine, (engine) => engine.convert(message.texts))).then(
    (results) => sendResponse({ ok: true, results } satisfies ConvertResponse),
    (error) => sendResponse({ ok: false, error: String(error) } satisfies ConvertResponse),
  );
  return true; // Keeps the channel open for the async response.
});

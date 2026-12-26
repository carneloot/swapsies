// Storage and browser access for the settings page and toolbar menu, as Effect services,
// so Commands and Subscriptions can be faked in tests.
import { Context, Effect, Layer, Option, Queue, Schema, Stream } from "effect";
import { COUNT_REQUEST, isCountReport, OPTED_OUT, requestConversions } from "../shared/messages";
import { DEFAULT_SETTINGS, STORAGE_KEY, withDefaults } from "../shared/settings";
import { SettingsSchema } from "../shared/schema";
import type { Conversion, Settings } from "../shared/types";

/** Fills missing fields, then validates. Stored data that still fails validation falls back to the defaults. */
export const decodeStored = (raw: unknown): Settings => {
  const filled = raw && typeof raw === "object" ? withDefaults(raw) : DEFAULT_SETTINGS;
  return Option.getOrElse(Schema.decodeUnknownOption(SettingsSchema)(filled), () => DEFAULT_SETTINGS);
};

export class SettingsStore extends Context.Service<
  SettingsStore,
  {
    readonly load: Effect.Effect<Settings>;
    /** Merges a change into what is stored now and saves the whole object, like `saveSettings`. */
    readonly save: (change: Partial<Settings>) => Effect.Effect<Settings, Error>;
    /** Every save made by any page of the extension, this one included. */
    readonly changes: Stream.Stream<Settings>;
  }
>()("swapsies/SettingsStore") {
  static readonly layer = Layer.sync(this, () => {
    const load = Effect.promise(() => chrome.storage.sync.get(STORAGE_KEY)).pipe(Effect.map((data) => decodeStored(data[STORAGE_KEY])));
    return {
      load,
      save: (change) =>
        Effect.gen(function* () {
          const next = decodeStored({ ...(yield* load), ...change });
          yield* Effect.tryPromise({
            try: () => chrome.storage.sync.set({ [STORAGE_KEY]: next }),
            catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
          });
          return next;
        }),
    changes: Stream.callback<Settings>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
            if (area === "sync" && STORAGE_KEY in changes) Queue.offerUnsafe(queue, decodeStored(changes[STORAGE_KEY].newValue));
          };
          chrome.storage.onChanged.addListener(listener);
          return listener;
        }),
        (listener) => Effect.sync(() => chrome.storage.onChanged.removeListener(listener)),
      ),
    ),
    };
  });
}

export class Browser extends Context.Service<
  Browser,
  {
    /** The tab the toolbar menu was opened on. */
    readonly activeTab: Effect.Effect<{ readonly id: number | undefined; readonly url: string | undefined }>;
    /** Values converted on a tab: its count now, if its page script answers, then each change. A page that opts out answers `OPTED_OUT`. */
    readonly swapCounts: (tabId: number) => Stream.Stream<number | typeof OPTED_OUT>;
    readonly openSettings: Effect.Effect<void>;
    /** What the background engine finds in one text, with the stored settings, as on a page. */
    readonly convert: (text: string) => Effect.Effect<Conversion[], Error>;
  }
>()("swapsies/Browser") {
  static readonly layer = Layer.succeed(this, {
    activeTab: Effect.promise(() => chrome.tabs.query({ active: true, currentWindow: true })).pipe(Effect.map(([tab]) => ({ id: tab?.id, url: tab?.url }))),
    swapCounts: (tabId) =>
      Stream.callback<number | typeof OPTED_OUT>((queue) =>
        Effect.acquireRelease(
          Effect.sync(() => {
            let live = false;
            const listener = (message: unknown, sender: chrome.runtime.MessageSender) => {
              if (!isCountReport(message) || sender.tab?.id !== tabId) return;
              live = true;
              Queue.offerUnsafe(queue, message.count);
            };
            chrome.runtime.onMessage.addListener(listener);
            // No page script, as on a page opened before Swapsies was installed, means no count.
            chrome.tabs.sendMessage(tabId, { type: COUNT_REQUEST }).then(
              (count: unknown) => (typeof count === "number" || count === OPTED_OUT) && !live && Queue.offerUnsafe(queue, count),
              () => {},
            );
            return listener;
          }),
          (listener) => Effect.sync(() => chrome.runtime.onMessage.removeListener(listener)),
        ),
      ),
    openSettings: Effect.promise(() => chrome.runtime.openOptionsPage()).pipe(Effect.andThen(Effect.sync(() => window.close()))),
    convert: (text) =>
      Effect.tryPromise({
        try: () => requestConversions([text]),
        catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
      }).pipe(Effect.map(([found]) => found ?? [])),
  });
}

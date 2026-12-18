// Storage and browser access for the settings page and toolbar menu, as Effect services,
// so Commands and Subscriptions can be faked in tests.
import { Context, Effect, Layer, Option, Queue, Schema, Stream } from "effect";
import { DEFAULT_SETTINGS, STORAGE_KEY, withDefaults } from "../shared/settings";
import { SettingsSchema } from "../shared/schema";
import type { Settings } from "../shared/types";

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
    /** The URL of the tab the toolbar menu was opened on, if it has one. */
    readonly activeTabUrl: Effect.Effect<string | undefined>;
    readonly openSettings: Effect.Effect<void>;
  }
>()("swapsies/Browser") {
  static readonly layer = Layer.succeed(this, {
    activeTabUrl: Effect.promise(() => chrome.tabs.query({ active: true, currentWindow: true })).pipe(Effect.map(([tab]) => tab?.url)),
    openSettings: Effect.promise(() => chrome.runtime.openOptionsPage()).pipe(Effect.andThen(Effect.sync(() => window.close()))),
  });
}

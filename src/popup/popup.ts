import { Effect, Layer, Schema, Stream } from "effect";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import { OPTED_OUT } from "../shared/messages";
import { SettingsSchema } from "../shared/schema";
import { normalizeHost } from "../shared/settings";
import { Browser, SettingsStore } from "../options/store";
import { setSiteEnabled, skippedBy } from "./site-toggle";
import { Button } from "../fluid/components/button";
import { Switch } from "../fluid/components/switch";
import { field as inputField } from "../fluid/components/input/classes";

/** One value found in the typed text, and what it reads as in each target (every time zone, for a time). */
const Found = Schema.Struct({ original: Schema.String, targets: Schema.Array(Schema.String) });

const PopupMessage = UiSchema.TaggedEnum({
  LoadedTab: { tabId: Schema.NullOr(Schema.Number), host: Schema.NullOr(Schema.String), settings: SettingsSchema },
  CountedSwaps: { count: Schema.Number },
  OptedOut: {},
  ChangedSettings: { settings: SettingsSchema },
  ToggledSite: { checked: Schema.Boolean },
  ClickedSettings: {},
  FailedSaveSettings: { reason: Schema.String },
  TypedQuery: { text: Schema.String },
  Converted: { text: Schema.String, found: Schema.Array(Found) },
  FailedConvert: { text: Schema.String, reason: Schema.String },
});

/** The host of the active tab, or null when it isn't a web page. */
const hostOf = (url: string | undefined): string | null => {
  try {
    const parsed = new URL(url ?? "");
    return /^https?:$/.test(parsed.protocol) ? normalizeHost(parsed.hostname) : null;
  } catch {
    return null;
  }
};

class LoadTab extends Command.Service<LoadTab>()("swapsies/LoadTab", { success: PopupMessage }) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const browser = yield* Browser;
      const store = yield* SettingsStore;
      return () =>
        Effect.all([browser.activeTab, store.load]).pipe(
          Effect.map(([tab, settings]) => {
            const host = hostOf(tab.url);
            return PopupMessage.LoadedTab({ tabId: host ? (tab.id ?? null) : null, host, settings });
          }),
        );
    }),
  );
}

// Only the skip list is saved, merged into what is stored, so the menu can't undo a settings-page change.
class SaveSkipSites extends Command.Service<SaveSkipSites>()("swapsies/SaveSkipSites", {
  args: { skipSites: Schema.Array(Schema.String) },
  success: PopupMessage,
  mode: "queue",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* SettingsStore;
      return ({ skipSites }) =>
        store.save({ skipSites }).pipe(
          Effect.match({
            onSuccess: (settings) => PopupMessage.ChangedSettings({ settings }),
            onFailure: (error) => PopupMessage.FailedSaveSettings({ reason: error.message }),
          }),
        );
    }),
  );
}

// The engine runs in the background worker, as for pages, so the menu converts with the same code and stored settings.
// "switch" drops the request for an earlier keystroke when a newer one starts.
class Convert extends Command.Service<Convert>()("swapsies/Convert", {
  args: { text: Schema.String },
  success: PopupMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const browser = yield* Browser;
      return ({ text }) =>
        browser.convert(text).pipe(
          Effect.match({
            onSuccess: (found) => PopupMessage.Converted({ text, found: found.map((c) => ({ original: c.original, targets: [c.converted, ...c.alternates] })) }),
            onFailure: (error) => PopupMessage.FailedConvert({ text, reason: error.message }),
          }),
        );
    }),
  );
}

class OpenSettings extends Command.Service<OpenSettings>()("swapsies/OpenSettings") {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const browser = yield* Browser;
      return () => browser.openSettings;
    }),
  );
}

const settingsChanges = Stream.unwrap(
  Effect.gen(function* () {
    const store = yield* SettingsStore;
    return store.changes.pipe(Stream.map((settings) => PopupMessage.ChangedSettings({ settings })));
  }),
);

const swapCounts = (tabId: number) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const browser = yield* Browser;
      return browser.swapCounts(tabId).pipe(Stream.map((count) => (count === OPTED_OUT ? PopupMessage.OptedOut() : PopupMessage.CountedSwaps({ count }))));
    }),
  );

const Popup = Html.component({
  name: "Popup",
  model: Schema.Struct({
    loaded: Schema.Boolean,
    tabId: Schema.NullOr(Schema.Number),
    host: Schema.NullOr(Schema.String),
    /** Values converted on the tab's page now. */
    count: Schema.Number,
    /** The page turns Swapsies off itself, so the site switch has no effect there. */
    optedOut: Schema.Boolean,
    skipSites: Schema.Array(Schema.String),
    error: Schema.String,
    /** The quick-convert box. */
    query: Schema.String,
    /** What the engine found in `query`, or null until it answers. */
    found: Schema.NullOr(Schema.Array(Found)),
    convertError: Schema.String,
  }),
  message: PopupMessage,
}).make({
  init: ($) => $.set({ loaded: false, tabId: null, host: null, count: 0, optedOut: false, skipSites: [], error: "", query: "", found: null, convertError: "" }).run(LoadTab.make()),
  update: {
    LoadedTab: ($, { tabId, host, settings }) => $.evolve({ loaded: true, tabId, host, skipSites: settings.skipSites }),
    CountedSwaps: ($, { count }) => $.evolve({ count }),
    OptedOut: ($) => $.evolve({ optedOut: true }),
    ChangedSettings: ($, { settings }) => $.evolve({ skipSites: settings.skipSites }),
    ToggledSite: ($, { checked }) => {
      const host = $.model.host;
      if (!host) return $.model;
      const skipSites = setSiteEnabled($.model.skipSites, host, checked);
      return $.evolve({ skipSites, error: "" }).run(SaveSkipSites.make({ skipSites }));
    },
    ClickedSettings: ($) => $.set($.model).run(OpenSettings.make()),
    FailedSaveSettings: ($, { reason }) => $.evolve({ error: `Couldn't save: ${reason}` }),
    // The last answer stays up while the next one is on its way, so the result doesn't blink on every key.
    TypedQuery: ($, { text }) =>
      text.trim() ? $.evolve({ query: text }).run(Convert.make({ text })) : $.evolve({ query: text, found: null, convertError: "" }),
    Converted: ($, { text, found }) => (text === $.model.query ? $.evolve({ found, convertError: "" }) : $.model),
    FailedConvert: ($, { text, reason }) => (text === $.model.query ? $.evolve({ found: null, convertError: `Couldn't convert: ${reason}` }) : $.model),
  },
  subscriptions: ({ model }) => [
    Subscription.make("settings", settingsChanges),
    model.tabId !== null && Subscription.make("swaps", model.tabId, swapCounts),
  ],
  view: (h, model) => {
    const appName = chrome.i18n.getMessage("appName");
    const by = model.host ? skippedBy(model.host, model.skipSites) : undefined;
    const note = !by
      ? model.count > 0
        ? `Swapped ${model.count} ${model.count === 1 ? "value" : "values"} on this page.`
        : "Swapping times and units on this site."
      : normalizeHost(by) === model.host
        ? "Off on this site."
        : `Off because ${normalizeHost(by)} is skipped. Turning it on removes that.`;
    const noteClass = "m-0 text-xs text-muted-foreground";
    return h.main.class("grid w-[260px] gap-2 px-3 pt-2.5 pb-2 text-[13px]").children(
      h.header.class("flex items-center gap-1.5 font-semibold").children(h.img.attrs({ src: "../icons/32.png", alt: "", width: "16", height: "16" }), h.span(appName)),
      h.div.class("grid gap-1.5").children(
        // A bare input with fff's look: its Input component imports the icon set, which would bloat the menu.
        // Autofocus puts the cursor here as the menu opens, so you can type right away.
        h.input
          .id("convert")
          .class(inputField({ size: "compact" }))
          .attrs({ type: "text", placeholder: "30 miles, 72°F, 3pm EST", "aria-label": "Convert a value", autocomplete: "off", spellcheck: "false", autofocus: "" })
          .on("input", ({ value }) => PopupMessage.TypedQuery({ text: value })),
        model.query.trim() &&
          h.div.attr("aria-live", "polite").children(
            model.convertError
              ? h.p.class(`${noteClass} text-destructive`).children(model.convertError)
              : model.found === null
                ? null
                : model.found.length === 0
                  ? h.p.class(noteClass).children("Nothing to convert. Times need a zone, like 3pm EST, and values already in your units stay as they are.")
                  : h.ul.class("m-0 grid list-none gap-1.5 p-0").children(
                      model.found.map((f, i) =>
                        h.li.key(`${i}:${f.original}`).class("grid").children(
                          h.span.class("text-xs text-muted-foreground").children(f.original),
                          f.targets.map((t, j) => h.span.key(String(j)).class("font-medium tabular-nums").children(t)),
                        ),
                      ),
                    ),
          ),
      ),
      h.div.class("grid gap-1 border-y border-border py-2").children(
        !model.loaded
          ? h.p.class(noteClass).children("\u00a0")
          : model.host && model.optedOut
            ? [
                h.p.class("m-0 font-mono").children(model.host),
                h.p.class(noteClass).children(`This page turns ${appName} off.`),
              ]
            : model.host
            ? [
                Switch(h, {
                  id: "site",
                  label: model.host,
                  checked: !by,
                  onToggle: (checked) => PopupMessage.ToggledSite({ checked }),
                  className: "-mx-3 font-mono",
                }),
                h.p.class(noteClass).attr("aria-live", "polite").children(note),
                model.error && h.p.class(`${noteClass} text-destructive`).attr("role", "alert").children(model.error),
              ]
            : h.p.class(noteClass).children(`${appName} only works on web pages.`),
      ),
      h.div.class("-mx-2").children(
        Button(h, { variant: "ghost", size: "compact", onPress: PopupMessage.ClickedSettings(), children: "Settings" }),
      ),
    );
  },
}).pipe(
  Component.provide(
    Layer.mergeAll(LoadTab.layer, SaveSkipSites.layer, Convert.layer, OpenSettings.layer).pipe(Layer.provideMerge(Layer.mergeAll(SettingsStore.layer, Browser.layer))),
  ),
);

document.title = chrome.i18n.getMessage("appName");
Effect.runFork(Layer.launch(BrowserHost.mount(Popup, {}, document.getElementById("app")!)));

import { Effect, Layer, Schema, Stream } from "effect";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import { Switch } from "effect/ui/kit/Switch";
import * as Pleat from "@pleat/ui";
import { css } from "@pleat/ui";
import { SettingsSchema } from "../shared/schema";
import { normalizeHost } from "../shared/settings";
import { Browser, SettingsStore } from "../options/store";
import { setSiteEnabled, skippedBy } from "./site-toggle";
import * as S from "./styles";

const PopupMessage = UiSchema.TaggedEnum({
  LoadedTab: { tabId: Schema.NullOr(Schema.Number), host: Schema.NullOr(Schema.String), settings: SettingsSchema },
  CountedSwaps: { count: Schema.Number },
  ChangedSettings: { settings: SettingsSchema },
  ToggledSite: { checked: Schema.Boolean },
  ClickedSettings: {},
  FailedSaveSettings: { reason: Schema.String },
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
      return browser.swapCounts(tabId).pipe(Stream.map((count) => PopupMessage.CountedSwaps({ count })));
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
    skipSites: Schema.Array(Schema.String),
    error: Schema.String,
  }),
  message: PopupMessage,
}).make({
  init: ($) => $.set({ loaded: false, tabId: null, host: null, count: 0, skipSites: [], error: "" }).run(LoadTab.make()),
  update: {
    LoadedTab: ($, { tabId, host, settings }) => $.evolve({ loaded: true, tabId, host, skipSites: settings.skipSites }),
    CountedSwaps: ($, { count }) => $.evolve({ count }),
    ChangedSettings: ($, { settings }) => $.evolve({ skipSites: settings.skipSites }),
    ToggledSite: ($, { checked }) => {
      const host = $.model.host;
      if (!host) return $.model;
      const skipSites = setSiteEnabled($.model.skipSites, host, checked);
      return $.evolve({ skipSites, error: "" }).run(SaveSkipSites.make({ skipSites }));
    },
    ClickedSettings: ($) => $.set($.model).run(OpenSettings.make()),
    FailedSaveSettings: ($, { reason }) => $.evolve({ error: `Couldn't save: ${reason}` }),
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
    return h.main.pipe(css(S.main)).children(
      h.header.pipe(css(S.top)).children(h.img.attrs({ src: "../icons/32.png", alt: "", width: "16", height: "16" }), h.span(appName)),
      !model.loaded
        ? h.div.pipe(css(S.site)).children(h.p.pipe(css(S.note)).children(" "))
        : model.host
          ? h.div.pipe(css(S.site)).children(
              Switch(h, {
                props: { checked: !by },
                onToggle: ({ checked }) => PopupMessage.ToggledSite({ checked }),
                view: (parts) =>
                  h.label.pipe(css(S.row)).children(
                    h.span.pipe(css(S.host)).children(model.host ?? ""),
                    parts.root(h.button.pipe(css(S.switchTrack)).attr("aria-label", `${appName} on ${model.host}`)).children(parts.thumb(h.span.pipe(css(S.thumb)))),
                  ),
              }),
              h.p.pipe(css(S.note)).attr("aria-live", "polite").children(note),
              model.error && h.p.pipe(css(S.note, S.error)).attr("role", "alert").children(model.error),
            )
          : h.p.pipe(css(S.note)).children(`${appName} only works on web pages.`),
      h.button.pipe(css(S.link)).attr("type", "button").on("click", PopupMessage.ClickedSettings()).children("Settings"),
    );
  },
}).pipe(
  Component.provide(
    Layer.mergeAll(LoadTab.layer, SaveSkipSites.layer, OpenSettings.layer).pipe(Layer.provideMerge(Layer.mergeAll(SettingsStore.layer, Browser.layer))),
  ),
);

document.title = chrome.i18n.getMessage("appName");
Effect.runFork(Layer.launch(BrowserHost.mount(Popup, {}, document.getElementById("app")!).pipe(Layer.provide(Pleat.layer))));

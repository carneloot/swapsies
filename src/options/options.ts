import { Clock, Effect, Layer, Schema, Stream } from "effect";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Mount from "effect/ui/Mount";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import { ToggleGroup } from "effect/ui/kit/ToggleGroup";
import { SettingsSchema } from "../shared/schema";
import { DEFAULT_SETTINGS, MAX_TIME_ZONES, normalizeHost } from "../shared/settings";
import type { Settings, UnitKind } from "../shared/types";
import { SUGGESTED_ZONES, parseSite, zoneName } from "./model";
import { UNIT_SAMPLES, formatZoneTime, renderPreview, sampleOriginal, stepFlip } from "./preview";
import { SettingsStore } from "./store";
import { Button } from "../fluid/components/button";
import { Checkbox } from "../fluid/components/checkbox";
import { Input } from "../fluid/components/input";
import { Select } from "../fluid/components/select";

const STYLES = [
  ["brackets", "Brackets"],
  ["sticker", "Sticker"],
  ["flip", "Flip"],
] as const;

const ANIMATIONS = [
  ["none", "None"],
  ["fade", "Fade"],
  ["roll", "Roll"],
  ["scramble", "Scramble"],
  ["squish", "Squish"],
  ["board", "Board flip"],
] as const;

const STYLE_HINTS: Record<Settings["style"], string> = {
  flip: "Default. Replaces the value in place, marked with a dotted underline. Tap it to see the original. Tables keep their layout.",
  brackets: "Adds the conversion after the original in brackets. Calm to read, but long rows may wrap.",
  sticker: "Adds a small chip after the original. Times show the first zone and a count; tap for the rest.",
};

const MOTION_HINTS: Record<Settings["animation"], string> = {
  none: "Converted values are simply there when the page appears. Everyone gets this when their system asks for reduced motion.",
  fade: "A quick fade, about a quarter of a second. Calm.",
  roll: "The new value rolls in like an odometer, with a tiny overshoot. Friendly.",
  scramble: "Default. The digits shuffle for a moment and settle left to right. The unit and layout stay still, so tables stay steady.",
  squish: "The value squashes flat and springs back with a bounce. Goofy, and loud on long tables.",
  board: "Flips like a departure board. The goofiest option.",
};

const UNIT_KINDS = Object.keys(UNIT_SAMPLES) as UnitKind[];

const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const allZones: readonly string[] = (() => {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return SUGGESTED_ZONES;
  }
})();

/** The zones the picker offers: the browser's zone and the suggestions first, then every other zone. */
const pickerZones = (chosen: readonly string[]) => {
  const left = (zones: readonly string[]) => zones.filter((z) => !chosen.includes(z));
  const top = left([...new Set([browserZone, ...SUGGESTED_ZONES])]);
  const rest = left(allZones.filter((z) => !top.includes(z)));
  return { top, rest };
};

const Replay = Schema.Literals(["none", "all", "time", "distance", "speed", "temperature", "weight", "volume"]);
type Replay = typeof Replay.Type;

const OptionsMessage = UiSchema.TaggedEnum({
  LoadedSettings: { settings: SettingsSchema },
  ChangedSettingsElsewhere: { settings: SettingsSchema },
  SucceededSaveSettings: {},
  FailedSaveSettings: { reason: Schema.String },
  Ticked: { now: Schema.Number },
  ClickedReplay: {},
  ClickedMoveZoneUp: { index: Schema.Number },
  ClickedRemoveZone: { index: Schema.Number },
  SelectedZone: { zone: Schema.String },
  ClickedAddZone: {},
  ToggledTwelveHour: { checked: Schema.Boolean },
  ToggledVideoText: { checked: Schema.Boolean },
  PickedUnit: { kind: Schema.Literals(["distance", "speed", "temperature", "weight", "volume"]), value: Schema.String },
  PickedStyle: { value: Schema.String },
  PickedAnimation: { value: Schema.String },
  UpdatedSiteDraft: { value: Schema.String },
  SubmittedSiteForm: {},
  ClickedRemoveSite: { index: Schema.Number },
});

class LoadSettings extends Command.Service<LoadSettings>()("swapsies/LoadSettings", { success: OptionsMessage }) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* SettingsStore;
      return () => store.load.pipe(Effect.map((settings) => OptionsMessage.LoadedSettings({ settings })));
    }),
  );
}

// Queued, so saves land in the order the user made them.
class SaveSettings extends Command.Service<SaveSettings>()("swapsies/SaveSettings", {
  args: { settings: SettingsSchema },
  success: OptionsMessage,
  mode: "queue",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* SettingsStore;
      return ({ settings }) =>
        store.save(settings).pipe(
          Effect.match({
            onSuccess: () => OptionsMessage.SucceededSaveSettings(),
            onFailure: (error) => OptionsMessage.FailedSaveSettings({ reason: error.message }),
          }),
        );
    }),
  );
}

const settingsChanges = Stream.unwrap(
  Effect.gen(function* () {
    const store = yield* SettingsStore;
    return store.changes.pipe(Stream.map((settings) => OptionsMessage.ChangedSettingsElsewhere({ settings })));
  }),
);

const clock = Stream.tick("30 seconds").pipe(Stream.mapEffect(() => Clock.currentTimeMillis.pipe(Effect.map((now) => OptionsMessage.Ticked({ now })))));

/**
 * Draws the preview sentence and replays the animation when `nonce` changes.
 * The sentence's animations are imperative DOM work, so they live behind a mount.
 */
const DrawPreview = Mount.make(
  "DrawPreview",
  { args: { settings: SettingsSchema, replay: Replay, nonce: Schema.Number } },
  (node: HTMLElement, first, changes) =>
    Effect.gen(function* () {
      let animation = first.settings.animation;
      const onClick = (e: Event) => {
        const flip = (e.target as HTMLElement).closest<HTMLElement>(".a-fl");
        if (flip) stepFlip(flip, animation);
      };
      const onKey = (e: KeyboardEvent) => {
        const flip = (e.target as HTMLElement).closest<HTMLElement>(".a-fl");
        if (flip && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          stepFlip(flip, animation);
        }
      };
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          node.addEventListener("click", onClick);
          node.addEventListener("keydown", onKey);
        }),
        () =>
          Effect.sync(() => {
            node.removeEventListener("click", onClick);
            node.removeEventListener("keydown", onKey);
          }),
      );
      yield* Stream.runForEach(changes, ({ settings, replay }) =>
        Effect.sync(() => {
          animation = settings.animation;
          renderPreview(node, settings, replay === "none" ? null : replay);
        }),
      );
      return Component.noop;
    }),
);

const Model = Schema.Struct({
  loaded: Schema.Boolean,
  settings: SettingsSchema,
  replay: Replay,
  nonce: Schema.Number,
  /** Saves still in flight. Storage echoes are ignored meanwhile, so a fast second click doesn't flicker back. */
  saving: Schema.Number,
  saveError: Schema.String,
  now: Schema.Number,
  pickedZone: Schema.String,
  newZone: Schema.String,
  siteDraft: Schema.String,
  siteError: Schema.String,
});
type Model = typeof Model.Type;

const isStyle = Schema.is(SettingsSchema.fields.style);
const isAnimation = Schema.is(SettingsSchema.fields.animation);
const isUnits = Schema.is(SettingsSchema.fields.units);

const Options = Html.component({
  name: "Options",
  model: Model,
  message: OptionsMessage,
}).make({
  init: ($) =>
    $.set({
      loaded: false,
      settings: DEFAULT_SETTINGS,
      replay: "none",
      nonce: 0,
      saving: 0,
      saveError: "",
      now: 0,
      pickedZone: "",
      newZone: "",
      siteDraft: "",
      siteError: "",
    }).run(LoadSettings.make()),
  update: ($, message) => {
    const m = $.model;
    /** Applies a change, replays the preview, and saves. */
    const change = (partial: Partial<Settings>, replay: Replay, extra: Partial<Model> = {}) => {
      const settings = { ...m.settings, ...partial };
      return $.set({ ...m, ...extra, settings, replay, nonce: m.nonce + 1, saving: m.saving + 1, saveError: "" }).run(
        SaveSettings.make({ settings }),
      );
    };
    switch (message._tag) {
      case "LoadedSettings":
        return $.set({ ...m, loaded: true, settings: message.settings, replay: "all", nonce: m.nonce + 1 });
      case "ChangedSettingsElsewhere":
        if (m.saving > 0 || JSON.stringify(message.settings) === JSON.stringify(m.settings)) return m;
        return { ...m, loaded: true, settings: message.settings, replay: "none" as const };
      case "SucceededSaveSettings":
        return { ...m, saving: m.saving - 1 };
      case "FailedSaveSettings":
        return { ...m, saving: m.saving - 1, saveError: `Couldn't save: ${message.reason}` };
      case "Ticked":
        return { ...m, now: message.now };
      case "ClickedReplay":
        return { ...m, replay: "all" as const, nonce: m.nonce + 1 };
      case "ClickedMoveZoneUp": {
        const zones = [...m.settings.timeZones];
        const i = message.index;
        if (i < 1 || i >= zones.length) return m;
        [zones[i - 1], zones[i]] = [zones[i]!, zones[i - 1]!];
        return change({ timeZones: zones }, "time");
      }
      case "ClickedRemoveZone":
        return change({ timeZones: m.settings.timeZones.filter((_, j) => j !== message.index) }, "time");
      case "SelectedZone":
        return { ...m, pickedZone: message.zone };
      case "ClickedAddZone": {
        const { top, rest } = pickerZones(m.settings.timeZones);
        const zone = [...top, ...rest].includes(m.pickedZone) ? m.pickedZone : top[0] ?? rest[0];
        if (!zone || m.settings.timeZones.length >= MAX_TIME_ZONES) return m;
        return change({ timeZones: [...m.settings.timeZones, zone] }, "time", { pickedZone: "", newZone: zone });
      }
      case "ToggledTwelveHour":
        return change({ use12Hour: message.checked }, "time");
      case "ToggledVideoText":
        return change({ videoText: message.checked }, "none");
      case "PickedUnit": {
        const units = { ...m.settings.units, [message.kind]: message.value };
        return isUnits(units) ? change({ units }, message.kind) : m;
      }
      case "PickedStyle":
        return isStyle(message.value) ? change({ style: message.value }, "all") : m;
      case "PickedAnimation":
        return isAnimation(message.value) ? change({ animation: message.value }, "all") : m;
      case "UpdatedSiteDraft":
        return { ...m, siteDraft: message.value, siteError: "" };
      case "SubmittedSiteForm": {
        if (!m.siteDraft.trim()) return m;
        const result = parseSite(m.siteDraft, m.settings.skipSites);
        if (!result.ok) {
          const siteError =
            result.reason === "covered"
              ? `${normalizeHost(m.siteDraft)} is already skipped by ${result.by}.`
              : "That doesn't look like a site. Try something like example.com.";
          return { ...m, siteError };
        }
        return change({ skipSites: [...m.settings.skipSites, result.host] }, "none", { siteDraft: "", siteError: "" });
      }
      case "ClickedRemoveSite":
        return change({ skipSites: m.settings.skipSites.filter((_, j) => j !== message.index) }, "none");
    }
  },
  subscriptions: () => [Subscription.make("settings", settingsChanges), Subscription.make("clock", clock)],
  view: (h, model) => {
    const s = model.settings;
    const full = s.timeZones.length >= MAX_TIME_ZONES;
    const { top, rest } = pickerZones(s.timeZones);
    const picked = [...top, ...rest].includes(model.pickedZone) ? model.pickedZone : (top[0] ?? rest[0] ?? "");

    const hint = "m-0 text-xs text-muted-foreground";
    const heading = "m-0 text-sm font-medium";
    const section = "grid gap-2 border-t border-border pt-4 pb-1 first-of-type:border-t-0";
    const row = "flex min-h-[34px] items-center gap-2 rounded-md bg-card px-2 py-1 shadow-[0_0_0_1px_var(--border)]";
    const choice = "flex flex-wrap items-center justify-between gap-3";
    const iconButton = (label: string, onPress: typeof OptionsMessage.Type, glyph: string, disabled = false) =>
      Button(h, { variant: "ghost", size: "icon-compact", label, onPress, disabled, children: glyph });

    /** A segmented control: one pressed button, arrow keys move between them. */
    const segmented = (labelId: string, value: string, options: ReadonlyArray<readonly [string, string]>, onPick: (value: string) => typeof OptionsMessage.Type) =>
      ToggleGroup(h, {
        props: { value: [value], items: options.map(([value]) => ({ value })) },
        onEmit: ({ value }) => (value[0] ? onPick(value[0]) : undefined),
        view: (group) =>
          group
            .root(h.div.class("inline-flex flex-wrap rounded-lg bg-muted p-0.5").attr("aria-labelledby", labelId))
            .children(
              options.map(([value, label]) =>
                group
                  .item({
                    element: h.button.class(
                      "min-h-[26px] cursor-pointer rounded-md border-0 bg-transparent px-2.5 py-0.5 text-xs text-muted-foreground outline-none transition-colors duration-80 hover:text-foreground focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring,#6B97FF)] aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-[0_0_0_1px_var(--border)]",
                    ),
                    value,
                  })
                  .children(label),
              ),
            ),
      });

    return h.main.class("mx-auto max-w-[640px] px-5 pt-6 pb-12 text-sm").children(
      h.header.class("flex items-center gap-2.5 pb-1").children(
        h.img.attrs({ src: "../icons/48.png", alt: "", width: "24", height: "24" }),
        h.h1.class("m-0 text-lg font-semibold").children(h.span(chrome.i18n.getMessage("appName")), " ", h.span.class("font-normal text-muted-foreground").children("Settings")),
      ),

      h.div.class("sticky top-0 z-10 grid gap-1 border-b border-border bg-background py-3").children(
        h.div.class("flex items-center justify-between").children(
          h.span.class(hint).children("Preview"),
          Button(h, { variant: "secondary", size: "compact", onPress: OptionsMessage.ClickedReplay(), children: "Replay" }),
        ),
        model.loaded
          ? h.p.class("preview-text").attr("aria-live", "polite").onMount(DrawPreview({ settings: s, replay: model.replay, nonce: model.nonce }))
          : h.p.class("preview-text").children("\u00a0"),
      ),
      model.saveError && h.p.class(`${hint} text-destructive`).attr("role", "alert").children(model.saveError),

      h.section.class(section).attr("aria-labelledby", "h-zones").children(
        h.h2.class(heading).attr("id", "h-zones").children("Time zones ", h.span.class("ml-1 text-xs font-normal text-muted-foreground tabular-nums").children(`${s.timeZones.length} of ${MAX_TIME_ZONES}`)),
        h.p.class(hint).children("Times on a page get your zones next to them, in this order. Up to 5. The first one shows on the page; tap a time to see the rest."),
        s.timeZones.length
          ? h.ol.class("m-0 grid list-none gap-1 p-0").children(
              s.timeZones.map((z, i) =>
                h.li.key(z).class(row, z === model.newZone && "row-added").children(
                  h.span.class("w-4 text-xs text-muted-foreground tabular-nums").children(String(i + 1)),
                  h.span.class("min-w-0 flex-1 truncate").attr("title", z).children(zoneName(z)),
                  h.span.class("text-xs text-muted-foreground tabular-nums").children(model.now ? formatZoneTime(z, s.use12Hour, model.now) : ""),
                  iconButton(`Move ${zoneName(z)} up`, OptionsMessage.ClickedMoveZoneUp({ index: i }), "↑", i === 0),
                  iconButton(`Remove ${zoneName(z)}`, OptionsMessage.ClickedRemoveZone({ index: i }), "✕"),
                ),
              ),
            )
          : h.p.class(hint).children("No zones. Times on pages are left alone."),
        h.div.class("flex flex-wrap items-start gap-2").children(
          h.div.class("min-w-0 flex-1 max-w-[260px]").children(
            Select(h, {
              key: "zone-picker",
              props: {
                label: "Add a time zone",
                value: picked,
                disabled: full,
                size: "compact",
                items: [
                  ...top.map((z) => ({ value: z, label: z === browserZone ? `${zoneName(z)} (this computer)` : zoneName(z) })),
                  ...rest.map((z) => ({ value: z, label: z.replace(/_/g, " "), group: "All zones" })),
                ],
              },
              onPick: (zone) => OptionsMessage.SelectedZone({ zone }),
            }),
          ),
          Button(h, { variant: "secondary", size: "compact", disabled: full, onPress: OptionsMessage.ClickedAddZone(), children: full ? `${MAX_TIME_ZONES} zones max` : "Add zone" }),
        ),
        h.div.class("-mx-3 w-fit").children(
          Checkbox(h, { id: "twelve-hour", label: "Use 12-hour clock", size: "compact", checked: s.use12Hour, onToggle: (checked) => OptionsMessage.ToggledTwelveHour({ checked }) }),
        ),
      ),

      h.section.class(section).attr("aria-labelledby", "h-units").children(
        h.h2.class(heading).attr("id", "h-units").children("Units"),
        h.p.class(hint).children("Pick what each kind of number turns into. Off leaves that kind alone."),
        h.div.class("grid gap-2").children(
          UNIT_KINDS.map((k) => {
            const sample = UNIT_SAMPLES[k];
            const options = ["off", ...Object.keys(sample.to)].map((o) => [o, o === "off" ? "Off" : o] as const);
            return h.div.key(k).class(choice).children(
              h.span.class("min-w-[90px]").attr("id", `l-${k}`).children(sample.label, " ", h.span.class("text-xs text-muted-foreground").children(sampleOriginal(k, s.units[k]))),
              segmented(`l-${k}`, s.units[k], options, (value) => OptionsMessage.PickedUnit({ kind: k, value })),
            );
          }),
        ),
      ),

      h.section.class(section).attr("aria-labelledby", "h-look").children(
        h.h2.class(heading).attr("id", "h-look").children("Look and motion"),
        h.div.class("grid gap-2").children(
          h.div.class(choice).children(
            h.span.class("min-w-[90px]").attr("id", "l-style").children("Style"),
            segmented("l-style", s.style, STYLES, (value) => OptionsMessage.PickedStyle({ value })),
          ),
          h.p.class(hint).children(STYLE_HINTS[s.style]),
          h.div.class(choice).children(
            h.span.class("min-w-[90px]").attr("id", "l-anim").children("Animation"),
            segmented("l-anim", s.animation, ANIMATIONS, (value) => OptionsMessage.PickedAnimation({ value })),
          ),
          h.p.class(hint).children(MOTION_HINTS[s.animation]),
        ),
      ),

      h.section.class(section).attr("aria-labelledby", "h-video").children(
        h.h2.class(heading).attr("id", "h-video").children("Videos"),
        h.div.class("-mx-3 w-fit").children(
          Checkbox(h, { id: "video-text", label: "Read numbers in paused YouTube videos", size: "compact", checked: s.videoText, onToggle: (checked) => OptionsMessage.ToggledVideoText({ checked }) }),
        ),
        h.p.class(hint).children(
          "Pause a video and Swapsies reads the numbers in the picture, like a speedometer or a recipe overlay, and shows each one converted. The text recognition runs on your computer and takes about a second per pause. Nothing runs while the video plays.",
        ),
      ),

      h.section.class(section).attr("aria-labelledby", "h-sites").children(
        h.h2.class(heading).attr("id", "h-sites").children("Sites"),
        h.p.class(hint).children("Runs everywhere except these, including their subdomains. You can also turn a site off from the toolbar icon."),
        h.ul.class("m-0 grid list-none gap-1 p-0").children(
          s.skipSites.length
            ? s.skipSites.map((site, i) =>
                h.li.key(site).class(row).children(
                  h.span.class("flex-1 font-mono text-xs [overflow-wrap:anywhere]").children(site),
                  iconButton(`Stop skipping ${site}`, OptionsMessage.ClickedRemoveSite({ index: i }), "✕"),
                ),
              )
            : h.li.class(hint).children("No skipped sites. Swapping everywhere."),
        ),
        h.form.class("flex flex-wrap items-start gap-2").on("submit", OptionsMessage.SubmittedSiteForm()).children(
          h.div.class("min-w-0 flex-1 max-w-[260px]").children(
            Input(h, {
              id: "skip-site",
              value: model.siteDraft,
              placeholder: "example.com",
              ariaLabel: "Site to skip",
              autoComplete: "off",
              size: "compact",
              invalid: !!model.siteError,
              onInput: (value) => OptionsMessage.UpdatedSiteDraft({ value }),
            }),
          ),
          Button(h, { variant: "secondary", size: "compact", type: "submit", children: "Skip site" }),
        ),
        model.siteError && h.p.class(`${hint} text-destructive`).attr("role", "alert").children(model.siteError),
      ),
    );
  },
}).pipe(Component.provide(Layer.mergeAll(LoadSettings.layer, SaveSettings.layer).pipe(Layer.provideMerge(SettingsStore.layer))));

document.title = `${chrome.i18n.getMessage("appName")} · Settings`;
Effect.runFork(Layer.launch(BrowserHost.mount(Options, {}, document.getElementById("app")!)));

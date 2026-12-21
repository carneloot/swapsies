// The landing page, one Effect UI component. The build prerenders it to static HTML
// (entry.server.ts), and the browser hydrates it (main.ts) so the live demo runs.
import { Effect, Schema } from "effect";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Route from "effect/ui/Route";
import * as UiSchema from "effect/ui/UiSchema";
import type * as View from "effect/ui/View";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import { ToggleGroup } from "effect/ui/kit/ToggleGroup";
import { zoneName } from "../../src/options/model";
import { SettingsSchema } from "../../src/shared/schema";
import { Button, buttonAttributes, buttonClass, ButtonContent } from "../../src/fluid/components/button";
import { Select } from "../../src/fluid/components/select";
import { ARTICLE, demoSettings, RunSwapsies, UnitSystem } from "./demo";

export const SiteRoute = Route.union({
  Home: Route.make("/"),
  NotFound: Route.make("/*"),
});

const REPO = "https://github.com/carneloot/swapsies";
const RELEASE = `${REPO}/releases/latest`;
const STORE = "https://chromewebstore.google.com/detail/swapsies/dbgongeddfegljbibacipghjfpegmbgd";
const PRIVACY = `${REPO}/blob/main/PRIVACY.md`;

/** Zones the demo offers. The visitor's own zone joins the list once the page runs in their browser. */
const ZONES = [
  "America/Los_Angeles",
  "America/New_York",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Amsterdam",
  "Africa/Lagos",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
];

const STYLES = [
  ["flip", "Flip"],
  ["brackets", "Brackets"],
  ["sticker", "Sticker"],
] as const;

const ANIMATIONS = [
  ["scramble", "Scramble"],
  ["fade", "Fade"],
  ["roll", "Roll"],
  ["squish", "Squish"],
  ["board", "Board flip"],
  ["none", "None"],
] as const;

const SYSTEMS = [
  ["metric", "Metric"],
  ["us", "US"],
] as const;

const FEATURES = [
  ["Swaps in place", "Times with a time zone, distances, speeds, temperatures, weights and volumes change where they stand. A dotted underline marks each one."],
  ["Tap to see the original", "Tap a swapped time to step through up to five of your zones, then the page's own text."],
  ["Leaves your typing alone", "It skips text fields, editors and code blocks. Copy and find-in-page still see the original text."],
  ["Three styles, six animations", "Swap the value, add the conversion in brackets, or add a small sticker. Board flip is the goofy one."],
  ["Off for a site in one tap", "The toolbar menu switches a site off and counts the swaps on the page."],
  ["Nothing leaves your browser", "Swapsies makes no network requests and has no accounts or analytics. Your settings sync through your own Chrome profile."],
] as const;

const SHOTS = [
  ["units", "A travel article with km, km/h, °C and m swapped in and underlined"],
  ["time-zones", "A launch week schedule with every session time shown in JST and CET"],
  ["settings", "The settings page with a live preview, the time zone list and the units section"],
  ["toolbar-menu", "The toolbar menu with the site's on/off switch and the count of swapped values"],
] as const;

const LandingMessage = UiSchema.TaggedEnum({
  DetectedZone: { zone: Schema.String, use12Hour: Schema.Boolean },
  PickedZone: { zone: Schema.String },
  PickedSystem: { value: Schema.String },
  PickedStyle: { value: Schema.String },
  PickedAnimation: { value: Schema.String },
  ClickedReplay: {},
});

/** Reads the visitor's zone and clock. The prerendered page has the build machine's, so the browser asks again. */
class DetectZone extends Command.Service<DetectZone>()("swapsies-site/DetectZone", { success: LandingMessage }) {
  static readonly layer = this.toLayer(
    Effect.succeed(() =>
      Effect.sync(() => {
        const options = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions();
        return LandingMessage.DetectedZone({ zone: options.timeZone, use12Hour: options.hourCycle === "h12" || options.hourCycle === "h11" });
      }),
    ),
  );
}

const isSystem = Schema.is(UnitSystem);
const isStyle = Schema.is(SettingsSchema.fields.style);
const isAnimation = Schema.is(SettingsSchema.fields.animation);

const Model = Schema.Struct({
  route: SiteRoute,
  zones: Schema.Array(Schema.String),
  zone: Schema.String,
  use12Hour: Schema.Boolean,
  system: UnitSystem,
  style: SettingsSchema.fields.style,
  animation: SettingsSchema.fields.animation,
  /** Bumped by Replay, so the article mounts again and replays its animation. */
  run: Schema.Number,
});

/** An `<a>` with the fff button's look. */
function LinkButton<Msg>(h: Html.H<Msg>, href: string, label: string, variant: "primary" | "secondary" | "ghost", className = "") {
  const look = { variant, children: label, className } as const;
  return h.a
    .class(buttonClass(look))
    .attrs({ ...buttonAttributes(look), href })
    .children(...ButtonContent(h, look));
}

export const Landing = Html.component({
  name: "Landing",
  props: Schema.Struct({ route: SiteRoute }),
  model: Model,
  message: LandingMessage,
}).make({
  init: ($) =>
    $.set({
      route: $.props.route,
      zones: ZONES,
      zone: "Europe/Amsterdam",
      use12Hour: false,
      system: "metric",
      style: "flip",
      animation: "scramble",
      run: 0,
    }).run(DetectZone.make()),
  update: {
    DetectedZone: ($, { zone, use12Hour }) => {
      const zones = $.model.zones.includes(zone) ? $.model.zones : [zone, ...$.model.zones];
      // Someone in Pacific time would see the same time come back, so they get Amsterdam instead.
      return $.evolve({ zones, zone: zone === "America/Los_Angeles" ? "Europe/Amsterdam" : zone, use12Hour });
    },
    PickedZone: ($, { zone }) => $.evolve({ zone }),
    PickedSystem: ($, { value }) => (isSystem(value) ? $.evolve({ system: value }) : $.model),
    PickedStyle: ($, { value }) => (isStyle(value) ? $.evolve({ style: value }) : $.model),
    PickedAnimation: ($, { value }) => (isAnimation(value) ? $.evolve({ animation: value }) : $.model),
    ClickedReplay: ($) => $.evolve({ run: $.model.run + 1 }),
  },
  head: ({ model }) => [
    HtmlHead.lang("en"),
    Head.title(model.route._tag === "Home" ? "Swapsies: every number, your units" : "Page not found · Swapsies"),
  ],
  view: (h, model) => {
    const container = "mx-auto w-full max-w-[1080px] px-5 sm:px-8";
    const segmented = (labelId: string, value: string, options: ReadonlyArray<readonly [string, string]>, onPick: (value: string) => typeof LandingMessage.Type) =>
      ToggleGroup(h, {
        key: labelId,
        props: { value: [value], items: options.map(([value]) => ({ value })) },
        onEmit: ({ value }) => (value[0] ? onPick(value[0]) : undefined),
        view: (group) =>
          group
            .root(h.div.class("inline-flex w-fit flex-wrap rounded-lg bg-muted p-0.5").attr("aria-labelledby", labelId))
            .children(
              options.map(([value, label]) =>
                group
                  .item({
                    element: h.button.class(
                      "min-h-[28px] cursor-pointer rounded-md border-0 bg-transparent px-2.5 py-0.5 text-xs text-muted-foreground outline-none transition-colors duration-80 hover:text-foreground focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring,#6B97FF)] aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-[0_0_0_1px_var(--border)]",
                    ),
                    value,
                  })
                  .children(label),
              ),
            ),
      });
    const control = <R,>(id: string, label: string, input: View.Input<typeof LandingMessage.Type, R>) =>
      h.div.class("grid gap-1").children(h.span.class("text-xs text-muted-foreground").attr("id", id).children(label), input);

    const header = h.header.class(`${container} flex h-16 items-center justify-between`).children(
      h.a.class("flex items-center gap-2 text-[15px] font-semibold text-white no-underline").attr("href", "/").children(
        h.img.class("rounded-[7px] shadow-[0_0_0_1.5px_rgb(255_255_255/0.7)]").attrs({ src: "/icon.svg", alt: "", width: "28", height: "28" }),
        "Swapsies",
      ),
      h.a.class("text-sm text-white/85 no-underline hover:text-white").attr("href", REPO).children("GitHub"),
    );

    if (model.route._tag === "NotFound") {
      return h.div.class("min-h-dvh bg-brand").children(
        header,
        h.main.class(`${container} grid gap-4 py-24 text-white`).children(
          h.h1.class("m-0 text-4xl font-semibold tracking-tight").children("Nothing to swap here"),
          h.p.class("m-0 text-white/85").children("This page doesn't exist."),
          h.div.class("hero-actions").children(LinkButton(h, "/", "Go to the home page", "primary")),
        ),
      );
    }

    const settings = demoSettings(model.zone, model.use12Hour, model.system, model.style, model.animation);
    const demo = h.div.class("demo-card grid gap-4 rounded-2xl bg-card p-5 text-foreground shadow-[0_24px_60px_-20px_rgb(9_30_80/0.55)] sm:p-7").children(
      h.div.class("flex items-center justify-between gap-3").children(
        h.p.class("m-0 text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--fluid-accent)]").children("Road trips"),
        h.p.class("m-0 text-xs text-muted-foreground").children(model.style === "flip" ? "Tap an underlined value" : "The original stays put"),
      ),
      h.div
        .key(`${JSON.stringify(settings)}#${model.run}`)
        .class("demo-article")
        .attr("aria-live", "polite")
        .onMount(RunSwapsies({ settings }))
        .children(ARTICLE[model.system].map((text) => h.p.children(text))),
      h.div.class("grid gap-3 border-t border-border pt-4 sm:grid-cols-2").children(
        control(
          "l-zone",
          "Your time zone",
          Select(h, {
            key: "zone",
            props: {
              label: "Your time zone",
              value: model.zone,
              size: "compact",
              items: model.zones.map((z) => ({ value: z, label: zoneName(z) })),
            },
            onPick: (zone) => LandingMessage.PickedZone({ zone }),
          }),
        ),
        control("l-units", "Convert to", segmented("l-units", model.system, SYSTEMS, (value) => LandingMessage.PickedSystem({ value }))),
        control("l-style", "Style", segmented("l-style", model.style, STYLES, (value) => LandingMessage.PickedStyle({ value }))),
        control(
          "l-anim",
          "Animation",
          h.div.class("flex items-center gap-2").children(
            h.div.class("min-w-0 flex-1").children(
              Select(h, {
                key: "animation",
                props: { label: "Animation", value: model.animation, size: "compact", items: ANIMATIONS.map(([value, label]) => ({ value, label })) },
                onPick: (value) => LandingMessage.PickedAnimation({ value }),
              }),
            ),
            Button(h, { variant: "secondary", size: "compact", onPress: LandingMessage.ClickedReplay(), children: "Replay" }),
          ),
        ),
      ),
    );

    return h.div.class("min-h-dvh").children(
      h.div.class("bg-brand text-white").children(
        header,
        h.section.class(`${container} grid items-center gap-10 pt-10 pb-16 lg:grid-cols-[1fr_1.1fr] lg:gap-14 lg:pt-16 lg:pb-24`).children(
          h.div.class("grid gap-6").children(
            h.h1.class("m-0 text-[40px] leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[56px]").children("Every number, your units."),
            h.p.class("m-0 max-w-[460px] text-[17px] leading-[1.6] text-white/85").children(
              "Swapsies is a Chrome extension that rewrites times and measurements on any page into your time zone and units, right where they stand. Tap one to see the original.",
            ),
            h.div.class("hero-actions flex flex-wrap items-center gap-2").children(
              LinkButton(h, STORE, "Add to Chrome", "primary"),
              LinkButton(h, REPO, "View on GitHub", "ghost"),
            ),
            h.p.class("m-0 text-[13px] text-white/70").children("Free and open source, on the Chrome Web Store."),
          ),
          demo,
        ),
      ),

      h.main.children(
        h.section.class(`${container} grid gap-10 py-20`).attr("aria-labelledby", "h-features").children(
          h.div.class("grid max-w-[560px] gap-3").children(
            h.h2.class("m-0 text-[28px] leading-tight font-semibold tracking-[-0.02em]").attr("id", "h-features").children("Pick your units once"),
            h.p.class("m-0 text-[15px] leading-[1.6] text-muted-foreground").children(
              "There's no popup to type numbers into. Pick your zones and units once, and Swapsies handles every site after that.",
            ),
          ),
          h.ul.class("m-0 grid list-none gap-x-10 gap-y-8 p-0 sm:grid-cols-2 lg:grid-cols-3").children(
            FEATURES.map(([title, body]) =>
              h.li.key(title).class("grid content-start gap-1.5 border-t border-border pt-4").children(
                h.h3.class("m-0 text-[15px] font-semibold").children(title),
                h.p.class("m-0 text-sm leading-[1.6] text-muted-foreground").children(body),
              ),
            ),
          ),
        ),

        h.section.class("bg-muted py-20").attr("aria-label", "Screenshots").children(
          h.div.class(`${container} grid gap-6 sm:grid-cols-2`).children(
            SHOTS.map(([name, alt]) =>
              h.img.key(name).class("block h-auto w-full rounded-xl shadow-[0_0_0_1px_var(--border),0_12px_32px_-16px_rgb(0_0_0/0.3)]").attrs({
                src: `/shots/${name}.webp`,
                alt,
                width: "960",
                height: "600",
                loading: "lazy",
                decoding: "async",
              }),
            ),
          ),
        ),

        h.section.class(`${container} grid gap-10 py-20 lg:grid-cols-[1fr_1.2fr]`).attr("aria-labelledby", "h-install").children(
          h.div.class("grid content-start gap-3").children(
            h.h2.class("m-0 text-[28px] leading-tight font-semibold tracking-[-0.02em]").attr("id", "h-install").children("Install it"),
            h.p.class("m-0 text-[15px] leading-[1.6] text-muted-foreground").children(
              "Add Swapsies from the Chrome Web Store, and Chrome keeps it up to date. It needs Chrome 125 or later.",
            ),
            h.div.class("flex flex-wrap gap-2 pt-2").children(
              LinkButton(h, STORE, "Add to Chrome", "primary"),
              LinkButton(h, RELEASE, "Download the zip", "secondary"),
            ),
            h.p.class("install-zip m-0 pt-2 text-sm leading-[1.6] text-muted-foreground").children(
              "The zip from GitHub loads unpacked: unzip it, turn on ",
              h.strong.children("Developer mode"),
              " in ",
              h.code.children("chrome://extensions"),
              " and click ",
              h.strong.children("Load unpacked"),
              ". Chrome won't update it for you.",
            ),
          ),
          h.ol.class("install-steps m-0 grid content-start list-none gap-4 p-0").children(
            [
              ["Open Swapsies on the Chrome Web Store."],
              ["Click ", h.strong.children("Add to Chrome"), ", then ", h.strong.children("Add extension"), "."],
              ["Pin Swapsies to the toolbar, then open ", h.strong.children("Settings"), " from its menu to choose your zones and units."],
            ].map((step, i) => h.li.key(String(i)).children(h.span.children(step))),
          ),
        ),
      ),

      h.footer.class("border-t border-border").children(
        h.div.class(`${container} flex flex-wrap items-center justify-between gap-4 py-8 text-sm text-muted-foreground`).children(
          h.div.class("flex items-center gap-2").children(h.img.attrs({ src: "/icon.svg", alt: "", width: "20", height: "20" }), "Swapsies"),
          h.nav.class("flex flex-wrap gap-5").attr("aria-label", "Links").children(
            h.a.class("text-muted-foreground no-underline hover:text-foreground").attr("href", REPO).children("GitHub"),
            h.a.class("text-muted-foreground no-underline hover:text-foreground").attr("href", PRIVACY).children("Privacy policy"),
            h.a.class("text-muted-foreground no-underline hover:text-foreground").attr("href", `${REPO}/issues`).children("Report an issue"),
          ),
        ),
      ),
    );
  },
}).pipe(Component.provide(DetectZone.layer));

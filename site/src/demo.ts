// The live demo: the extension's real page script and engine, run on one article in the page.
// Settings live in the landing page's Model instead of Chrome storage, and the engine runs here
// instead of in the background worker, as on the test page (src/content/test-page).
import { Effect, Schema } from "effect";
import * as Mount from "effect/ui/Mount";
import { findConversions } from "../../src/engine";
import { runSwapsies } from "../../src/content/run";
import { SettingsSchema } from "../../src/shared/schema";
import type { Settings } from "../../src/shared/types";

/** Which way the demo converts: a US article into metric, or a metric article into US units. */
export const UnitSystem = Schema.Literals(["metric", "us"]);
export type UnitSystem = typeof UnitSystem.Type;

/** The demo article, written in the units the visitor is converting from. */
export const ARTICLE: Record<UnitSystem, readonly string[]> = {
  metric: [
    "The drive from Carmel to San Simeon is only 90 miles, but plan a full day. The road is two lanes almost the whole way, and the limit rarely tops 55 mph.",
    "Winter afternoons sit around 61°F on the coast, and trucks over 10,000 lb should take Highway 101 instead.",
    "Fill up in Carmel: a 15-gallon tank barely covers the round trip. Our live Q&A with the road crew starts Saturday at 6:00 PM PT.",
  ],
  us: [
    "The drive from Carmel to San Simeon is only 145 km, but plan a full day. The road is two lanes almost the whole way, and the limit rarely tops 90 km/h.",
    "Winter afternoons sit around 16 °C on the coast, and trucks over 4,500 kg should take Highway 101 instead.",
    "Fill up in Carmel: a 57 L tank barely covers the round trip. Our live Q&A with the road crew starts Saturday at 6:00 PM PT.",
  ],
};

/** The settings the demo converts with: one time zone and every unit in one system. */
export function demoSettings(zone: string, use12Hour: boolean, system: UnitSystem, style: Settings["style"], animation: Settings["animation"]): Settings {
  return {
    timeZones: [zone],
    use12Hour,
    units:
      system === "metric"
        ? { distance: "km", speed: "km/h", temperature: "°C", weight: "kg", volume: "L" }
        : { distance: "mi", speed: "mph", temperature: "°F", weight: "lb", volume: "gal" },
    style,
    animation,
    videoText: false,
    skipSites: [],
  };
}

/**
 * Runs Swapsies on the element until it is removed. The landing page keys the article by its
 * settings, so a change mounts a fresh copy of the original text and converts it again,
 * replaying the animation, and Effect UI never patches text the page script rewrote.
 */
export const RunSwapsies = Mount.make("RunSwapsies", { args: { settings: SettingsSchema } }, (node: HTMLElement, { settings }) =>
  Effect.gen(function* () {
    yield* Effect.acquireRelease(
      Effect.promise(() =>
        runSwapsies({
          root: node,
          hostname: location.hostname,
          loadSettings: async () => settings,
          watchSettings: () => () => {},
          find: async (texts) => texts.map((text) => findConversions(text, settings)),
          isSiteSkipped: () => false,
          report: () => {},
        }),
      ),
      ({ scanner }) => Effect.sync(() => scanner()?.stop()),
    );
    return yield* Effect.never;
  }),
);

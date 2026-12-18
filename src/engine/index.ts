import { Clock, Context, Effect, Layer } from "effect";
import type { Conversion, Settings } from "../shared/types";
import { findTimes } from "./time";
import { findUnits } from "./units";

const HAS_DIGIT = /\d/;

/**
 * Finds every time and measurement in `text` that the settings ask to convert.
 * Plain and synchronous, so the matching costs no Effect overhead per text. `now` fixes
 * the date used for time zone offsets (DST) and for dates written without a year.
 * Results are sorted by `start` and never overlap.
 */
export function findConversions(text: string, settings: Settings, now: Date = new Date()): Conversion[] {
  if (!HAS_DIGIT.test(text)) return [];
  const found: Conversion[] = [];
  findTimes(text, settings, now.getTime(), found);
  findUnits(text, settings.units, found);
  if (found.length < 2) return found;
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Conversion[] = [];
  let lastEnd = -1;
  for (const c of found) {
    if (c.start >= lastEnd) {
      out.push(c);
      lastEnd = c.end;
    }
  }
  return out;
}

/**
 * The settings the engine converts with. `get` runs once per batch, so a live
 * implementation can return the latest stored settings without rebuilding the engine.
 */
export class EngineSettings extends Context.Service<EngineSettings, { readonly get: Effect.Effect<Settings> }>()(
  "swapsies/engine/EngineSettings",
) {
  /** Always converts with the same settings, as in tests. */
  static readonly fixed = (settings: Settings) =>
    Layer.succeed(EngineSettings, EngineSettings.of({ get: Effect.succeed(settings) }));
}

/** Converts batches of page texts. Requires `EngineSettings`; reads the time from `Clock`. */
export class Engine extends Context.Service<
  Engine,
  { readonly convert: (texts: readonly string[]) => Effect.Effect<Conversion[][]> }
>()("swapsies/engine/Engine") {
  static readonly layer = Layer.effect(
    Engine,
    Effect.gen(function* () {
      const settings = yield* EngineSettings;
      const convert = Effect.fn("Engine.convert")(function* (texts: readonly string[]) {
        const current = yield* settings.get;
        const now = new Date(yield* Clock.currentTimeMillis);
        return texts.map((text) => findConversions(text, current, now));
      });
      return Engine.of({ convert });
    }),
  );
}

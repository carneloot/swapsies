import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { describe, expect, it } from "vitest";
import { Engine, EngineSettings } from "../src/engine";
import type { Conversion, Settings } from "../src/shared/types";

const settings: Settings = {
  timeZones: ["Europe/Amsterdam", "Asia/Tokyo"],
  use12Hour: false,
  units: { distance: "km", speed: "km/h", temperature: "°C", weight: "kg", volume: "L" },
  style: "flip",
  animation: "none",
  videoText: false,
  skipSites: [],
};
const SUMMER = new Date("2026-07-01T12:00:00Z"); // a Wednesday
const WINTER = new Date("2026-01-14T12:00:00Z"); // a Wednesday

/** Runs one batch through the Engine service, with the clock pinned to `now`. */
function convert(texts: readonly string[], s: Partial<Settings> = {}, now = SUMMER): Promise<Conversion[][]> {
  return Effect.gen(function* () {
    yield* TestClock.setTime(now.getTime());
    const engine = yield* Engine;
    return yield* engine.convert(texts);
  }).pipe(
    Effect.provide(Engine.layer.pipe(Layer.provide(EngineSettings.fixed({ ...settings, ...s })))),
    Effect.provide(TestClock.layer()),
    Effect.runPromise,
  );
}

async function run(text: string, s: Partial<Settings> = {}, now = SUMMER) {
  const [found] = await convert([text], s, now);
  return found!.map((c) => [c.original, c.converted, ...c.alternates]);
}

describe("times", () => {
  it("converts abbreviations, offsets and spelled-out zones to every target zone", async () => {
    // EDT is UTC−4: 15:00 EDT = 19:00 UTC = 21:00 CEST = 04:00 JST the next day.
    expect(await run("Meet at 3pm ET.")).toEqual([["3pm ET", "21:00 CEST", "04:00 JST (+1d)"]]);
    expect(await run("Starts 10:30 IST")).toEqual([["10:30 IST", "07:00 CEST", "14:00 JST"]]);
    expect(await run("at 08:00 UTC-5")).toEqual([["08:00 UTC-5", "15:00 CEST", "22:00 JST"]]);
    expect(await run("10am Pacific Time")).toEqual([["10am Pacific Time", "19:00 CEST", "02:00 JST (+1d)"]]);
    expect(await run("2026-07-04T10:00Z")).toEqual([["2026-07-04T10:00Z", "Sat 4 Jul, 12:00 CEST", "Sat 4 Jul, 19:00 JST"]]);
  });

  it("uses the source region's offset on the date, so PST in summer means PDT", async () => {
    const s = { timeZones: ["Asia/Tokyo"] };
    expect(await run("9:00 AM PST", s, SUMMER)).toEqual([["9:00 AM PST", "01:00 JST (+1d)"]]);
    expect(await run("9:00 AM PST", s, WINTER)).toEqual([["9:00 AM PST", "02:00 JST (+1d)"]]);
  });

  it("reads dates and weekdays and shows them in the target zone", async () => {
    expect(await run("Saturday at 6:00 PM PT")).toEqual([
      ["Saturday at 6:00 PM PT", "Sun 03:00 CEST", "Sun 10:00 JST"],
    ]);
    // January is standard time on both sides: 10:00 EST = 15:00 UTC.
    expect(await run("Jan 9, 10:00 AM ET", {}, WINTER)).toEqual([
      ["Jan 9, 10:00 AM ET", "Fri 9 Jan, 16:00 CET", "Sat 10 Jan, 00:00 JST"],
    ]);
  });

  it("converts ranges, sharing am/pm and crossing midnight", async () => {
    expect(await run("3-5pm PST")).toEqual([["3-5pm PST", "00:00–02:00 CEST (+1d)", "07:00–09:00 JST (+1d)"]]);
    expect(await run("11-1pm EDT")).toEqual([["11-1pm EDT", "17:00–19:00 CEST", "00:00–02:00 JST (+1d)"]]);
    expect(await run("22:00–02:00 UTC", { timeZones: ["Asia/Tokyo"] })).toEqual([["22:00–02:00 UTC", "07:00–11:00 JST (+1d)"]]);
  });

  it("formats a 12-hour clock", async () => {
    expect(await run("15:00 UTC", { timeZones: ["Asia/Tokyo"], use12Hour: true })).toEqual([
      ["15:00 UTC", "12:00 AM JST (+1d)"],
    ]);
  });

  it("skips times already in the first zone, times without a zone, and lone hours", async () => {
    expect(await run("12:00 CEST, 15:00 UTC+2, 9:00–17:00 CET")).toEqual([]);
    expect(await run("at 3pm, 10:30 and 5 PST, room 4 ET")).toEqual([]);
    expect(await run("3pm ET", { timeZones: [] })).toEqual([]);
    expect(await run("3pm ET", { timeZones: ["Not/AZone"] })).toEqual([]);
  });
});

describe("units", () => {
  it("converts every kind to its target, picking a readable scale", async () => {
    expect(await run("drove 655 miles at 55 mph in 64°F heat")).toEqual([
      ["655 miles", "1,054 km"],
      ["55 mph", "88.5 km/h"],
      ["64°F", "18 °C"],
    ]);
    expect(await run("a 10-foot wall, 6 oz, 3 pounds, 2 gallons, 2 tsp")).toEqual([
      ["10-foot", "3.05 m"],
      ["6 oz", "170 g"],
      ["3 pounds", "1.36 kg"],
      ["2 gallons", "7.57 L"],
      ["2 tsp", "9.86 mL"],
    ]);
  });

  it("honours the other targets and \"off\"", async () => {
    const units = { distance: "m", speed: "m/s", temperature: "off", weight: "kg", volume: "mL" } as const;
    expect(await run("2 miles, 10 mph, 70°F, 1 quart", { units })).toEqual([
      ["2 miles", "3,219 m"],
      ["10 mph", "4.47 m/s"],
      ["1 quart", "946 mL"],
    ]);
  });

  it("handles compounds, fractions, ranges and negatives", async () => {
    expect(await run(`5'10" tall, 7 lb 4 oz, 1 1/2 cups, 5-10 miles, -40°F`)).toEqual([
      [`5'10"`, "1.78 m"],
      ["7 lb 4 oz", "3.29 kg"],
      ["1 1/2 cups", "355 mL"],
      ["5-10 miles", "8.05–16.1 km"],
      ["-40°F", "-40 °C"],
    ]);
  });

  it("reads common speed spellings and keeps a trailing \"+\" or a leading qualifier", async () => {
    expect(await run("50+ MPH High Speed Electric Unicycle Group Ride - Gmob 2024")).toEqual([["50+ MPH", "80.5+ km/h"]]);
    expect(await run("30 MPH, 30mph, 30 mi/h, 20 knots, 10 m/s, 40-60+ mph, 100+ miles")).toEqual([
      ["30 MPH", "48.3 km/h"],
      ["30mph", "48.3 km/h"],
      ["30 mi/h", "48.3 km/h"],
      ["20 knots", "37 km/h"],
      ["10 m/s", "36 km/h"],
      ["40-60+ mph", "64.4–96.6+ km/h"],
      ["100+ miles", "161+ km"],
    ]);
    // The qualifier stays in the page text, in front of the converted value.
    expect(await run("~50 mph, <50 mph, >50 mph, up to 50 mph")).toEqual(Array(4).fill(["50 mph", "80.5 km/h"]));
    // A "+" that belongs to a sum, a sign or a spaced operator is not a lower bound.
    expect(await run("2+2 mph, +50 mph, 50 + mph, 50++ mph")).toEqual([]);
  });

  it("skips values already in the target's system unless they move to the target unit", async () => {
    expect(await run("500 m at 20 °C weighing 5 kg, 330 mL")).toEqual([]);
    expect(await run("a 5000 m race, 1500 mL")).toEqual([
      ["5000 m", "5 km"],
      ["1500 mL", "1.5 L"],
    ]);
  });

  it("ignores versions, prices, identifiers and ambiguous short words", async () => {
    expect(await run("v1.5 ft, 2.5.1 mi, $5 lb, max_5ft, 15 in the box, 3 pt, F-150, 75F")).toEqual([]);
    expect(await run("5m ago, $5m, 4G and 5G, 2 l")).toEqual([]);
  });
});

describe("units to imperial targets", () => {
  const units = { distance: "mi", speed: "mph", temperature: "°F", weight: "lb", volume: "gal" } as const;

  it("converts metric values, choosing a readable imperial scale", async () => {
    expect(await run("100 km at 120 km/h, 20 °C, 500 m, a 5 m wall, 178 cm tall", { units })).toEqual([
      ["100 km", "62.1 mi"],
      ["120 km/h", "74.6 mph"],
      ["20 °C", "68 °F"],
      ["500 m", "0.31 mi"],
      ["5 m", "16.4 ft"],
      ["178 cm", "5 ft 10 in"],
    ]);
    expect(await run("80+ km/h, 80 KM/H, 80 kph, 100+ KPH, 80kmh, 10 m/s", { units })).toEqual([
      ["80+ km/h", "49.7+ mph"],
      ["80 KM/H", "49.7 mph"],
      ["80 kph", "49.7 mph"],
      ["100+ KPH", "62.1+ mph"],
      ["80kmh", "49.7 mph"],
      ["10 m/s", "22.4 mph"],
    ]);
    expect(await run("500 g, 5 kg, 2 L, 330 mL", { units })).toEqual([
      ["500 g", "1.1 lb"],
      ["5 kg", "11 lb"],
      ["2 L", "67.6 fl oz"],
      ["330 mL", "11.2 fl oz"],
    ]);
  });

  it("moves imperial values to the target unit only when they are large enough", async () => {
    expect(await run("10,000 ft but 500 ft, 655 miles, 70°F, 64 fl oz", { units })).toEqual([
      ["10,000 ft", "1.89 mi"],
    ]);
    const feet = { ...units, distance: "ft", volume: "fl oz" } as const;
    expect(await run(`1 mile, 2 km, 5'10", 2 gallons`, { units: feet })).toEqual([
      ["1 mile", "5,280 ft"],
      ["2 km", "6,562 ft"],
      ["2 gallons", "256 fl oz"],
    ]);
  });
});

describe("contract", () => {
  it("returns sorted, non-overlapping matches whose offsets slice to the original", async () => {
    const text = "Join 🎉 at 3pm ET for a 5 mile run, then 9:00 AM PT, 20 lbs.";
    const [found] = await convert([text]);
    expect(found!.map((c) => c.kind)).toEqual(["time", "distance", "time", "weight"]);
    let last = 0;
    for (const c of found!) {
      expect(text.slice(c.start, c.end)).toBe(c.original);
      expect(c.start).toBeGreaterThanOrEqual(last);
      last = c.end;
    }
  });

  it("returns one result list per text, in order, and nothing for text without digits", async () => {
    const results = await convert(["noon ET, many miles", "64°F", ""]);
    expect(results.map((r) => r.map((c) => c.converted))).toEqual([[], ["18 °C"], []]);
  });

  it("reads the time from Clock, so DST follows the pinned date", async () => {
    const [summer] = await convert(["9:00 AM PST"], { timeZones: ["UTC"] }, SUMMER);
    const [winter] = await convert(["9:00 AM PST"], { timeZones: ["UTC"] }, WINTER);
    expect([summer![0]!.converted, winter![0]!.converted]).toEqual(["16:00 UTC", "17:00 UTC"]);
  });
});

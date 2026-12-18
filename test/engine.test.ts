import { describe, expect, it } from "vitest";
import { findConversions } from "../src/engine";
import type { Settings } from "../src/shared/types";

const settings: Settings = {
  timeZones: ["Europe/Amsterdam", "Asia/Tokyo"],
  use12Hour: false,
  units: { distance: "km", speed: "km/h", temperature: "°C", weight: "kg", volume: "L" },
  style: "flip",
  animation: "none",
  skipSites: [],
};
const SUMMER = new Date("2026-07-01T12:00:00Z"); // a Wednesday
const WINTER = new Date("2026-01-14T12:00:00Z"); // a Wednesday

function run(text: string, s: Partial<Settings> = {}, now = SUMMER) {
  return findConversions(text, { ...settings, ...s }, now).map((c) => [c.original, c.converted, ...c.alternates]);
}

describe("times", () => {
  it("converts abbreviations, offsets and spelled-out zones to every target zone", () => {
    // EDT is UTC−4: 15:00 EDT = 19:00 UTC = 21:00 CEST = 04:00 JST the next day.
    expect(run("Meet at 3pm ET.")).toEqual([["3pm ET", "21:00 CEST", "04:00 JST (+1d)"]]);
    expect(run("Starts 10:30 IST")).toEqual([["10:30 IST", "07:00 CEST", "14:00 JST"]]);
    expect(run("at 08:00 UTC-5")).toEqual([["08:00 UTC-5", "15:00 CEST", "22:00 JST"]]);
    expect(run("10am Pacific Time")).toEqual([["10am Pacific Time", "19:00 CEST", "02:00 JST (+1d)"]]);
    expect(run("2026-07-04T10:00Z")).toEqual([["2026-07-04T10:00Z", "Sat 4 Jul, 12:00 CEST", "Sat 4 Jul, 19:00 JST"]]);
  });

  it("uses the source region's offset on the date, so PST in summer means PDT", () => {
    const s = { timeZones: ["Asia/Tokyo"] };
    expect(run("9:00 AM PST", s, SUMMER)).toEqual([["9:00 AM PST", "01:00 JST (+1d)"]]);
    expect(run("9:00 AM PST", s, WINTER)).toEqual([["9:00 AM PST", "02:00 JST (+1d)"]]);
  });

  it("reads dates and weekdays and shows them in the target zone", () => {
    expect(run("Saturday at 6:00 PM PT")).toEqual([
      ["Saturday at 6:00 PM PT", "Sun 03:00 CEST", "Sun 10:00 JST"],
    ]);
    // January is standard time on both sides: 10:00 EST = 15:00 UTC.
    expect(run("Jan 9, 10:00 AM ET", {}, WINTER)).toEqual([
      ["Jan 9, 10:00 AM ET", "Fri 9 Jan, 16:00 CET", "Sat 10 Jan, 00:00 JST"],
    ]);
  });

  it("converts ranges, sharing am/pm and crossing midnight", () => {
    expect(run("3-5pm PST")).toEqual([["3-5pm PST", "00:00–02:00 CEST (+1d)", "07:00–09:00 JST (+1d)"]]);
    expect(run("11-1pm EDT")).toEqual([["11-1pm EDT", "17:00–19:00 CEST", "00:00–02:00 JST (+1d)"]]);
    expect(run("22:00–02:00 UTC", { timeZones: ["Asia/Tokyo"] })).toEqual([["22:00–02:00 UTC", "07:00–11:00 JST (+1d)"]]);
  });

  it("formats a 12-hour clock", () => {
    expect(run("15:00 UTC", { timeZones: ["Asia/Tokyo"], use12Hour: true })).toEqual([
      ["15:00 UTC", "12:00 AM JST (+1d)"],
    ]);
  });

  it("skips times already in the first zone, times without a zone, and lone hours", () => {
    expect(run("12:00 CEST, 15:00 UTC+2, 9:00–17:00 CET")).toEqual([]);
    expect(run("at 3pm, 10:30 and 5 PST, room 4 ET")).toEqual([]);
    expect(run("3pm ET", { timeZones: [] })).toEqual([]);
    expect(run("3pm ET", { timeZones: ["Not/AZone"] })).toEqual([]);
  });
});

describe("units", () => {
  it("converts every kind to its target, picking a readable scale", () => {
    expect(run("drove 655 miles at 55 mph in 64°F heat")).toEqual([
      ["655 miles", "1,054 km"],
      ["55 mph", "88.5 km/h"],
      ["64°F", "18 °C"],
    ]);
    expect(run("a 10-foot wall, 6 oz, 3 pounds, 2 gallons, 2 tsp")).toEqual([
      ["10-foot", "3.05 m"],
      ["6 oz", "170 g"],
      ["3 pounds", "1.36 kg"],
      ["2 gallons", "7.57 L"],
      ["2 tsp", "9.86 mL"],
    ]);
  });

  it("honours the other targets and \"off\"", () => {
    const units = { distance: "m", speed: "m/s", temperature: "off", weight: "kg", volume: "mL" } as const;
    expect(run("2 miles, 10 mph, 70°F, 1 quart", { units })).toEqual([
      ["2 miles", "3,219 m"],
      ["10 mph", "4.47 m/s"],
      ["1 quart", "946 mL"],
    ]);
  });

  it("handles compounds, fractions, ranges and negatives", () => {
    expect(run(`5'10" tall, 7 lb 4 oz, 1 1/2 cups, 5-10 miles, -40°F`)).toEqual([
      [`5'10"`, "1.78 m"],
      ["7 lb 4 oz", "3.29 kg"],
      ["1 1/2 cups", "355 mL"],
      ["5-10 miles", "8.05–16.1 km"],
      ["-40°F", "-40 °C"],
    ]);
  });

  it("ignores metric values, versions, prices, identifiers and ambiguous short words", () => {
    expect(run("100 km at 20 °C weighing 5 kg")).toEqual([]);
    expect(run("v1.5 ft, 2.5.1 mi, $5 lb, max_5ft, 15 in the box, 3 pt, F-150, 75F")).toEqual([]);
  });
});

describe("contract", () => {
  it("returns sorted, non-overlapping matches whose offsets slice to the original", () => {
    const text = "Join 🎉 at 3pm ET for a 5 mile run, then 9:00 AM PT, 20 lbs.";
    const found = findConversions(text, settings, SUMMER);
    expect(found.map((c) => c.kind)).toEqual(["time", "distance", "time", "weight"]);
    let last = 0;
    for (const c of found) {
      expect(text.slice(c.start, c.end)).toBe(c.original);
      expect(c.start).toBeGreaterThanOrEqual(last);
      last = c.end;
    }
  });

  it("returns nothing for text without digits", () => {
    expect(findConversions("noon ET, many miles", settings, SUMMER)).toEqual([]);
  });
});

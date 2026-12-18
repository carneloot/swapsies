// Finds measurements in either system ("655 miles", "100 km/h", "64°F", "20 °C",
// "5'10\"", "7 lb 4 oz", "1 1/2 cups", "500 g", "5–10 km") and converts them to the
// user's target unit. A value already in the target's system converts only when
// that changes it to the target unit itself: with "mi", 10,000 ft becomes miles but
// 500 ft stays as it is.

import type { Conversion, UnitKind, UnitTargets } from "../shared/types";

type System = "metric" | "imperial";

interface Unit {
  kind: UnitKind;
  system: System;
  /** The display unit this source unit counts as, to skip converting a value to itself. */
  symbol: string;
  /** Size of one unit in the kind's base unit: m, m/s, kg, L. Temperatures use their own scale. */
  factor: number;
  pattern: string;
}

/** Case-insensitive group for words; abbreviations stay case-sensitive ("m" is not "M"). */
const ci = (words: string) => `(?i:${words})`;

// Order matters where one pattern starts another: "miles per hour" before "miles".
// Bare "in", "pt", "st", "kt", "c" and lowercase "l" are left out: they are ordinary
// words or stand for other things too often.
const UNITS: Unit[] = [
  { kind: "speed", system: "imperial", symbol: "mph", factor: 0.44704, pattern: ci(String.raw`miles?\s+(?:per|an)\s+hour|mph|mi/h`) },
  { kind: "speed", system: "imperial", symbol: "ft/s", factor: 0.3048, pattern: ci(String.raw`f(?:ee|oo)t\s+per\s+second|ft/s`) },
  { kind: "speed", system: "imperial", symbol: "kn", factor: 1852 / 3600, pattern: ci(String.raw`knots?`) },
  { kind: "speed", system: "metric", symbol: "km/h", factor: 1 / 3.6, pattern: ci(String.raw`kilomet(?:er|re)s?\s+(?:per|an)\s+hour|km/h|kmh|kph`) },
  { kind: "speed", system: "metric", symbol: "m/s", factor: 1, pattern: ci(String.raw`met(?:er|re)s?\s+per\s+second`) + "|m/s" },
  { kind: "distance", system: "imperial", symbol: "nmi", factor: 1852, pattern: ci(String.raw`nautical\s+miles?|nmi`) },
  { kind: "distance", system: "imperial", symbol: "mi", factor: 1609.344, pattern: ci(String.raw`miles?|mi`) },
  { kind: "distance", system: "imperial", symbol: "yd", factor: 0.9144, pattern: ci(String.raw`yards?|yds?`) },
  { kind: "distance", system: "imperial", symbol: "ft", factor: 0.3048, pattern: ci(String.raw`feet|foot|ft`) },
  { kind: "distance", system: "imperial", symbol: "in", factor: 0.0254, pattern: ci(String.raw`inch(?:es)?`) + "|″" },
  { kind: "distance", system: "metric", symbol: "km", factor: 1000, pattern: ci(String.raw`kilomet(?:er|re)s?`) + "|km|KM" },
  { kind: "distance", system: "metric", symbol: "cm", factor: 0.01, pattern: ci(String.raw`centimet(?:er|re)s?`) + "|cm" },
  { kind: "distance", system: "metric", symbol: "mm", factor: 0.001, pattern: ci(String.raw`millimet(?:er|re)s?`) + "|mm" },
  // Bare "m" also needs a space before it (checked below): "5m" is often minutes or millions.
  { kind: "distance", system: "metric", symbol: "m", factor: 1, pattern: ci(String.raw`met(?:er|re)s?`) + "|m" },
  {
    kind: "temperature",
    system: "imperial",
    symbol: "°F",
    factor: 1,
    pattern: String.raw`[°º˚]\s?F|℉|` + ci(String.raw`deg(?:rees?|\.)?\s?(?:Fahrenheit|F)|Fahrenheit`),
  },
  {
    kind: "temperature",
    system: "metric",
    symbol: "°C",
    factor: 1,
    pattern: String.raw`[°º˚]\s?C|℃|` + ci(String.raw`deg(?:rees?|\.)?\s?(?:Celsius|C)|Celsius|centigrade`),
  },
  { kind: "volume", system: "imperial", symbol: "fl oz", factor: 0.0295735295625, pattern: ci(String.raw`fl(?:uid)?\.?\s?(?:oz|ounces?)`) },
  { kind: "volume", system: "imperial", symbol: "gal", factor: 3.785411784, pattern: ci(String.raw`gallons?|gal`) },
  { kind: "volume", system: "imperial", symbol: "qt", factor: 0.946352946, pattern: ci(String.raw`quarts?|qts?`) },
  { kind: "volume", system: "imperial", symbol: "pt", factor: 0.473176473, pattern: ci(String.raw`pints?`) },
  { kind: "volume", system: "imperial", symbol: "cup", factor: 0.2365882365, pattern: ci(String.raw`cups?`) },
  { kind: "volume", system: "imperial", symbol: "tbsp", factor: 0.01478676478125, pattern: ci(String.raw`tablespoons?|tbsps?|tbs`) },
  { kind: "volume", system: "imperial", symbol: "tsp", factor: 0.00492892159375, pattern: ci(String.raw`teaspoons?|tsps?`) },
  { kind: "volume", system: "metric", symbol: "mL", factor: 0.001, pattern: ci(String.raw`millilit(?:er|re)s?|ml`) },
  { kind: "volume", system: "metric", symbol: "cL", factor: 0.01, pattern: ci(String.raw`centilit(?:er|re)s?|cl`) },
  { kind: "volume", system: "metric", symbol: "L", factor: 1, pattern: ci(String.raw`lit(?:er|re)s?`) + "|L|ℓ" },
  { kind: "weight", system: "imperial", symbol: "lb", factor: 0.45359237, pattern: ci(String.raw`pounds?|lbs?`) },
  { kind: "weight", system: "imperial", symbol: "oz", factor: 0.028349523125, pattern: ci(String.raw`ounces?|oz`) },
  { kind: "weight", system: "imperial", symbol: "st", factor: 6.35029318, pattern: ci(String.raw`stones?`) },
  { kind: "weight", system: "metric", symbol: "kg", factor: 1, pattern: ci(String.raw`kilograms?|kilos?|kgs?`) },
  { kind: "weight", system: "metric", symbol: "mg", factor: 1e-6, pattern: ci(String.raw`milligrams?`) + "|mg" },
  { kind: "weight", system: "metric", symbol: "g", factor: 0.001, pattern: ci(String.raw`grams?|grammes?`) + "|g" },
];
const METER = UNITS.findIndex((u) => u.symbol === "m");

const FRACTIONS: Record<string, number> = {
  "½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8,
};
const UFRAC = `[${Object.keys(FRACTIONS).join("")}]`;
const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+`;
// A whole number with an optional fraction ("1 1/2", "1½"), or a fraction alone.
const VALUE = String.raw`(?:${NUM})(?:\s?${UFRAC}|\s\d/\d{1,2})?|${UFRAC}|\d{1,2}/\d{1,2}`;
// Not inside a word, number, version, path, price or identifier.
const BEFORE = String.raw`(?<![\p{L}\p{N}_.,/\\$£€¥#@:+\-−])`;
const AFTER = String.raw`(?![\p{L}\p{N}²³/])`;

const UNITS_RE = new RegExp(
  BEFORE +
    "(?:" +
    // 5'10", 5′ 10″, 5 ft 10 in, 6 feet 2 inches
    String.raw`(?<cft>\d{1,2})\s?(?:['′]|ft|feet|foot)\s?(?<cin>\d{1,2}(?:\.\d+)?)\s?(?:["″]|''|in(?:ch(?:es)?)?\.?)(?![\p{L}\p{N}])` +
    // 7 lb 4 oz, 7 pounds and 4 ounces
    String.raw`|(?<clb>\d{1,4})\s?(?:lbs?|pounds?),?\s(?:and\s)?(?<coz>\d{1,2}(?:\.\d+)?)\s?(?:oz|ounces?)(?![\p{L}\p{N}])` +
    // A trailing "+" marks a lower bound ("50+ mph") and carries over to the result.
    String.raw`|(?<s1>[-−])?(?<v1>${VALUE})(?:\s*(?:-|–|—|to)\s*(?<s2>[-−])?(?<v2>${VALUE}))?(?<plus>\+)?(?<sep>[\s -]?)(?:` +
    UNITS.map((u, i) => `(?<u${i}>${u.pattern})`).join("|") +
    ")" +
    AFTER +
    ")",
  "gu",
);

function parseValue(s: string): number {
  const last = s[s.length - 1]!;
  if (last in FRACTIONS) {
    const whole = s.slice(0, -1).trim();
    return (whole ? Number(whole.replace(/,/g, "")) : 0) + FRACTIONS[last]!;
  }
  const slash = s.indexOf("/");
  if (slash >= 0) {
    const space = s.lastIndexOf(" ", slash);
    const whole = space >= 0 ? Number(s.slice(0, space).replace(/,/g, "")) : 0;
    const den = Number(s.slice(slash + 1));
    return den === 0 ? NaN : whole + Number(s.slice(space + 1, slash)) / den;
  }
  return Number(s.replace(/,/g, ""));
}

const numberFormats = [0, 1, 2].map((d) => new Intl.NumberFormat("en-US", { maximumFractionDigits: d }));

/** About three significant digits, with thousands separators: 1,054 · 88.5 · 3.05 · 0.47. */
function formatNumber(v: number): string {
  const a = Math.abs(v);
  if (a >= 100) return numberFormats[0]!.format(v);
  if (a >= 10) return numberFormats[1]!.format(v);
  if (a >= 1 || a === 0) return numberFormats[2]!.format(v);
  return String(Number(v.toPrecision(2)));
}

const FOOT = 0.3048;
const POUND = 0.45359237;
const GALLON = 3.785411784;

/**
 * Picks the display unit for a target, given the larger end of a value or range in the
 * kind's base unit. Returns the unit and its size in the base unit.
 */
function scale(kind: Exclude<UnitKind, "temperature">, target: string, base: number): [string, number] {
  switch (kind) {
    case "distance":
      if (target === "km" && base >= 1000) return ["km", 1000];
      if (target === "km" || target === "m") return base >= 1 ? ["m", 1] : ["cm", 0.01];
      if (target === "mi" && base >= 160.9344) return ["mi", 1609.344]; // 0.1 mi
      return base >= FOOT ? ["ft", FOOT] : ["in", 0.0254];
    case "speed":
      return target === "m/s" ? ["m/s", 1] : target === "mph" ? ["mph", 0.44704] : ["km/h", 1 / 3.6];
    case "weight":
      if (target === "kg") return base >= 1 ? ["kg", 1] : ["g", 0.001];
      return base >= POUND ? ["lb", POUND] : ["oz", 0.028349523125];
    case "volume":
      if (target === "L" && base >= 1) return ["L", 1];
      if (target === "L" || target === "mL") return ["mL", 0.001];
      if (target === "gal" && base >= GALLON) return ["gal", GALLON];
      return ["fl oz", 0.0295735295625];
  }
}

const METRIC_TARGETS = new Set(["km", "m", "km/h", "m/s", "°C", "kg", "L", "mL"]);

/**
 * Display text for `values` (in the base unit, or degrees of the source scale), or null to skip.
 * `suffix` follows the numbers, as in "80.5+ km/h".
 */
function convert(unit: Unit, target: string, values: number[], decimals: boolean, suffix: string): string | null {
  const targetSystem: System = METRIC_TARGETS.has(target) ? "metric" : "imperial";
  if (unit.kind === "temperature") {
    if (unit.symbol === target) return null;
    const out = values.map((t) => (target === "°C" ? ((t - 32) * 5) / 9 : (t * 9) / 5 + 32));
    const fmt = numberFormats[decimals ? 1 : 0]!;
    // Avoid "-0 °C" for values just below zero.
    return `${out.map((v) => fmt.format(v).replace(/^-0$/, "0")).join("–")}${suffix} ${target}`;
  }
  const [display, size] = scale(unit.kind, target, Math.max(...values.map(Math.abs)));
  // Within one system, only move to the target unit itself: 5,000 m → 5 km, but 500 m stays.
  if (unit.system === targetSystem && (display !== target || unit.symbol === target)) return null;
  if (display === "ft" && !suffix && values.length === 1 && values[0]! > 0 && values[0]! < 10 * FOOT) {
    // Heights and short lengths read better as feet and inches: 5 ft 10 in.
    const inches = Math.round(values[0]! / 0.0254);
    const ft = Math.floor(inches / 12);
    return inches % 12 === 0 ? `${ft} ft` : `${ft} ft ${inches % 12} in`;
  }
  return `${values.map((v) => formatNumber(v / size)).join("–")}${suffix} ${display}`;
}

const FEET_UNIT = UNITS.find((u) => u.symbol === "ft")!;
const POUND_UNIT = UNITS.find((u) => u.symbol === "lb")!;

export function findUnits(text: string, targets: UnitTargets, out: Conversion[]): void {
  UNITS_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = UNITS_RE.exec(text))) {
    const g = m.groups!;
    let unit: Unit;
    let values: number[];
    let decimals = false;
    if (g.cft !== undefined) {
      unit = FEET_UNIT;
      values = [Number(g.cft) * FOOT + Number(g.cin) * 0.0254];
    } else if (g.clb !== undefined) {
      unit = POUND_UNIT;
      values = [Number(g.clb) * POUND + Number(g.coz) * 0.028349523125];
    } else {
      const i = UNITS.findIndex((_, i) => g[`u${i}`] !== undefined);
      unit = UNITS[i]!;
      if (i === METER && g[`u${i}`] === "m" && g.sep !== " ") continue;
      const raw = [[g.s1, g.v1], [g.s2, g.v2]].filter(([, v]) => v !== undefined) as [string | undefined, string][];
      const factor = unit.kind === "temperature" ? 1 : unit.factor;
      values = raw.map(([sign, v]) => (sign ? -1 : 1) * parseValue(v) * factor);
      decimals = raw.some(([, v]) => v.includes("."));
      // A sign only makes sense on temperatures; "-5 miles" is more likely a list or a range.
      if (unit.kind !== "temperature" && raw.some(([sign]) => sign)) continue;
    }
    const target = targets[unit.kind];
    if (target === "off" || values.some((v) => !Number.isFinite(v))) continue;
    const converted = convert(unit, target, values, decimals, g.plus ?? "");
    if (converted === null) continue;
    out.push({
      start: m.index,
      end: m.index + m[0].length,
      kind: unit.kind,
      original: m[0],
      converted,
      alternates: [],
    });
  }
}

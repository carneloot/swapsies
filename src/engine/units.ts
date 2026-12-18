// Finds imperial and US customary measurements ("655 miles", "55 mph", "64°F",
// "5'10\"", "7 lb 4 oz", "1 1/2 cups", "5–10 km") and converts them to the
// user's metric targets. Metric values never match, so they are never converted.

import type { Conversion, UnitKind, UnitTargets } from "../shared/types";

interface Unit {
  kind: UnitKind;
  /** Size of one unit in the kind's base unit: m, m/s, kg, L. Temperature uses °F. */
  factor: number;
  pattern: string;
}

// Order matters where one pattern starts another: "miles per hour" before "miles".
// Bare "in", "pt", "st", "kt" and "c" are left out: they are ordinary words or
// stand for other things too often.
const UNITS: Unit[] = [
  { kind: "speed", factor: 0.44704, pattern: String.raw`miles?\s+(?:per|an)\s+hour|mph|mi/h` },
  { kind: "speed", factor: 0.3048, pattern: String.raw`f(?:ee|oo)t\s+per\s+second|ft/s` },
  { kind: "speed", factor: 1852 / 3600, pattern: String.raw`knots?` },
  { kind: "distance", factor: 1852, pattern: String.raw`nautical\s+miles?|nmi` },
  { kind: "distance", factor: 1609.344, pattern: String.raw`miles?|mi` },
  { kind: "distance", factor: 0.9144, pattern: String.raw`yards?|yds?` },
  { kind: "distance", factor: 0.3048, pattern: String.raw`feet|foot|ft` },
  { kind: "distance", factor: 0.0254, pattern: String.raw`inch(?:es)?|″` },
  {
    kind: "temperature",
    factor: 1,
    pattern: String.raw`[°º˚]\s?F|℉|deg(?:rees?|\.)?\s?(?:Fahrenheit|F)|Fahrenheit`,
  },
  { kind: "volume", factor: 0.0295735295625, pattern: String.raw`fl(?:uid)?\.?\s?(?:oz|ounces?)` },
  { kind: "volume", factor: 3.785411784, pattern: String.raw`gallons?|gal` },
  { kind: "volume", factor: 0.946352946, pattern: String.raw`quarts?|qts?` },
  { kind: "volume", factor: 0.473176473, pattern: String.raw`pints?` },
  { kind: "volume", factor: 0.2365882365, pattern: String.raw`cups?` },
  { kind: "volume", factor: 0.01478676478125, pattern: String.raw`tablespoons?|tbsps?|tbs` },
  { kind: "volume", factor: 0.00492892159375, pattern: String.raw`teaspoons?|tsps?` },
  { kind: "weight", factor: 0.45359237, pattern: String.raw`pounds?|lbs?` },
  { kind: "weight", factor: 0.028349523125, pattern: String.raw`ounces?|oz` },
  { kind: "weight", factor: 6.35029318, pattern: String.raw`stones?` },
];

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
    String.raw`|(?<s1>[-−])?(?<v1>${VALUE})(?:\s*(?:-|–|—|to)\s*(?<s2>[-−])?(?<v2>${VALUE}))?[\s\u00a0-]?(?:` +
    UNITS.map((u, i) => `(?<u${i}>${u.pattern})`).join("|") +
    ")" +
    AFTER +
    ")",
  "giu",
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

/** Picks the display unit for the larger end of a value or range, given in the base unit. */
function scale(kind: UnitKind, target: string, base: number): [string, number] {
  switch (kind) {
    case "distance":
      if (target === "km" && base >= 1000) return ["km", 1000];
      return base >= 1 ? ["m", 1] : ["cm", 0.01];
    case "speed":
      return target === "m/s" ? ["m/s", 1] : ["km/h", 1 / 3.6];
    case "weight":
      return base >= 1 ? ["kg", 1] : ["g", 0.001];
    case "volume":
      return target === "L" && base >= 1 ? ["L", 1] : ["mL", 0.001];
    case "temperature":
      return ["°C", 1];
  }
}

function convert(kind: UnitKind, target: string, values: number[], decimals: boolean): string {
  if (kind === "temperature") {
    const fmt = numberFormats[decimals ? 1 : 0]!;
    // Avoid "-0 °C" for values just below zero.
    return `${values.map((f) => fmt.format(((f - 32) * 5) / 9 + 0)).join("–").replace(/-0(?![\d.])/g, "0")} °C`;
  }
  const [unit, size] = scale(kind, target, Math.max(...values.map(Math.abs)));
  return `${values.map((v) => formatNumber(v / size)).join("–")} ${unit}`;
}

export function findUnits(text: string, targets: UnitTargets, out: Conversion[]): void {
  UNITS_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = UNITS_RE.exec(text))) {
    const g = m.groups!;
    let kind: UnitKind;
    let values: number[];
    let decimals = false;
    if (g.cft !== undefined) {
      kind = "distance";
      values = [Number(g.cft) * 0.3048 + Number(g.cin) * 0.0254];
    } else if (g.clb !== undefined) {
      kind = "weight";
      values = [Number(g.clb) * 0.45359237 + Number(g.coz) * 0.028349523125];
    } else {
      const i = UNITS.findIndex((_, i) => g[`u${i}`] !== undefined);
      const unit = UNITS[i]!;
      kind = unit.kind;
      const raw = [[g.s1, g.v1], [g.s2, g.v2]].filter(([, v]) => v !== undefined) as [string | undefined, string][];
      values = raw.map(([sign, v]) => (sign ? -1 : 1) * parseValue(v) * unit.factor);
      decimals = raw.some(([, v]) => v.includes("."));
      // A sign only makes sense on temperatures; "-5 miles" is more likely a list or a range.
      if (kind !== "temperature" && raw.some(([sign]) => sign)) values = [NaN];
    }
    const target = targets[kind];
    if (target === "off" || values.some((v) => !Number.isFinite(v))) continue;
    out.push({
      start: m.index,
      end: m.index + m[0].length,
      kind,
      original: m[0],
      converted: convert(kind, target, values, decimals),
      alternates: [],
    });
  }
}

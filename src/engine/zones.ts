// Time zone facts the engine needs: what a written zone means, a zone's UTC
// offset at an instant, and a short label for a target zone.

/** A written zone resolves to an IANA zone (follows DST) or a fixed UTC offset in minutes. */
export type SourceZone = { iana: string } | { offset: number };

// Abbreviations are matched case-sensitively. Paired standard/daylight names of
// one region map to that region's IANA zone, because writers often keep "PST"
// all year; the region's real offset on that date is what they mean.
// Ambiguous names take their most common web meaning: IST = India,
// CST = US Central, AST = Atlantic, BST = British Summer Time.
export const ZONE_ABBREVIATIONS: Record<string, SourceZone> = {
  UTC: { offset: 0 },
  GMT: { offset: 0 },
  Z: { offset: 0 },
  PT: { iana: "America/Los_Angeles" },
  PST: { iana: "America/Los_Angeles" },
  PDT: { iana: "America/Los_Angeles" },
  MT: { iana: "America/Denver" },
  MDT: { iana: "America/Denver" },
  // Arizona keeps MST all year, so MST stays literal.
  MST: { offset: -420 },
  CT: { iana: "America/Chicago" },
  CST: { iana: "America/Chicago" },
  CDT: { iana: "America/Chicago" },
  ET: { iana: "America/New_York" },
  EST: { iana: "America/New_York" },
  EDT: { iana: "America/New_York" },
  AKST: { iana: "America/Anchorage" },
  AKDT: { iana: "America/Anchorage" },
  HST: { offset: -600 },
  AST: { iana: "America/Halifax" },
  ADT: { iana: "America/Halifax" },
  NST: { iana: "America/St_Johns" },
  NDT: { iana: "America/St_Johns" },
  BRT: { offset: -180 },
  ART: { offset: -180 },
  WET: { iana: "Europe/Lisbon" },
  WEST: { iana: "Europe/Lisbon" },
  BST: { iana: "Europe/London" },
  CET: { iana: "Europe/Paris" },
  CEST: { iana: "Europe/Paris" },
  EET: { iana: "Europe/Athens" },
  EEST: { iana: "Europe/Athens" },
  MSK: { offset: 180 },
  WAT: { offset: 60 },
  CAT: { offset: 120 },
  SAST: { offset: 120 },
  EAT: { offset: 180 },
  GST: { offset: 240 },
  PKT: { offset: 300 },
  IST: { offset: 330 },
  ICT: { offset: 420 },
  WIB: { offset: 420 },
  SGT: { offset: 480 },
  HKT: { offset: 480 },
  PHT: { offset: 480 },
  AWST: { offset: 480 },
  JST: { offset: 540 },
  KST: { offset: 540 },
  ACST: { iana: "Australia/Adelaide" },
  ACDT: { iana: "Australia/Adelaide" },
  AEST: { iana: "Australia/Sydney" },
  AEDT: { iana: "Australia/Sydney" },
  NZST: { iana: "Pacific/Auckland" },
  NZDT: { iana: "Pacific/Auckland" },
};

/** Spelled-out zone names, matched case-insensitively and followed by an optional "time". */
export const ZONE_NAMES: Record<string, SourceZone> = {
  pacific: { iana: "America/Los_Angeles" },
  mountain: { iana: "America/Denver" },
  central: { iana: "America/Chicago" },
  eastern: { iana: "America/New_York" },
  uk: { iana: "Europe/London" },
};

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(zone: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      weekday: "short",
    });
    partsFormatters.set(zone, f);
  }
  return f;
}

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Wall-clock fields of an instant in a zone. */
export interface WallTime {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday
}

export function wallTime(ms: number, zone: string): WallTime {
  const out: Record<string, string> = {};
  for (const p of partsFormatter(zone).formatToParts(ms)) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    minute: Number(out.minute),
    weekday: WEEKDAY_INDEX[out.weekday] ?? 0,
  };
}

/** UTC offset in minutes of an IANA zone at an instant. */
export function zoneOffset(zone: string, ms: number): number {
  const w = wallTime(ms, zone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  return Math.round((asUtc - Math.floor(ms / 60000) * 60000) / 60000);
}

export function sourceOffset(zone: SourceZone, ms: number): number {
  return "offset" in zone ? zone.offset : zoneOffset(zone.iana, ms);
}

/** The UTC instant of a wall-clock time in a source zone. */
export function wallToInstant(
  zone: SourceZone,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): number {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  if ("offset" in zone) return asUtc - zone.offset * 60000;
  // Two passes settle the offset, including next to a DST change.
  let ms = asUtc - zoneOffset(zone.iana, asUtc) * 60000;
  ms = asUtc - zoneOffset(zone.iana, ms) * 60000;
  return ms;
}

const validZones = new Map<string, boolean>();

export function isValidZone(zone: string): boolean {
  let ok = validZones.get(zone);
  if (ok === undefined) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: zone });
      ok = true;
    } catch {
      ok = false;
    }
    validZones.set(zone, ok);
  }
  return ok;
}

// Zones whose usual English abbreviation no Intl locale returns.
const LABEL_FALLBACKS: Record<string, string> = {
  "Asia/Tokyo": "JST",
  "Asia/Seoul": "KST",
  "Asia/Singapore": "SGT",
  "Asia/Hong_Kong": "HKT",
  "Asia/Manila": "PHT",
  "Asia/Jakarta": "WIB",
  "Asia/Bangkok": "ICT",
  "Asia/Karachi": "PKT",
  "Europe/Moscow": "MSK",
  "Africa/Johannesburg": "SAST",
  "Africa/Nairobi": "EAT",
  "Africa/Lagos": "WAT",
  "America/Sao_Paulo": "BRT",
  "America/Argentina/Buenos_Aires": "ART",
  "Australia/Perth": "AWST",
};

const LABEL_LOCALES = ["en-US", "en-GB", "en-AU", "en-IN", "en-NZ"];
const labelFormatters = new Map<string, Intl.DateTimeFormat[]>();
const labels = new Map<string, string>();

/**
 * A short label for a target zone at an instant, such as "CEST", "JST" or "EDT".
 * Uses an English abbreviation when one exists, otherwise a city code like "SHA".
 */
export function zoneLabel(zone: string, ms: number): string {
  const key = `${zone}|${zoneOffset(zone, ms)}`;
  let label = labels.get(key);
  if (label) return label;
  let fs = labelFormatters.get(zone);
  if (!fs) {
    fs = LABEL_LOCALES.map((l) => new Intl.DateTimeFormat(l, { timeZone: zone, timeZoneName: "short" }));
    labelFormatters.set(zone, fs);
  }
  for (const f of fs) {
    const name = f.formatToParts(ms).find((p) => p.type === "timeZoneName")?.value ?? "";
    // en-GB calls every UTC+0 zone "GMT"; keep it only for zones that really use it.
    if (/^[A-Z]{2,5}$/.test(name) && !(name === "GMT" && zoneOffset(zone, ms) !== 0)) {
      label = name;
      break;
    }
  }
  if (!label) {
    const city = zone.slice(zone.lastIndexOf("/") + 1).replace(/[^A-Za-z]/g, "");
    label = LABEL_FALLBACKS[zone] ?? (city.slice(0, 3).toUpperCase() || zone);
  }
  labels.set(key, label);
  return label;
}

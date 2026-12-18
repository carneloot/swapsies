// Finds clock times that state their own zone ("3pm ET", "15:00 UTC+2",
// "Sat, Jan 9 at 10:00 AM PST", "9:00–17:00 CET") and converts them.

import type { Conversion, Settings } from "../shared/types";
import {
  ZONE_ABBREVIATIONS,
  ZONE_NAMES,
  type SourceZone,
  isValidZone,
  sourceOffset,
  wallTime,
  wallToInstant,
  zoneLabel,
  zoneOffset,
} from "./zones";

const ABBRS = Object.keys(ZONE_ABBREVIATIONS)
  .sort((a, b) => b.length - a.length)
  .join("|");

const WEEKDAY = String.raw`(?<wd>(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs?)?|Fri|Sat(?:ur)?|Sun)(?:day)?)\.?`;
const MONTHS = String.raw`Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?`;
const ORD = String.raw`(?:st|nd|rd|th)?`;
const DATE =
  String.raw`(?:(?<mon1>${MONTHS})\.?\s(?<d1>\d{1,2})${ORD}(?:,?\s(?<y1>\d{4}))?` +
  String.raw`|(?<d2>\d{1,2})${ORD}\s(?<mon2>${MONTHS})\.?(?:,?\s(?<y2>\d{4}))?` +
  String.raw`|(?<iy>\d{4})-(?<im>\d{2})-(?<id>\d{2}))`;
const AT = String.raw`(?:,?\s+(?:at\s+|@\s*)?|T)`;

function clock(i: number): string {
  return (
    String.raw`(?:(?<h${i}>\d{1,2})(?::(?<m${i}>[0-5]\d)(?::[0-5]\d(?:\.\d+)?)?)?` +
    String.raw`(?:\s?(?<ap${i}>[AaPp])\.?[Mm]\.?(?![\p{L}\p{N}]))?|(?<w${i}>noon|midnight))`
  );
}

const ZONE =
  String.raw`(?:(?<iso>Z|[+\-−]\d{2}:?\d{2})(?![\p{L}\p{N}])` +
  String.raw`|\s*(?:\(\s*)?(?:` +
  String.raw`(?:UTC|GMT)\s?(?<osign>[+\-−±])\s?(?<oh>\d{1,2})(?::?(?<om>\d{2}))?(?![\p{N}])` +
  String.raw`|(?<abbr>${ABBRS})(?![\p{L}\p{N}+\-−])` +
  String.raw`|(?<name>Pacific|Mountain|Central|Eastern|UK)(?:\s+(?:Standard\s+|Daylight\s+)?Time)?(?![\p{L}])` +
  String.raw`|(?<lname>pacific|mountain|central|eastern)\s+(?:standard\s+|daylight\s+)?time(?![\p{L}])` +
  String.raw`)(?<close>\s*\))?)`;

const TIME_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}_.:/\\])` +
    String.raw`(?:${WEEKDAY}${AT})?(?:${DATE}${AT})?` +
    clock(1) +
    String.raw`(?:\s*(?:-|–|—|to|until|till|and)\s*${clock(2)})?` +
    ZONE,
  "gu",
);

const MONTH_INDEX: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const WEEKDAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Clock {
  hour?: number;
  minute?: number;
  pm?: boolean;
}

function readClock(g: Record<string, string | undefined>, i: number): Clock | null {
  const w = g[`w${i}`];
  if (w) return { hour: w === "noon" ? 12 : 0, minute: 0, pm: undefined };
  const h = g[`h${i}`];
  if (h === undefined) return null;
  const ap = g[`ap${i}`];
  return {
    hour: Number(h),
    minute: g[`m${i}`] === undefined ? undefined : Number(g[`m${i}`]),
    pm: ap === undefined ? undefined : ap === "p" || ap === "P",
  };
}

/** Turns a clock into minutes after midnight, or null when it isn't a valid time. */
function toMinutes(c: Clock, pm: boolean | undefined): number | null {
  const h = c.hour!;
  const m = c.minute ?? 0;
  if (pm === undefined) return h <= 23 ? h * 60 + m : null;
  if (h < 1 || h > 12) return null;
  return ((h % 12) + (pm ? 12 : 0)) * 60 + m;
}

/** Resolves a matched start and optional end clock to minutes after midnight. */
function resolveClocks(start: Clock, end: Clock | null): [number, number | null] | null {
  if (!end) {
    // A lone hour needs am/pm: "5 PST" is too likely to be something else.
    if (start.minute === undefined && start.pm === undefined) return null;
    const s = toMinutes(start, start.pm);
    return s === null ? null : [s, null];
  }
  if (end.minute === undefined && end.pm === undefined) return null;
  let s: number | null;
  if (start.pm === undefined && end.pm !== undefined && start.hour! <= 12) {
    // "3-5pm" shares the end's meridiem; "11-1pm" flips the start to am.
    const e = toMinutes(end, end.pm);
    s = toMinutes(start, end.pm);
    if (s !== null && e !== null && s > e) s = toMinutes(start, !end.pm);
  } else {
    if (start.minute === undefined && start.pm === undefined) return null;
    s = toMinutes(start, start.pm);
  }
  const endPm = end.pm ?? (start.pm !== undefined && end.hour! <= 12 ? start.pm : undefined);
  const e = toMinutes(end, endPm);
  if (s === null || e === null) return null;
  return [s, e];
}

function readZone(g: Record<string, string | undefined>): SourceZone | null {
  if (g.iso) {
    if (g.iso === "Z") return { offset: 0 };
    const sign = g.iso[0] === "+" ? 1 : -1;
    const digits = g.iso.slice(1).replace(":", "");
    return { offset: sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2))) };
  }
  if (g.oh !== undefined) {
    if (g.osign === "±") return { offset: 0 };
    const h = Number(g.oh);
    const m = g.om === undefined ? 0 : Number(g.om);
    if (h > 14 || m > 59) return null;
    return { offset: (g.osign === "+" ? 1 : -1) * (h * 60 + m) };
  }
  if (g.abbr) return ZONE_ABBREVIATIONS[g.abbr] ?? null;
  const name = (g.name ?? g.lname)?.toLowerCase();
  return name ? ZONE_NAMES[name] ?? null : null;
}

interface SourceDate {
  year: number;
  month: number;
  day: number;
  /** "date" prints weekday, day and month; "weekday" prints the weekday; "none" marks day shifts. */
  shown: "date" | "weekday" | "none";
}

function todayIn(zone: SourceZone, now: number): { year: number; month: number; day: number; weekday: number } {
  if ("iana" in zone) return wallTime(now, zone.iana);
  const d = new Date(now + zone.offset * 60000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

function readDate(g: Record<string, string | undefined>, zone: SourceZone, now: number): SourceDate | null {
  const today = todayIn(zone, now);
  let month: number | undefined;
  let day: number | undefined;
  let year: number | undefined;
  if (g.iy) {
    year = Number(g.iy);
    month = Number(g.im);
    day = Number(g.id);
  } else if (g.mon1 || g.mon2) {
    month = MONTH_INDEX[(g.mon1 ?? g.mon2)!.slice(0, 3).toLowerCase()];
    day = Number(g.d1 ?? g.d2);
    const y = g.y1 ?? g.y2;
    if (y) year = Number(y);
  }
  if (month !== undefined && day !== undefined) {
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    if (year === undefined) {
      // Without a year, take the occurrence closest to now.
      let best = today.year;
      let bestGap = Infinity;
      for (const y of [today.year - 1, today.year, today.year + 1]) {
        const gap = Math.abs(Date.UTC(y, month - 1, day) - now);
        if (gap < bestGap) {
          bestGap = gap;
          best = y;
        }
      }
      year = best;
    }
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCMonth() !== month - 1) return null;
    return { year, month, day, shown: "date" };
  }
  if (g.wd) {
    // The next such weekday, counting today.
    const target = WEEKDAY_INDEX[g.wd.slice(0, 3).toLowerCase()]!;
    const ahead = (target - today.weekday + 7) % 7;
    const d = new Date(Date.UTC(today.year, today.month - 1, today.day + ahead));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), shown: "weekday" };
  }
  return { ...today, shown: "none" };
}

function formatClock(hour: number, minute: number, use12Hour: boolean): string {
  const mm = String(minute).padStart(2, "0");
  if (!use12Hour) return `${String(hour).padStart(2, "0")}:${mm}`;
  return `${hour % 12 || 12}:${mm} ${hour < 12 ? "AM" : "PM"}`;
}

function formatIn(
  zone: string,
  startMs: number,
  endMs: number | null,
  date: SourceDate,
  use12Hour: boolean,
): string {
  const s = wallTime(startMs, zone);
  let text = formatClock(s.hour, s.minute, use12Hour);
  if (endMs !== null) {
    const e = wallTime(endMs, zone);
    text += `–${formatClock(e.hour, e.minute, use12Hour)}`;
  }
  text += ` ${zoneLabel(zone, startMs)}`;
  if (date.shown === "date") return `${WEEKDAY_SHORT[s.weekday]} ${s.day} ${MONTH_SHORT[s.month - 1]}, ${text}`;
  if (date.shown === "weekday") return `${WEEKDAY_SHORT[s.weekday]} ${text}`;
  const shift = Math.round(
    (Date.UTC(s.year, s.month - 1, s.day) - Date.UTC(date.year, date.month - 1, date.day)) / 86400000,
  );
  return shift === 0 ? text : `${text} (${shift > 0 ? "+" : "−"}${Math.abs(shift)}d)`;
}

export function findTimes(text: string, settings: Settings, now: number, out: Conversion[]): void {
  const zones = settings.timeZones.filter(isValidZone).slice(0, 5);
  if (zones.length === 0) return;
  TIME_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TIME_RE.exec(text))) {
    const g = m.groups!;
    const zone = readZone(g);
    const start = readClock(g, 1);
    const end = readClock(g, 2);
    const minutes = zone && start ? resolveClocks(start, end) : null;
    const date = zone && minutes ? readDate(g, zone, now) : null;
    if (!zone || !minutes || !date) {
      // The optional date prefix may have hidden a valid time further on.
      TIME_RE.lastIndex = m.index + 1;
      continue;
    }
    const matchEnd = m.index + m[0].length;
    const startMs = wallToInstant(zone, date.year, date.month, date.day, Math.floor(minutes[0] / 60), minutes[0] % 60);
    let endMs: number | null = null;
    if (minutes[1] !== null) {
      const dayOffset = minutes[1] < minutes[0] ? 1 : 0; // "22:00–02:00" ends the next day
      endMs = wallToInstant(
        zone,
        date.year,
        date.month,
        date.day + dayOffset,
        Math.floor(minutes[1] / 60),
        minutes[1] % 60,
      );
    }
    if (sourceOffset(zone, startMs) === zoneOffset(zones[0]!, startMs)) continue;
    const [first, ...rest] = zones.map((z) => formatIn(z, startMs, endMs, date, settings.use12Hour));
    out.push({
      start: m.index,
      end: matchEnd,
      kind: "time",
      original: text.slice(m.index, matchEnd),
      converted: first!,
      alternates: rest,
    });
  }
}

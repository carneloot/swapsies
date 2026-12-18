import type { Conversion, Settings } from "../shared/types";
import { findTimes } from "./time";
import { findUnits } from "./units";

const HAS_DIGIT = /\d/;

/**
 * Finds every time and measurement in `text` that the settings ask to convert.
 * Pure and synchronous: no DOM, no chrome APIs. `now` fixes the date used for
 * time zone offsets (DST) and for dates written without a year, so tests can pin it.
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

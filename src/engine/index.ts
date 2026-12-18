import type { Conversion, Settings } from "../shared/types";

/**
 * Finds every time and measurement in `text` that the settings ask to convert.
 * Pure and synchronous: no DOM, no chrome APIs. `now` fixes the date used for
 * time zone offsets (DST), so tests can pin it.
 *
 * Owned by the conversion engine thread. This stub finds nothing.
 */
export function findConversions(text: string, settings: Settings, now: Date = new Date()): Conversion[] {
  void text;
  void settings;
  void now;
  return [];
}

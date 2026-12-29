// Shared contract between the engine, the content script, and the settings UI.
// The integrator owns this file; propose changes instead of editing it in a part branch.
// Plain types only: the content script imports this, and it must not pull in `effect`.

export type Kind = "time" | "distance" | "speed" | "temperature" | "weight" | "volume";

export type UnitKind = Exclude<Kind, "time">;

/**
 * Target unit per kind of measurement. "off" disables that kind. Values in the other system
 * convert to the target, in either direction: with "mi", kilometres become miles.
 */
export interface UnitTargets {
  distance: "off" | "km" | "m" | "mi" | "ft";
  speed: "off" | "km/h" | "m/s" | "mph";
  temperature: "off" | "°C" | "°F";
  weight: "off" | "kg" | "lb";
  volume: "off" | "L" | "mL" | "gal" | "fl oz";
}

export type Style = "flip" | "brackets" | "sticker";

export type Animation = "none" | "fade" | "roll" | "scramble" | "squish" | "board";

export interface Settings {
  /** IANA zone names, in the user's chosen order. At most 5. Empty disables time conversion. */
  timeZones: readonly string[];
  /** Show converted times as 12-hour clock ("3:30 PM") instead of 24-hour ("15:30"). */
  use12Hour: boolean;
  units: UnitTargets;
  style: Style;
  animation: Animation;
  /** Read the text in a paused YouTube video and show its conversions over the frame. Off by default: it loads a 9 MB recognizer. */
  videoText: boolean;
  /** Hostnames where the extension does nothing. A hostname also matches its subdomains. */
  skipSites: readonly string[];
}

/** One match found by the engine in a plain text string. */
export interface Conversion {
  /** UTF-16 offsets into the input text: text.slice(start, end) === original. */
  start: number;
  end: number;
  kind: Kind;
  /** The exact matched source text. */
  original: string;
  /** Display text for the first target (first time zone, or the target unit). */
  converted: string;
  /** Display text for the other time zones, in settings order. Empty for units. */
  alternates: string[];
}

// Effect Schema for the stored settings. Only the settings page and toolbar menu import this;
// the content script and engine stay free of `effect` to keep the per-page script small.
import { Schema } from "effect";
import { MAX_TIME_ZONES } from "./settings";
import type { Settings } from "./types";

export const SettingsSchema = Schema.Struct({
  timeZones: Schema.Array(Schema.String).check(Schema.isMaxLength(MAX_TIME_ZONES)),
  use12Hour: Schema.Boolean,
  units: Schema.Struct({
    distance: Schema.Literals(["off", "km", "m", "mi", "ft"]),
    speed: Schema.Literals(["off", "km/h", "m/s", "mph"]),
    temperature: Schema.Literals(["off", "°C", "°F"]),
    weight: Schema.Literals(["off", "kg", "lb"]),
    volume: Schema.Literals(["off", "L", "mL", "gal", "fl oz"]),
  }),
  style: Schema.Literals(["flip", "brackets", "sticker"]),
  animation: Schema.Literals(["none", "fade", "roll", "scramble", "squish", "board"]),
  videoText: Schema.Boolean,
  skipSites: Schema.Array(Schema.String),
});

// Fails to compile if the schema and the plain Settings type drift apart.
const _sameShape: [Settings, typeof SettingsSchema.Type] = [
  {} as typeof SettingsSchema.Type,
  {} as Settings,
];
void _sameShape;

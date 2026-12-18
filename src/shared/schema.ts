// Effect Schema for the stored settings. Only the settings page and toolbar menu import this;
// the content script and engine stay free of `effect` to keep the per-page script small.
import { Schema } from "effect";
import { MAX_TIME_ZONES } from "./settings";
import type { Settings } from "./types";

export const SettingsSchema = Schema.Struct({
  timeZones: Schema.Array(Schema.String).check(Schema.isMaxLength(MAX_TIME_ZONES)),
  use12Hour: Schema.Boolean,
  units: Schema.Struct({
    distance: Schema.Literals(["off", "km", "m"]),
    speed: Schema.Literals(["off", "km/h", "m/s"]),
    temperature: Schema.Literals(["off", "°C"]),
    weight: Schema.Literals(["off", "kg"]),
    volume: Schema.Literals(["off", "L", "mL"]),
  }),
  style: Schema.Literals(["flip", "brackets", "sticker"]),
  animation: Schema.Literals(["none", "fade", "roll", "scramble", "squish", "board"]),
  skipSites: Schema.Array(Schema.String),
});

// Fails to compile if the schema and the plain Settings type drift apart.
const _sameShape: [Settings, typeof SettingsSchema.Type] = [
  {} as typeof SettingsSchema.Type,
  {} as Settings,
];
void _sameShape;

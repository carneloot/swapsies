import { describe, expect, it } from "vitest";
import { Schema } from "effect";
import { SettingsSchema } from "../src/shared/schema";
import { DEFAULT_SETTINGS, isSiteSkipped, withDefaults } from "../src/shared/settings";

describe("SettingsSchema", () => {
  const isValid = Schema.is(SettingsSchema);

  it("accepts the defaults and rejects values the UI cannot show", () => {
    expect(isValid(DEFAULT_SETTINGS)).toBe(true);
    expect(isValid({ ...DEFAULT_SETTINGS, animation: "spin" })).toBe(false);
    expect(isValid({ ...DEFAULT_SETTINGS, units: { ...DEFAULT_SETTINGS.units, speed: "knots" } })).toBe(false);
    expect(isValid({ ...DEFAULT_SETTINGS, timeZones: ["UTC", "UTC", "UTC", "UTC", "UTC", "UTC"] })).toBe(false);
  });
});

describe("withDefaults", () => {
  it("keeps stored choices and fills new fields", () => {
    const s = withDefaults({ animation: "roll", units: { distance: "off" } } as never);
    expect(s.animation).toBe("roll");
    expect(s.units.distance).toBe("off");
    expect(s.units.speed).toBe(DEFAULT_SETTINGS.units.speed);
    expect(s.style).toBe("flip");
  });

  it("caps time zones at five", () => {
    const zones = ["UTC", "Asia/Tokyo", "Europe/Paris", "America/New_York", "Asia/Kolkata", "Australia/Sydney"];
    expect(withDefaults({ timeZones: zones }).timeZones).toEqual(zones.slice(0, 5));
  });
});

describe("isSiteSkipped", () => {
  it("matches the site and its subdomains, not lookalikes", () => {
    expect(isSiteSkipped("github.com", ["github.com"])).toBe(true);
    expect(isSiteSkipped("gist.github.com", ["github.com"])).toBe(true);
    expect(isSiteSkipped("www.github.com", ["https://GitHub.com/x"])).toBe(true);
    expect(isSiteSkipped("notgithub.com", ["github.com"])).toBe(false);
  });
});

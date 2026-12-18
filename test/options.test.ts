import { describe, expect, it } from "vitest";
import { SettingsSchema } from "../src/shared/schema";
import type { UnitKind } from "../src/shared/types";
import { UNIT_SAMPLES, sampleOriginal } from "../src/options/preview";
import { parseSite, zoneName } from "../src/options/model";
import { setSiteEnabled, skippedBy } from "../src/popup/site-toggle";

describe("parseSite", () => {
  it("turns a pasted URL into a bare host", () => {
    expect(parseSite("https://www.Example.com/path?q=1", [])).toEqual({ ok: true, host: "example.com" });
  });

  it("rejects text that is not a host", () => {
    expect(parseSite("not a site", [])).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a subdomain that a parent entry already skips", () => {
    expect(parseSite("gist.github.com", ["github.com"])).toEqual({ ok: false, reason: "covered", by: "github.com" });
    expect(parseSite("github.com", ["gist.github.com"])).toEqual({ ok: true, host: "github.com" });
  });
});

describe("unit choices", () => {
  it("offers exactly the stored unit targets, each with a preview sample", () => {
    for (const [kind, schema] of Object.entries(SettingsSchema.fields.units.fields)) {
      expect(["off", ...Object.keys(UNIT_SAMPLES[kind as UnitKind].to)]).toEqual(schema.literals);
    }
  });

  it("previews an imperial target converting a metric original", () => {
    expect(sampleOriginal("distance", "km")).toBe("655 miles");
    expect(sampleOriginal("distance", "mi")).toBe("1,054 km");
    expect(sampleOriginal("volume", "fl oz")).toBe("53 L");
  });
});

describe("zoneName", () => {
  it("shows the city without region or underscores", () => {
    expect(zoneName("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
    expect(zoneName("UTC")).toBe("UTC");
  });
});

describe("toolbar site switch", () => {
  it("turning off adds the host once", () => {
    const off = setSiteEnabled(["github.com"], "news.ycombinator.com", false);
    expect(off).toEqual(["github.com", "news.ycombinator.com"]);
    expect(setSiteEnabled(off, "news.ycombinator.com", false)).toEqual(off);
  });

  it("turning on removes a parent domain that skips the host, and leaves others", () => {
    const sites = ["docs.google.com", "github.com"];
    expect(skippedBy("gist.github.com", sites)).toBe("github.com");
    expect(setSiteEnabled(sites, "gist.github.com", true)).toEqual(["docs.google.com"]);
  });

  it("turning on a parent keeps a skipped subdomain", () => {
    expect(setSiteEnabled(["docs.google.com"], "google.com", true)).toEqual(["docs.google.com"]);
  });
});

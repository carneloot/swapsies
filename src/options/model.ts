import { isSiteSkipped, normalizeHost } from "../shared/settings";

/** Zones offered first in the picker, after the browser's own zone. */
export const SUGGESTED_ZONES = [
  "Europe/Amsterdam",
  "Asia/Tokyo",
  "America/New_York",
  "Europe/London",
  "America/Sao_Paulo",
  "Asia/Kolkata",
  "Australia/Sydney",
  "UTC",
];

/** "America/Sao_Paulo" -> "Sao Paulo", "UTC" -> "UTC". */
export function zoneName(zone: string): string {
  return zone.slice(zone.lastIndexOf("/") + 1).replace(/_/g, " ");
}

export type SiteInput =
  | { ok: true; host: string }
  | { ok: false; reason: "invalid" }
  | { ok: false; reason: "covered"; by: string };

/** Turns what the user typed into a hostname to skip, or says why it can't be added. */
export function parseSite(input: string, skipSites: readonly string[]): SiteInput {
  const host = normalizeHost(input);
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host)) return { ok: false, reason: "invalid" };
  const by = skipSites.find((site) => isSiteSkipped(host, [site]));
  if (by) return { ok: false, reason: "covered", by: normalizeHost(by) };
  return { ok: true, host };
}

import { isSiteSkipped, normalizeHost } from "../shared/settings";

/** The skip-list entry that turns this host off, if any. */
export function skippedBy(host: string, skipSites: readonly string[]): string | undefined {
  return skipSites.find((site) => isSiteSkipped(host, [site]));
}

/**
 * Returns the skip list with the host turned on or off.
 * Turning on removes every entry that covers the host, including a parent domain,
 * because otherwise the switch would stay off.
 */
export function setSiteEnabled(skipSites: readonly string[], host: string, enabled: boolean): readonly string[] {
  if (enabled) return skipSites.filter((site) => !isSiteSkipped(host, [site]));
  if (skippedBy(host, skipSites)) return skipSites;
  return [...skipSites, normalizeHost(host)];
}

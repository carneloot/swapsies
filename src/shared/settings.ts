import type { Settings } from "./types";

export const STORAGE_KEY = "settings";
export const MAX_TIME_ZONES = 5;

const browserTime = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions();

/** Starts from the browser's own time zone and clock style; the user adds more zones in settings. */
export const DEFAULT_SETTINGS: Settings = {
  timeZones: [browserTime.timeZone],
  use12Hour: browserTime.hourCycle === "h12" || browserTime.hourCycle === "h11",
  units: {
    distance: "km",
    speed: "km/h",
    temperature: "°C",
    weight: "kg",
    volume: "L",
  },
  style: "flip",
  animation: "scramble",
  videoText: false,
  skipSites: ["docs.google.com", "github.com"],
};

/** Fills missing fields from the defaults, so older or partial stored values still work. */
export function withDefaults(stored: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    units: { ...DEFAULT_SETTINGS.units, ...stored?.units },
    timeZones: (stored?.timeZones ?? DEFAULT_SETTINGS.timeZones).slice(0, MAX_TIME_ZONES),
  };
}

export async function loadSettings(): Promise<Settings> {
  const data = await chrome.storage.sync.get(STORAGE_KEY);
  return withDefaults(data[STORAGE_KEY]);
}

/** Merges a change into the stored settings and saves the whole object. */
export async function saveSettings(change: Partial<Settings>): Promise<Settings> {
  const next = withDefaults({ ...(await loadSettings()), ...change });
  await chrome.storage.sync.set({ [STORAGE_KEY]: next });
  return next;
}

/** Calls back with the full settings whenever any page of the extension saves them. */
export function watchSettings(callback: (settings: Settings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "sync" && STORAGE_KEY in changes) callback(withDefaults(changes[STORAGE_KEY].newValue));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

/** Normalizes user input such as "https://www.Example.com/path" to "example.com". */
export function normalizeHost(input: string): string {
  let host = input.trim().toLowerCase();
  try {
    host = new URL(host.includes("://") ? host : `https://${host}`).hostname;
  } catch {
    // Keep the trimmed text; the caller decides whether it is usable.
  }
  return host.replace(/^www\./, "");
}

/** True when the hostname is a skipped site or a subdomain of one. */
export function isSiteSkipped(hostname: string, skipSites: readonly string[]): boolean {
  const host = normalizeHost(hostname);
  return skipSites.some((site) => {
    const skip = normalizeHost(site);
    return host === skip || host.endsWith(`.${skip}`);
  });
}

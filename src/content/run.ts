import type { Settings } from "../shared/types";
import { Scanner, type Find } from "./scanner";

export interface Deps {
  root: HTMLElement;
  hostname: string;
  loadSettings: () => Promise<Settings>;
  watchSettings: (callback: (settings: Settings) => void) => () => void;
  find: Find;
  isSiteSkipped: (hostname: string, skipSites: readonly string[]) => boolean;
}

/** What changes the converted text or its look. Animation and other sites' skip entries do not. */
const renderKey = (s: Settings) => JSON.stringify([s.timeZones, s.use12Hour, s.units, s.style]);

/**
 * Starts Swapsies on the page and follows settings changes live: a changed style, unit or
 * zone re-renders, skipping the site restores the page, and un-skipping scans again.
 */
export async function runSwapsies(deps: Deps): Promise<{ scanner: () => Scanner | null }> {
  let scanner: Scanner | null = null;
  let current: Settings | null = null;

  const apply = (next: Settings) => {
    const prev = current;
    current = next;
    if (deps.isSiteSkipped(deps.hostname, next.skipSites)) {
      scanner?.stop();
      scanner = null;
      return;
    }
    if (scanner && prev && renderKey(prev) === renderKey(next)) return scanner.setAnimation(next.animation);
    scanner?.stop();
    scanner = new Scanner(deps.root, next, deps.find);
    scanner.start();
  };

  apply(await deps.loadSettings());
  deps.watchSettings(apply);
  return { scanner: () => scanner };
}

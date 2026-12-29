import type { Settings } from "../shared/types";
import { Scanner, type Find } from "./scanner";
import { watchVideoFrames, type ReadFrame } from "./video";

export interface Deps {
  root: HTMLElement;
  hostname: string;
  loadSettings: () => Promise<Settings>;
  watchSettings: (callback: (settings: Settings) => void) => () => void;
  find: Find;
  /** Reads text in paused YouTube frames when the videoText setting is on. Without it, videos are left alone. */
  readFrame?: ReadFrame;
  isSiteSkipped: (hostname: string, skipSites: readonly string[]) => boolean;
  /** Tells the background worker how many values are converted and whether the site is off, for the toolbar badge and icon. */
  report: (count: number, off: boolean) => void;
}

/**
 * True when the page asks Swapsies to stay off with `<meta name="swapsies" content="off">`, as the
 * landing page does for its own demo. Unlike the skip list, the toolbar switch can't override it.
 */
export const pageOptsOut = (doc: Document): boolean => doc.querySelector('meta[name="swapsies" i]')?.getAttribute("content")?.trim().toLowerCase() === "off";

/** Counts reach the badge at most this often, so a page converting in many batches sends few messages. */
export const REPORT_MS = 250;

/** What changes the converted text or its look. Animation and other sites' skip entries do not. */
const renderKey = (s: Settings) => JSON.stringify([s.timeZones, s.use12Hour, s.units, s.style]);

/**
 * Starts Swapsies on the page and follows settings changes live: a changed style, unit or
 * zone re-renders, skipping the site restores the page, and un-skipping scans again.
 */
export async function runSwapsies(deps: Deps): Promise<{ scanner: () => Scanner | null; resend: () => void }> {
  let scanner: Scanner | null = null;
  let stopVideo: (() => void) | null = null;
  let current: Settings | null = null;
  let off = false;
  // Chrome starts each page with no badge and the colour icon, so a page that is on with nothing converted never sends a message.
  let sent = { count: 0, off: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const countChanged = () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      const count = scanner?.count ?? 0;
      if (count === sent.count && off === sent.off) return;
      sent = { count, off };
      deps.report(count, off);
    }, REPORT_MS);
  };

  const apply = (next: Settings) => {
    const prev = current;
    current = next;
    off = deps.isSiteSkipped(deps.hostname, next.skipSites);
    if (off) {
      scanner?.stop();
      scanner = null;
      stopVideo?.();
      stopVideo = null;
      return countChanged();
    }
    if (!next.videoText || !deps.readFrame) {
      stopVideo?.();
      stopVideo = null;
    } else stopVideo ??= watchVideoFrames(deps.root.ownerDocument, deps.find, deps.readFrame);
    if (scanner && prev && renderKey(prev) === renderKey(next)) return scanner.setAnimation(next.animation);
    scanner?.stop();
    scanner = new Scanner(deps.root, next, deps.find, countChanged);
    scanner.start();
    countChanged();
  };

  apply(await deps.loadSettings());
  deps.watchSettings(apply);
  return {
    scanner: () => scanner,
    // Chrome clears the badge and icon when the tab shows this page again, as after back/forward.
    resend: () => {
      sent = { count: 0, off: false };
      countChanged();
    },
  };
}

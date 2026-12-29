import type { Animation, Conversion, Settings } from "../shared/types";
import { effectiveAnimation, play, STAGGER_CAP, STAGGER_MS } from "./animate";
import { closePops, itemOf, OWN, renderText, step, togglePop, unrender as unrenderRecord, type Item, type Rendered } from "./render";

/** Converts a batch of texts; `results[i]` belongs to `texts[i]`. The engine runs in the background worker. */
export type Find = (texts: readonly string[]) => Promise<Conversion[][]>;

/** Ancestors whose text is never converted. */
const SKIP = [
  "script", "style", "noscript", "template", "textarea", "input", "select", "option",
  "code", "pre", "kbd", "samp", "svg", "math", "iframe", "canvas",
  "[contenteditable]:not([contenteditable='false'])", `.${OWN}`, `.${OWN}-vt`,
].join(",");

/** Cheap check before the engine sees a text node: every time and measurement has a digit. */
const CANDIDATE = /\d/;

/** Conversions are inserted this far outside the viewport, so nothing shifts once it is on screen. */
const ROOT_MARGIN = "300px 0px";

/** Text nodes per request and per render. One batch means one layout, so it stays small on huge pages. */
const BATCH = 80;

/** A new burst of conversions restarts the stagger when this long has passed since the last one. */
const STAGGER_RESET_MS = 400;

function isSkipped(el: Element): boolean {
  return (el as HTMLElement).isContentEditable === true || el.closest(SKIP) !== null;
}

type Deadline = { timeRemaining(): number; didTimeout?: boolean };
const idle: (cb: (d: Deadline) => void) => number =
  typeof requestIdleCallback === "function"
    ? (cb) => requestIdleCallback(cb, { timeout: 1000 })
    : (cb) => setTimeout(() => cb({ timeRemaining: () => 8 }), 1) as unknown as number;
const cancelIdle: (id: number) => void =
  typeof cancelIdleCallback === "function" ? cancelIdleCallback : (id) => clearTimeout(id);

/**
 * Finds times and measurements in the page and renders them in the chosen style.
 *
 * Text is found in idle time, converted only once its element comes near the viewport,
 * and added content is checked on its own. Each converted range becomes a Swapsies
 * element; everything else on the page is left untouched, and `stop()` restores it.
 */
export class Scanner {
  private settings: Settings;
  private readonly records = new Map<Text, Rendered>();
  /** Elements waiting to come near the viewport, with their candidate text nodes. */
  private readonly watched = new Map<Element, Set<Text>>();
  /** Elements near the viewport, waiting for idle time. They move back if they scroll away first. */
  private readonly near = new Map<Element, Set<Text>>();
  private walkers: TreeWalker[] = [];
  private idleId: number | null = null;
  private io: IntersectionObserver | null = null;
  private mo: MutationObserver | null = null;
  private staggerIndex = 0;
  private lastBurst = 0;
  private running = false;
  /** A batch is waiting for the worker; the next one starts when it returns. */
  private inFlight = false;
  /** Bumped by stop(), so a reply for an earlier run is ignored. */
  private generation = 0;

  constructor(
    private readonly root: HTMLElement,
    settings: Settings,
    private readonly find: Find,
    /** Called when `count` may have changed. Cheap: it can run once per batch or mutation. */
    private readonly onCount: () => void = () => {},
  ) {
    this.settings = settings;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    if (typeof IntersectionObserver === "function") {
      this.io = new IntersectionObserver((entries) => this.onIntersect(entries), { rootMargin: ROOT_MARGIN });
    }
    this.mo = new MutationObserver((records) => this.onMutations(records));
    this.mo.observe(this.root, { childList: true, subtree: true, characterData: true });
    this.root.ownerDocument.addEventListener("click", this.onClick, true);
    this.root.ownerDocument.addEventListener("keydown", this.onKey, true);
    this.enqueueRoot(this.root);
  }

  /** Stops watching and puts every original text back. */
  stop(): void {
    if (!this.running) return;
    this.detach();
    for (const record of this.records.values()) this.unrender(record, true);
    this.records.clear();
  }

  /** Stops watching and leaves the page as it is. */
  private detach(): void {
    this.running = false;
    this.generation++;
    this.io?.disconnect();
    this.mo?.disconnect();
    this.io = this.mo = null;
    if (this.idleId !== null) cancelIdle(this.idleId);
    this.idleId = null;
    this.root.ownerDocument.removeEventListener("click", this.onClick, true);
    this.root.ownerDocument.removeEventListener("keydown", this.onKey, true);
    this.watched.clear();
    this.near.clear();
    this.walkers = [];
  }

  /** Applies a new animation to future taps. Other setting changes need a new scan. */
  setAnimation(animation: Animation): void {
    this.settings = { ...this.settings, animation };
  }

  /** Number of values currently converted on the page. Text the page removed along with its element no longer counts. */
  get count(): number {
    let n = 0;
    for (const r of this.records.values()) if (r.node.isConnected) n += r.items.length;
    return n;
  }

  private schedule(): void {
    if (this.idleId === null && this.running && !this.inFlight) this.idleId = idle((d) => this.work(d));
  }

  private enqueueRoot(node: Node): void {
    const parent = node instanceof Element ? node : node.parentElement;
    if (!parent || isSkipped(parent)) return;
    if (node instanceof Text) return this.consider(node);
    const doc = this.root.ownerDocument;
    this.walkers.push(
      doc.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => {
          if (n.nodeType === Node.ELEMENT_NODE) return isSkipped(n as Element) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
          return CANDIDATE.test((n as Text).data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        },
      }),
    );
    this.schedule();
  }

  /** Watches a candidate text node's element until it comes near the viewport. */
  private consider(text: Text): void {
    const parent = text.parentElement;
    if (!parent || !CANDIDATE.test(text.data) || this.records.has(text)) return;
    const waiting = this.near.get(parent);
    if (waiting) return void waiting.add(text);
    if (!this.io) {
      this.near.set(parent, new Set([text]));
      return this.schedule();
    }
    let set = this.watched.get(parent);
    if (!set) {
      this.watched.set(parent, (set = new Set()));
      this.io.observe(parent);
    }
    set.add(text);
  }

  private onIntersect(entries: IntersectionObserverEntry[]): void {
    for (const { target, isIntersecting } of entries) {
      const [from, to] = isIntersecting ? [this.watched, this.near] : [this.near, this.watched];
      const set = from.get(target);
      if (!set) continue;
      from.delete(target);
      to.set(target, set);
    }
    if (this.near.size) this.schedule();
  }

  private onMutations(mutations: MutationRecord[]): void {
    for (const m of mutations) {
      if (m.type === "characterData") {
        const text = m.target as Text;
        const record = this.records.get(text);
        if (record) {
          // The page rewrote a value we split; drop our copy and convert the new text.
          this.unrender(record, false);
          this.records.delete(text);
          this.onCount();
        }
        if (text.parentElement && !isSkipped(text.parentElement)) this.consider(text);
        continue;
      }
      for (const node of m.removedNodes) {
        const record = node instanceof Text ? this.records.get(node) : undefined;
        if (record) {
          this.unrender(record, false);
          this.records.delete(node as Text);
        }
      }
      if (m.removedNodes.length) this.onCount();
      for (const node of m.addedNodes) {
        if (node instanceof Element || node instanceof Text) this.enqueueRoot(node);
      }
    }
  }

  /** Gathers text near the viewport in idle time and sends it to the engine as one batch. */
  private work(deadline: Deadline): void {
    this.idleId = null;
    if (!this.running || this.inFlight) return;
    if (this.mo) this.onMutations(this.mo.takeRecords());
    const batch: Text[] = [];
    // When the browser is never idle, the callback times out with no time left; still make progress.
    let steps = deadline.didTimeout ? 200 : 0;
    while (batch.length < BATCH && (deadline.timeRemaining() > 1 || steps-- > 0)) {
      const nearest = this.near.entries().next();
      if (!nearest.done) {
        const [element, texts] = nearest.value;
        this.near.delete(element);
        this.io?.unobserve(element);
        for (const text of texts) if (this.eligible(text)) batch.push(text);
        continue;
      }
      const walker = this.walkers[0];
      if (!walker) break;
      const next = walker.nextNode();
      if (next) this.consider(next as Text);
      else this.walkers.shift();
    }
    if (!batch.length) {
      if (this.near.size || this.walkers.length) this.schedule();
      return;
    }
    const sent = batch.map((t) => t.data);
    const generation = this.generation;
    this.inFlight = true;
    this.find(sent).then(
      (results) => {
        this.inFlight = false;
        if (generation !== this.generation) return;
        this.apply(batch, sent, results);
        this.schedule();
      },
      () => {
        this.inFlight = false;
        // The worker is gone, usually because the extension was reloaded or removed. Keep what is shown.
        if (generation === this.generation) this.detach();
      },
    );
  }

  private eligible(text: Text): boolean {
    const parent = text.parentElement;
    return text.isConnected && !this.records.has(text) && !!parent && CANDIDATE.test(text.data) && !isSkipped(parent);
  }

  /** Renders a batch the worker returned, skipping nodes the page removed or changed meanwhile. */
  private apply(batch: Text[], sent: string[], results: Conversion[][]): void {
    if (this.mo) this.onMutations(this.mo.takeRecords());
    const animate = effectiveAnimation(this.settings.animation) !== "none";
    // Flip starts on the original and animates to the conversion; animateIn sets values off screen directly.
    const showOriginalFirst = animate && this.settings.style === "flip";
    const added: Item[] = [];
    batch.forEach((text, i) => {
      const conversions = results[i];
      if (!conversions?.length || text.data !== sent[i] || !this.eligible(text)) return;
      const record = renderText(text, conversions, this.settings.style, showOriginalFirst);
      if (!record) return;
      this.records.set(text, record);
      added.push(...record.items);
    });
    // Ignore the mutations our own edits produced.
    this.mo?.takeRecords();
    if (!added.length) return;
    this.onCount();
    this.animateIn(added);
  }

  /** Plays the entrance for values on screen, staggered. Values off screen just show the result. */
  private animateIn(items: Item[]): void {
    const animation = effectiveAnimation(this.settings.animation);
    // Nothing moves, and Flip already shows the conversion: skip the layout that measuring costs.
    if (animation === "none") return;
    const flip = this.settings.style === "flip";
    const height = this.root.ownerDocument.defaultView?.innerHeight ?? 0;
    // Read every position after all writes, so layout runs once.
    const visible = items.map((item) => {
      const r = item.wrapper.getBoundingClientRect();
      return r.bottom > 0 && r.top < height && r.width > 0;
    });
    const now = performance.now();
    if (now - this.lastBurst > STAGGER_RESET_MS) this.staggerIndex = 0;
    this.lastBurst = now;
    items.forEach((item, i) => {
      const target = flip ? item.states[1] : item.face.textContent ?? "";
      if (!visible[i]) {
        if (flip) {
          item.state = 1;
          item.face.textContent = target;
          item.wrapper.classList.add(`${OWN}-converted`);
        }
        return;
      }
      const delay = Math.min(this.staggerIndex++, STAGGER_CAP) * STAGGER_MS;
      if (flip) item.state = 1;
      play(item.face, target, animation, {
        out: flip,
        delay,
        onSwap: () => item.wrapper.classList.add(`${OWN}-converted`),
      });
    });
  }

  private unrender(record: Rendered, restoreText: boolean): void {
    // Our removals would otherwise come back as mutations of the page.
    unrenderRecord(record, restoreText);
    this.mo?.takeRecords();
  }

  private readonly onClick = (e: MouseEvent): void => {
    const target = e.target instanceof Element ? e.target : null;
    const flip = target?.closest<HTMLElement>(`.${OWN}-flip[role='button']`);
    const chip = target?.closest<HTMLElement>(`.${OWN}-chip[role='button']`);
    if (!flip && !chip) return closePops();
    // A drag that selected text is not a tap.
    if (!target?.ownerDocument.getSelection()?.isCollapsed) return;
    e.preventDefault();
    e.stopPropagation();
    if (chip) return togglePop(chip);
    const item = itemOf(flip!);
    if (item) step(item, this.settings.animation);
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") return closePops();
    if (e.key !== "Enter" && e.key !== " ") return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (!target?.matches(`.${OWN}-flip[role='button'], .${OWN}-chip[role='button']`)) return;
    e.preventDefault();
    if (target.classList.contains(`${OWN}-chip`)) return togglePop(target);
    const item = itemOf(target);
    if (item) step(item, this.settings.animation);
  };
}

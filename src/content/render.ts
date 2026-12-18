import type { Animation, Conversion, Kind, Style } from "../shared/types";
import { play, stop } from "./animate";

/** Marks every element Swapsies adds, so scanning and mutation handling can skip them. */
export const OWN = "swapsies";

/**
 * A page text node that Swapsies split. The node keeps its identity and holds the text
 * before the first match; `parts` are the wrappers and plain text nodes added after it.
 */
export interface Rendered {
  node: Text;
  text: string;
  parts: Node[];
  items: Item[];
}

/** One converted value on the page. */
export interface Item {
  wrapper: HTMLElement;
  /** The element whose text changes and animates. */
  face: HTMLElement;
  conversion: Conversion;
  /** Flip only: index into `states`. 0 is the original. */
  state: number;
  /** Flip only: original, converted, then each alternate. */
  states: string[];
}

const items = new WeakMap<HTMLElement, Item>();

export function itemOf(wrapper: HTMLElement): Item | undefined {
  return items.get(wrapper);
}

function el(tag: string, className: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

const ICONS: { [K in Kind]: string } = {
  time: '<circle cx="8" cy="8" r="6.5"/><path d="M8 8V4.2M8 8h2.5"/>',
  speed: '<path d="M2.2 11.5a6 6 0 1 1 11.6 0M8 11l3-4.5"/>',
  distance: '<rect x="1.5" y="5" width="13" height="6" rx="1"/><path d="M4.5 5v2.5M8 5v3M11.5 5v2.5"/>',
  temperature: '<path d="M6.5 9.6V3a1.5 1.5 0 0 1 3 0v6.6a3 3 0 1 1-3 0zM8 11.2V6"/>',
  weight: '<path d="M3 13.5l1.6-7h6.8l1.6 7z"/><circle cx="8" cy="4" r="1.5"/>',
  volume: '<path d="M8 2.2c2.6 3 4 5 4 7.1a4 4 0 0 1-8 0c0-2.1 1.4-4.1 4-7.1z"/>',
};

function icon(kind: Kind): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", "swapsies-icon");
  svg.setAttribute("aria-hidden", "true");
  // Static markup from this file, never page text.
  svg.innerHTML = ICONS[kind];
  return svg;
}

/**
 * Builds the element for one conversion. The original text always stays inside it as
 * a real text node, so copying and find-in-page see the page's own text.
 */
function build(conversion: Conversion, style: Style, interactive: boolean, showOriginalFirst: boolean): Item {
  const wrapper = el("span", `${OWN} ${OWN}-${style}`);
  wrapper.dataset.swapsiesKind = conversion.kind;
  const original = document.createTextNode(conversion.original);

  if (style === "flip") {
    const states = [conversion.original, conversion.converted, ...conversion.alternates];
    const hidden = el("span", `${OWN}-original`);
    hidden.append(original);
    const clip = el("span", `${OWN}-clip`);
    clip.setAttribute("aria-hidden", "true");
    const face = el("span", `${OWN}-face`, showOriginalFirst ? conversion.original : conversion.converted);
    clip.append(face);
    wrapper.append(hidden, clip);
    wrapper.title = conversion.original;
    if (!showOriginalFirst) wrapper.classList.add(`${OWN}-converted`);
    // Inside a link or button the tap belongs to the page.
    if (!interactive) {
      wrapper.tabIndex = 0;
      wrapper.setAttribute("role", "button");
    }
    const item = { wrapper, face, conversion, state: showOriginalFirst ? 0 : 1, states };
    items.set(wrapper, item);
    return item;
  }

  if (style === "brackets") {
    const note = el("span", `${OWN}-note`);
    const face = el("span", `${OWN}-face`, [conversion.converted, ...conversion.alternates].join(" · "));
    note.append("【", face, "】");
    wrapper.append(original, note);
    const item = { wrapper, face, conversion, state: 1, states: [] };
    items.set(wrapper, item);
    return item;
  }

  const chip = el("span", `${OWN}-chip`);
  const face = el("span", `${OWN}-face`, conversion.converted);
  chip.append(icon(conversion.kind), face);
  if (conversion.alternates.length) {
    chip.append(el("span", `${OWN}-plus`, `+${conversion.alternates.length}`));
    const pop = el("span", `${OWN}-pop`);
    pop.hidden = true;
    for (const line of [conversion.converted, ...conversion.alternates]) pop.append(el("span", "", line));
    chip.append(pop);
    if (!interactive) {
      chip.tabIndex = 0;
      chip.setAttribute("role", "button");
      chip.setAttribute("aria-expanded", "false");
    }
  }
  wrapper.append(original, chip);
  const item = { wrapper, face, conversion, state: 1, states: [] };
  items.set(wrapper, item);
  return item;
}

const INTERACTIVE = "a[href], button, label, summary, select, [role='button'], [role='link']";

/**
 * Replaces each matched range of `node` with a Swapsies element. `conversions` must be
 * sorted and non-overlapping, with offsets into `node.data`.
 */
export function renderText(node: Text, conversions: Conversion[], style: Style, showOriginalFirst: boolean): Rendered | null {
  const text = node.data;
  const valid: Conversion[] = [];
  let last = 0;
  for (const c of conversions) {
    if (c.start < last || c.end > text.length || c.end <= c.start) continue;
    valid.push(c);
    last = c.end;
  }
  if (!valid.length || !node.parentNode) return null;

  const interactive = !!node.parentElement?.closest(INTERACTIVE);
  const fragment = document.createDocumentFragment();
  const parts: Node[] = [];
  const built: Item[] = [];
  let at = valid[0].start;
  for (const c of valid) {
    if (c.start > at) parts.push(document.createTextNode(text.slice(at, c.start)));
    const item = build(c, style, interactive, showOriginalFirst);
    built.push(item);
    parts.push(item.wrapper);
    at = c.end;
  }
  if (at < text.length) parts.push(document.createTextNode(text.slice(at)));
  fragment.append(...parts);
  node.data = text.slice(0, valid[0].start);
  node.parentNode.insertBefore(fragment, node.nextSibling);
  return { node, text, parts, items: built };
}

/** Removes what `renderText` added. With `restoreText`, the page node gets its full text back. */
export function unrender(record: Rendered, restoreText: boolean): void {
  for (const item of record.items) stop(item.face);
  for (const part of record.parts) part.parentNode?.removeChild(part);
  if (restoreText && record.node.data !== record.text) record.node.data = record.text;
}

/** Flip: shows the next state (original, converted, each alternate, then back) with the animation. */
export function step(item: Item, animation: Animation): void {
  const next = (item.state + 1) % item.states.length;
  item.state = next;
  play(item.face, item.states[next], animation, {
    out: true,
    onSwap: () => item.wrapper.classList.toggle(`${OWN}-converted`, next > 0),
  });
}

/** Sticker: opens or closes the list of zones. Only one list is open at a time. */
export function togglePop(chip: HTMLElement, open = chip.getAttribute("aria-expanded") !== "true"): void {
  if (open) closePops();
  const pop = chip.querySelector<HTMLElement>(`.${OWN}-pop`);
  if (!pop) return;
  pop.hidden = !open;
  chip.setAttribute("aria-expanded", String(open));
}

export function closePops(): void {
  document.querySelectorAll<HTMLElement>(`.${OWN}-chip[aria-expanded="true"]`).forEach((c) => togglePop(c, false));
}

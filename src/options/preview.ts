// The sample sentence at the top of the settings page. It approximates what the content script
// draws on a page, so every setting change can replay on the spot.
import type { Animation, Settings, UnitKind } from "../shared/types";
import { cssClass } from "@pleat/ui";
import { zoneName } from "./model";
import * as S from "./styles";

const cls = {
  value: cssClass(S.annotationValue),
  clip: cssClass(S.annotationClip),
  brackets: cssClass(S.brackets),
  sticker: cssClass(S.sticker),
  flip: cssClass(S.flip),
};

/** Which values replay: one unit kind, the time, or everything. */
export type Replay = UnitKind | "time" | "all" | null;

/**
 * One sample value per kind, written both ways. A metric target converts the imperial original
 * and an imperial target the metric one, as a page in the other system would read.
 * `to` lists the targets in the order the settings page offers them.
 */
type Sample = { label: string; imperial: string; metric: string; to: Record<string, string>; metricTargets: string[] };

export const UNIT_SAMPLES: Record<UnitKind, Sample> = {
  distance: {
    label: "Distance",
    imperial: "655 miles",
    metric: "1,054 km",
    to: { km: "1,054 km", m: "1,054,000 m", mi: "655 mi", ft: "3,458,000 ft" },
    metricTargets: ["km", "m"],
  },
  speed: { label: "Speed", imperial: "55 mph", metric: "89 km/h", to: { "km/h": "89 km/h", "m/s": "24.6 m/s", mph: "55 mph" }, metricTargets: ["km/h", "m/s"] },
  temperature: { label: "Temperature", imperial: "64°F", metric: "18°C", to: { "°C": "18 °C", "°F": "64 °F" }, metricTargets: ["°C"] },
  weight: { label: "Weight", imperial: "7,148 lb", metric: "3,242 kg", to: { kg: "3,242 kg", lb: "7,147 lb" }, metricTargets: ["kg"] },
  volume: {
    label: "Volume",
    imperial: "14 gallons",
    metric: "53 L",
    to: { L: "53 L", mL: "53,000 mL", gal: "14 gal", "fl oz": "1,792 fl oz" },
    metricTargets: ["L", "mL"],
  },
};

/** The original text the preview shows for a kind: imperial unless the target is imperial. */
export function sampleOriginal(kind: UnitKind, target: string): string {
  const sample = UNIT_SAMPLES[kind];
  return target === "off" || sample.metricTargets.includes(target) ? sample.imperial : sample.metric;
}

const TIME_FROM = "Saturday at 6:00 PM PT";
const TIME_AT = Date.UTC(2026, 11, 20, 2, 0); // Saturday 6:00 PM in Los Angeles

export function formatZoneTime(zone: string, use12Hour: boolean, at: number): string {
  return new Intl.DateTimeFormat(use12Hour ? "en-US" : "en-GB", {
    timeZone: zone,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: use12Hour,
  })
    .format(at)
    .replace(",", "");
}

export function reducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot" }[c]};`);

/** Draws the sentence and replays the chosen animation on the values named by `replay`. */
export function renderPreview(root: HTMLElement, s: Settings, replay: Replay): void {
  const value = (key: UnitKind | "time", from: string, to: string[] | null) => {
    if (!to?.length) return esc(from);
    const go = replay === "all" || replay === key ? " data-go" : "";
    if (s.style === "brackets") {
      return `${esc(from)} <span class="${cls.brackets}"${go}>【<span class="${cls.value}">${esc(to.join(" · "))}</span>】</span>`;
    }
    if (s.style === "sticker") {
      const more = to.length > 1 ? ` +${to.length - 1}` : "";
      return `${esc(from)}<span class="${cls.sticker}"${go}><span class="${cls.value}">${esc(to[0] + more)}</span></span>`;
    }
    // Flip replaces the original. Tapping steps through the other zones, then back to the original.
    const steps = [...to, from];
    return `<span class="${cls.flip}" role="button" tabindex="0" title="Tap to see the original"${go} data-steps="${esc(JSON.stringify(steps))}" data-i="0"><span class="${cls.value}">${esc(go ? from : to[0])}</span></span>`;
  };
  const unit = (k: UnitKind) => {
    const target = s.units[k];
    return value(k, sampleOriginal(k, target), target === "off" ? null : [UNIT_SAMPLES[k].to[target]!]);
  };
  const times = s.timeZones.map((z) => `${formatZoneTime(z, s.use12Hour, TIME_AT)} ${zoneName(z)}`);

  root.innerHTML =
    `The route runs ${unit("distance")} with a ${unit("speed")} limit. ` +
    `Expect ${unit("temperature")}, and a truck at ${unit("weight")} needs about ${unit("volume")} of fuel. ` +
    `The live Q&amp;A starts ${value("time", TIME_FROM, times)}.`;

  root.querySelectorAll<HTMLElement>("[data-go]").forEach((el, i) => {
    const inner = el.firstElementChild as HTMLElement;
    const next = el.dataset.steps ? JSON.parse(el.dataset.steps)[0] : inner.textContent!;
    setTimeout(() => play(inner, next, s.animation, s.style === "flip"), 120 + i * 90);
  });
}

/** Handles a tap or key press on a Flip value in the preview. */
export function stepFlip(el: HTMLElement, animation: Animation): void {
  const steps: string[] = JSON.parse(el.dataset.steps!);
  const i = (Number(el.dataset.i) + 1) % steps.length;
  el.dataset.i = String(i);
  play(el.firstElementChild as HTMLElement, steps[i], animation, true);
}

/**
 * Swaps the text of `inner` to `next` with the animation. `out` plays the exit first, for Flip,
 * where the old value leaves; Brackets and Sticker only enter.
 */
function play(inner: HTMLElement, next: string, animation: Animation, out: boolean): void {
  if (reducedMotion()) animation = "none";
  inner.getAnimations().forEach((a) => a.cancel());
  // A newer play on the same value stops an older scramble.
  const run = String(Number(inner.dataset.run ?? 0) + 1);
  inner.dataset.run = run;
  inner.parentElement!.classList.toggle(cls.clip, animation === "roll");
  const set = () => (inner.textContent = next);
  const two = (outKf: Keyframe[], outMs: number, inKf: Keyframe[], inMs: number, easing = "ease-out") => {
    const enter = () => {
      set();
      inner.animate(inKf, { duration: inMs, easing });
    };
    if (!out) return enter();
    const o = inner.animate(outKf, { duration: outMs, easing: "ease-in", fill: "forwards" });
    o.onfinish = () => {
      o.cancel();
      enter();
    };
  };
  const p = "perspective(160px) ";
  switch (animation) {
    case "none":
      return void set();
    case "fade":
      return two([{ opacity: 1 }, { opacity: 0 }], 90, [{ opacity: 0, transform: "translateY(2px)" }, { opacity: 1, transform: "none" }], 170);
    case "roll":
      return two(
        [{ transform: "none" }, { transform: "translateY(-105%)" }],
        140,
        [{ transform: "translateY(105%)" }, { transform: "translateY(-8%)", offset: 0.7 }, { transform: "none" }],
        260,
        "cubic-bezier(0.2, 0.8, 0.3, 1)",
      );
    case "squish":
      return two(
        [{ transform: "none" }, { transform: "scale(1.15, 0.2)" }],
        110,
        [{ transform: "scale(0.85, 1.3)" }, { transform: "scale(1.08, 0.92)", offset: 0.45 }, { transform: "scale(0.97, 1.03)", offset: 0.75 }, { transform: "none" }],
        380,
      );
    case "board":
      return two(
        [{ transform: p + "rotateX(0)" }, { transform: p + "rotateX(90deg)" }],
        120,
        [{ transform: p + "rotateX(-90deg)" }, { transform: p + "rotateX(22deg)", offset: 0.55 }, { transform: p + "rotateX(-8deg)", offset: 0.8 }, { transform: p + "rotateX(0)" }],
        380,
      );
    case "scramble": {
      // Only digits shuffle, for 10 frames, settling left to right; units and width stay put.
      const frames = 10;
      let f = 0;
      const tick = () => {
        if (inner.dataset.run !== run) return;
        f++;
        const settled = Math.floor((f / frames) * next.length);
        inner.textContent = [...next].map((c, j) => (j < settled || !/\d/.test(c) ? c : String(Math.floor(Math.random() * 10)))).join("");
        if (f < frames && inner.isConnected) setTimeout(tick, 32);
      };
      return tick();
    }
  }
}

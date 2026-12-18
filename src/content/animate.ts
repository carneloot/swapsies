import type { Animation } from "../shared/types";

// Timings and keyframes come from the "Flip animation options" mockup. Every
// animation touches only transform and opacity (Scramble only rewrites digits)
// and plays once.

type Phase = { keyframes: Keyframe[]; duration: number; easing: string };

const P = "perspective(160px) ";

const OUT: Partial<Record<Animation, Phase>> = {
  fade: { keyframes: [{ opacity: 1 }, { opacity: 0 }], duration: 90, easing: "ease-in" },
  roll: { keyframes: [{ transform: "none" }, { transform: "translateY(-105%)" }], duration: 140, easing: "ease-in" },
  squish: { keyframes: [{ transform: "none" }, { transform: "scale(1.15, 0.2)" }], duration: 110, easing: "ease-in" },
  board: { keyframes: [{ transform: P + "rotateX(0)" }, { transform: P + "rotateX(90deg)" }], duration: 120, easing: "ease-in" },
};

const IN: Partial<Record<Animation, Phase>> = {
  fade: {
    keyframes: [{ opacity: 0, transform: "translateY(2px)" }, { opacity: 1, transform: "none" }],
    duration: 170,
    easing: "ease-out",
  },
  roll: {
    keyframes: [{ transform: "translateY(105%)" }, { transform: "translateY(-8%)", offset: 0.7 }, { transform: "none" }],
    duration: 260,
    easing: "cubic-bezier(0.2, 0.8, 0.3, 1)",
  },
  squish: {
    keyframes: [
      { transform: "scale(0.85, 1.3)" },
      { transform: "scale(1.08, 0.92)", offset: 0.45 },
      { transform: "scale(0.97, 1.03)", offset: 0.75 },
      { transform: "none" },
    ],
    duration: 380,
    easing: "ease-out",
  },
  board: {
    keyframes: [
      { transform: P + "rotateX(-90deg)" },
      { transform: P + "rotateX(22deg)", offset: 0.55 },
      { transform: P + "rotateX(-8deg)", offset: 0.8 },
      { transform: P + "rotateX(0)" },
    ],
    duration: 380,
    easing: "ease-out",
  },
};

const SCRAMBLE_FRAMES = 10;
const SCRAMBLE_TICK_MS = 32;
/** Equal-width digits while Scramble runs; the settled value uses the page's own digits. */
const SCRAMBLING = "swapsies-scrambling";

/** Delay between values that animate together, capped so long tables do not drag on. */
export const STAGGER_MS = 90;
export const STAGGER_CAP = 10;

const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The animation to play: the user's choice, or None when the system asks for reduced motion. */
export function effectiveAnimation(animation: Animation): Animation {
  return prefersReducedMotion() ? "none" : animation;
}

/** Stops whatever is playing on `el`, leaving its current text. */
export function stop(el: HTMLElement): void {
  clearTimeout(timers.get(el));
  timers.delete(el);
  el.classList.remove(SCRAMBLING);
  el.getAnimations?.().forEach((a) => a.cancel());
}

export interface PlayOptions {
  /** Play the exit half before swapping (Flip). Brackets and Sticker play only the entrance. */
  out: boolean;
  delay?: number;
  /** Runs at the moment the text changes. */
  onSwap?: () => void;
}

/** Changes the text of `el` to `next` with the given animation. Restarting cancels a run in progress. */
export function play(el: HTMLElement, next: string, animation: Animation, { out, delay = 0, onSwap }: PlayOptions): void {
  stop(el);
  const anim = effectiveAnimation(animation);
  el.parentElement?.classList.toggle("swapsies-roll", anim === "roll");
  const swap = () => {
    el.textContent = next;
    onSwap?.();
  };
  // Without the Web Animations API (tests, very old engines) the value just swaps.
  if (anim === "none" || typeof el.animate !== "function") return swap();

  if (anim === "scramble") {
    let frame = 0;
    const tick = () => {
      frame++;
      el.classList.add(SCRAMBLING);
      const settled = Math.floor((frame / SCRAMBLE_FRAMES) * next.length);
      el.textContent = [...next]
        .map((c, i) => (i < settled || !/\d/.test(c) ? c : String(Math.floor(Math.random() * 10))))
        .join("");
      if (frame === 1) onSwap?.();
      if (frame < SCRAMBLE_FRAMES) timers.set(el, setTimeout(tick, SCRAMBLE_TICK_MS));
      else {
        el.textContent = next;
        el.classList.remove(SCRAMBLING);
        timers.delete(el);
      }
    };
    timers.set(el, setTimeout(tick, delay));
    return;
  }

  const enter = (enterDelay: number) => {
    const phase = IN[anim]!;
    el.animate(phase.keyframes, { duration: phase.duration, easing: phase.easing, delay: enterDelay, fill: "backwards" });
  };
  const exit = out ? OUT[anim] : undefined;
  if (!exit) {
    swap();
    return enter(delay);
  }
  const a = el.animate(exit.keyframes, { duration: exit.duration, easing: exit.easing, delay, fill: "forwards" });
  a.onfinish = () => {
    // Cancel before swapping, or the value stays stuck at the end of the exit (invisible at 90°).
    a.cancel();
    swap();
    enter(0);
  };
}

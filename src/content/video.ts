import type { FrameLine } from "../shared/messages";
import type { Conversion } from "../shared/types";
import { OWN } from "./render";
import type { Find } from "./scanner";

/** Reads the lines of text in a frame, given as a JPEG data URL. OCR runs in the extension, not on the page. */
export type ReadFrame = (image: string) => Promise<FrameLine[]>;

/** YouTube's main player, on watch pages and in the miniplayer. Hover previews use other players and are left alone. */
const PLAYER = "#movie_player";
/** Wait this long after a pause before reading, so a pause while scrubbing costs nothing. */
const SETTLE_MS = 400;
/** Frames are read at most this many pixels on the long side; detection itself works at 960. */
const MAX_SIDE = 1280;

type Box = FrameLine["box"];
interface Found {
  box: Box;
  conversion: Conversion;
}

/** The box around characters `from` to `to` of a line, from where the recognizer placed them. */
function sub(line: FrameLine, from = 0, to = line.text.length): Box {
  const [, y, , h] = line.box;
  const x0 = line.spans[from]?.[0] ?? line.box[0];
  const x1 = line.spans[to - 1]?.[1] ?? line.box[0] + line.box[2];
  return [x0, y, x1 - x0, h];
}

/** Lines with a digit, plus each number joined with the unit next to or under it, as on a speedometer: "120" and "mph". */
function texts(lines: FrameLine[]): { text: string; box: Box; line?: FrameLine }[] {
  const out: { text: string; box: Box; line?: FrameLine }[] = lines.filter((l) => /\d/.test(l.text)).map((line) => ({ text: line.text, box: line.box, line }));
  for (const a of lines) {
    if (!/\d$/.test(a.text)) continue;
    const [ax, ay, aw, ah] = sub(a);
    for (const b of lines) {
      if (b === a || !/^[^\d\s]/.test(b.text)) continue;
      const [bx, by, bw, bh] = sub(b);
      const right = bx >= ax + aw - ah * 0.3 && bx - (ax + aw) < ah * 1.5 && by < ay + ah && by + bh > ay;
      const below = by >= ay + ah - ah * 0.3 && by - (ay + ah) < ah && bx < ax + aw && bx + bw > ax;
      if (!right && !below) continue;
      const x = Math.min(ax, bx), y = Math.min(ay, by);
      out.push({ text: `${a.text} ${b.text}`, box: [x, y, Math.max(ax + aw, bx + bw) - x, Math.max(ay + ah, by + bh) - y] });
    }
  }
  return out;
}

/**
 * Reads the text in a paused YouTube video and shows the times and measurements it finds,
 * converted, next to where they appear in the frame. Nothing runs while the video plays.
 * Returns a function that stops watching and removes what it showed.
 */
export function watchVideoFrames(doc: Document, find: Find, readFrame: ReadFrame): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped when the video plays or seeks, so a slow result for an older frame is dropped. */
  let generation = 0;
  let layer: HTMLElement | null = null;
  let shown: { video: HTMLVideoElement; frame: [number, number]; found: Found[] } | null = null;

  const clear = () => {
    clearTimeout(timer);
    generation++;
    layer?.remove();
    layer = shown = null;
  };

  const capture = (video: HTMLVideoElement): { image: string; frame: [number, number] } | null => {
    const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = doc.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    try {
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
      return { image: canvas.toDataURL("image/jpeg", 0.92), frame: [canvas.width, canvas.height] };
    } catch {
      return null; // A video from another origin can't be read.
    }
  };

  const status = (player: Element, text: string) => {
    layer?.remove();
    layer = doc.createElement("div");
    layer.className = `${OWN}-vt`;
    const pill = doc.createElement("div");
    pill.className = `${OWN}-vt-status`;
    pill.textContent = text;
    layer.append(pill);
    player.append(layer);
  };

  /** Places each conversion under its value, over the part of the element the frame fills. */
  const layout = () => {
    if (!shown || !layer) return;
    const { video, frame, found } = shown;
    const player = video.closest(PLAYER);
    if (!player) return;
    const pr = player.getBoundingClientRect();
    const vr = video.getBoundingClientRect();
    const fit = Math.min(vr.width / frame[0], vr.height / frame[1]);
    const left = vr.left - pr.left + (vr.width - frame[0] * fit) / 2;
    const top = vr.top - pr.top + (vr.height - frame[1] * fit) / 2;
    layer.replaceChildren();
    for (const { box, conversion } of found) {
      const [x, y, w, h] = box.map((v) => v * fit) as Box;
      const mark = doc.createElement("div");
      mark.className = `${OWN}-vt-mark`;
      Object.assign(mark.style, { left: `${left + x}px`, top: `${top + y}px`, width: `${w}px`, height: `${h}px` });
      const chip = doc.createElement("div");
      chip.className = `${OWN}-vt-chip`;
      chip.textContent = conversion.converted;
      chip.title = conversion.original;
      // Under the value, or above it when the value sits low in the frame.
      const below = top + y + h + 32 < pr.height;
      Object.assign(chip.style, below ? { left: `${left + x}px`, top: `${top + y + h + 4}px` } : { left: `${left + x}px`, bottom: `${pr.height - (top + y) + 4}px` });
      layer.append(mark, chip);
    }
  };

  const read = async (video: HTMLVideoElement) => {
    const player = video.closest(PLAYER);
    const shot = player && capture(video);
    if (!player || !shot) return;
    const mine = generation;
    status(player, "Reading frame…");
    try {
      const candidates = texts(await readFrame(shot.image));
      if (mine !== generation) return;
      const results = await find(candidates.map((c) => c.text));
      if (mine !== generation) return;
      const seen = new Set<string>();
      const found: Found[] = [];
      candidates.forEach((c, i) => {
        for (const conversion of results[i] ?? []) {
          if (seen.has(conversion.original)) continue;
          seen.add(conversion.original);
          // Within one line, outline only the value's own characters, so two values get two chips.
          found.push({ box: c.line ? sub(c.line, conversion.start, conversion.end) : c.box, conversion });
        }
      });
      if (!found.length) return clear();
      shown = { video, frame: shot.frame, found };
      layout();
    } catch {
      if (mine === generation) clear();
    }
  };

  const onPause = (e: Event) => {
    const video = e.target;
    if (!(video instanceof HTMLVideoElement) || !video.closest(PLAYER)) return;
    clear();
    if (video.ended || video.readyState < 2 || !video.videoWidth) return;
    timer = setTimeout(() => video.paused && !video.seeking && read(video), SETTLE_MS);
  };
  const onPlay = (e: Event) => {
    if (e.target instanceof HTMLVideoElement && e.target.closest(PLAYER)) clear();
  };
  const onSeeked = (e: Event) => {
    if (e.target instanceof HTMLVideoElement && e.target.paused) onPause(e);
  };

  // Media events don't bubble, so listen in the capture phase for every video on the page.
  doc.addEventListener("pause", onPause, true);
  doc.addEventListener("play", onPlay, true);
  doc.addEventListener("seeking", onPlay, true);
  doc.addEventListener("seeked", onSeeked, true);
  doc.addEventListener("emptied", onPlay, true);
  doc.defaultView?.addEventListener("resize", layout);
  doc.addEventListener("fullscreenchange", layout);
  return () => {
    clear();
    doc.removeEventListener("pause", onPause, true);
    doc.removeEventListener("play", onPlay, true);
    doc.removeEventListener("seeking", onPlay, true);
    doc.removeEventListener("seeked", onSeeked, true);
    doc.removeEventListener("emptied", onPlay, true);
    doc.defaultView?.removeEventListener("resize", layout);
    doc.removeEventListener("fullscreenchange", layout);
  };
}

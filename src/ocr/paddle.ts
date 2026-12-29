// PaddleOCR on the device: PP-OCRv3 mobile detection finds text lines in a frame, and
// PP-OCRv5 mobile English recognition reads each line. Both models ship with the extension
// in ocr/, so no frame or text leaves the browser.
import * as ort from "onnxruntime-web/wasm";

/** A line of text found in an image, with its box in the image's pixels: x, y, width, height. */
export interface Line {
  text: string;
  score: number;
  box: [number, number, number, number];
  /** Left and right edge of each character of `text`, in the image's pixels. */
  spans: [number, number][];
}

/** Detection runs at most this many pixels on the long side, a multiple of 32 as the model needs. */
const DET_SIDE = 960;
/** A pixel counts as text when the detector's probability passes this. PaddleOCR's defaults. */
const DET_THRESH = 0.3;
const BOX_THRESH = 0.6;
const UNCLIP_RATIO = 1.5;
const REC_HEIGHT = 48;
const REC_MAX_WIDTH = 1600;
/** Lines read with less confidence than this are dropped. */
const MIN_SCORE = 0.5;

type Source = ImageBitmap | OffscreenCanvas | HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;

function pixels(source: Source, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number): Uint8ClampedArray {
  const canvas = new OffscreenCanvas(dw, dh);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);
  return ctx.getImageData(0, 0, dw, dh).data;
}

/** RGBA to the planar BGR float tensor PaddleOCR expects, normalized per channel. */
function tensor(rgba: Uint8ClampedArray, w: number, h: number, mean: readonly number[], std: readonly number[]): ort.Tensor {
  const plane = w * h;
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    // Channel 0 is blue: PaddleOCR reads images with OpenCV, which loads BGR.
    out[i] = (rgba[i * 4 + 2]! / 255 - mean[0]!) / std[0]!;
    out[plane + i] = (rgba[i * 4 + 1]! / 255 - mean[1]!) / std[1]!;
    out[2 * plane + i] = (rgba[i * 4]! / 255 - mean[2]!) / std[2]!;
  }
  return new ort.Tensor("float32", out, [1, 3, h, w]);
}

/**
 * Text boxes from the detector's probability map: connected regions above DET_THRESH whose mean
 * probability passes BOX_THRESH, grown by DB's unclip distance. Boxes are axis-aligned, which suits
 * the overlays, labels and dashboards video text mostly is.
 */
function boxes(prob: Float32Array, w: number, h: number): [number, number, number, number][] {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const out: [number, number, number, number][] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || prob[start]! <= DET_THRESH) continue;
    let minX = w, minY = h, maxX = 0, maxY = 0, sum = 0, count = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      sum += prob[i]!;
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j >= 0 && !seen[j] && prob[j]! > DET_THRESH) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (Math.min(bw, bh) < 3 || sum / count < BOX_THRESH) continue;
    const d = (bw * bh * UNCLIP_RATIO) / (2 * (bw + bh));
    const x0 = Math.max(0, minX - d), y0 = Math.max(0, minY - d);
    const x1 = Math.min(w, maxX + 1 + d), y1 = Math.min(h, maxY + 1 + d);
    if (Math.min(x1 - x0, y1 - y0) < 5) continue;
    out.push([x0, y0, x1 - x0, y1 - y0]);
  }
  return out;
}

/** Reading order: top to bottom by row, then left to right within a row. */
function readingOrder(a: Line, b: Line): number {
  const sameRow = Math.abs(a.box[1] + a.box[3] / 2 - (b.box[1] + b.box[3] / 2)) < Math.min(a.box[3], b.box[3]) / 2;
  return sameRow ? a.box[0] - b.box[0] : a.box[1] - b.box[1];
}

export class PaddleOcr {
  private constructor(
    private readonly det: ort.InferenceSession,
    private readonly rec: ort.InferenceSession,
    /** Character per class; class 0 is CTC's blank. */
    private readonly chars: string[],
  ) {}

  /** Loads the models and dictionary from `base`, a URL ending in "/". */
  static async load(base: string): Promise<PaddleOcr> {
    // The WebAssembly file loads from the extension: Vite emits it and points the runtime at it.
    // The manifest isolates extension pages, which lets the runtime use worker threads.
    ort.env.wasm.numThreads = crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    const options: ort.InferenceSession.SessionOptions = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
    const [det, rec, dict] = await Promise.all([
      ort.InferenceSession.create(`${base}det.onnx`, options),
      ort.InferenceSession.create(`${base}rec.onnx`, options),
      fetch(`${base}dict.txt`).then((r) => r.text()),
    ]);
    const chars = ["", ...dict.split("\n").filter((c, i, all) => c !== "" || i < all.length - 1), " "];
    return new PaddleOcr(det, rec, chars);
  }

  /** Finds and reads the lines of text in an image. */
  async read(source: Source, width: number, height: number): Promise<Line[]> {
    const scale = Math.min(1, DET_SIDE / Math.max(width, height));
    const dw = Math.max(32, Math.round((width * scale) / 32) * 32);
    const dh = Math.max(32, Math.round((height * scale) / 32) * 32);
    const input = tensor(pixels(source, 0, 0, width, height, dw, dh), dw, dh, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);
    const result = await this.det.run({ [this.det.inputNames[0]!]: input });
    const prob = result[this.det.outputNames[0]!]!.data as Float32Array;
    const sx = width / dw, sy = height / dh;
    const lines: Line[] = [];
    for (const [x, y, w, h] of boxes(prob, dw, dh)) {
      const box: Line["box"] = [x * sx, y * sy, w * sx, h * sy];
      const line = await this.recognize(source, box);
      if (line.text.trim() && line.score >= MIN_SCORE) lines.push(line);
    }
    return lines.sort(readingOrder);
  }

  private async recognize(source: Source, box: Line["box"]): Promise<Line> {
    const [x, y, w, h] = box;
    const rw = Math.min(REC_MAX_WIDTH, Math.max(REC_HEIGHT / 3, Math.ceil((REC_HEIGHT * w) / h)));
    const input = tensor(pixels(source, x, y, w, h, rw, REC_HEIGHT), rw, REC_HEIGHT, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
    const result = await this.rec.run({ [this.rec.inputNames[0]!]: input });
    const out = result[this.rec.outputNames[0]!]!;
    const [, steps, classes] = out.dims as [number, number, number];
    const data = out.data as Float32Array;
    // Greedy CTC: take the likeliest class per step, then drop blanks and repeats.
    // Each step covers an equal slice of the crop, so a character's steps give its place in the line.
    const chars: { c: string; from: number; to: number }[] = [];
    let total = 0, kept = 0, prev = 0;
    for (let t = 0; t < steps; t++) {
      let best = 0, bestP = -Infinity;
      for (let c = 0; c < classes; c++) {
        const p = data[t * classes + c]!;
        if (p > bestP) {
          bestP = p;
          best = c;
        }
      }
      if (best !== 0 && best !== prev) {
        chars.push({ c: this.chars[best] ?? "", from: t, to: t + 1 });
        total += bestP;
        kept++;
      } else if (best !== 0) chars[chars.length - 1]!.to = t + 1;
      prev = best;
    }
    // A character's slice runs from halfway after the one before to halfway before the one after.
    const edge = (t: number) => x + (w * Math.min(steps, Math.max(0, t))) / steps;
    // The first and last character reach the detector's edges, which fit the text better than a step does.
    const spans = chars.map((ch, i): [number, number] => [
      i ? edge((chars[i - 1]!.to + ch.from) / 2) : x,
      i < chars.length - 1 ? edge((ch.to + chars[i + 1]!.from) / 2) : x + w,
    ]);
    // Drop leading and trailing spaces, keeping each span with its character.
    const first = chars.findIndex((ch) => ch.c.trim());
    let last = chars.length - 1;
    while (last > first && !chars[last]!.c.trim()) last--;
    const text = first < 0 ? "" : chars.slice(first, last + 1).map((ch) => ch.c).join("");
    return { text, score: kept ? total / kept : 0, box, spans: first < 0 ? [] : spans.slice(first, last + 1) };
  }
}

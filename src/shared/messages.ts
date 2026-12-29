// Messages between the page script and the background service worker, where the engine runs.
// Plain TypeScript only: the page script imports this, and it must not pull in `effect`.
import type { Conversion } from "./types";

export interface ConvertRequest {
  type: "swapsies/convert";
  /** Text of each node to check, in any order. */
  texts: readonly string[];
}

/** `results[i]` holds the conversions for `texts[i]`, using the stored settings. */
export type ConvertResponse = { ok: true; results: Conversion[][] } | { ok: false; error: string };

export function isConvertRequest(message: unknown): message is ConvertRequest {
  return typeof message === "object" && message !== null && (message as ConvertRequest).type === "swapsies/convert";
}

/**
 * Sent by the page script when the number of values converted on its page changes, or the site turns on or off.
 * The background worker shows the count on the toolbar badge and greys the icon while the site is off;
 * an open toolbar menu shows the count too.
 */
export interface CountReport {
  type: "swapsies/count";
  count: number;
  off: boolean;
}

/** Sent by the toolbar menu to the page script, which answers with its current count, or `OPTED_OUT`. */
export const COUNT_REQUEST = "swapsies/get-count";

/** The answer to `COUNT_REQUEST` from a page that turns Swapsies off itself (see `pageOptsOut`). */
export const OPTED_OUT = "swapsies/opted-out";

export function isCountReport(message: unknown): message is CountReport {
  return typeof message === "object" && message !== null && (message as CountReport).type === "swapsies/count";
}

/** Badge text fits about four characters. Zero shows no badge. */
export const badgeText = (count: number): string => (count <= 0 ? "" : count < 1000 ? String(count) : `${Math.floor(count / 1000)}k+`);

export function reportCount(count: number, off: boolean): void {
  // Fails only when the extension was reloaded or removed; the page keeps working.
  chrome.runtime.sendMessage({ type: "swapsies/count", count, off } satisfies CountReport).catch(() => {});
}

/**
 * Asks the background engine to convert a batch of texts. Send one batch per idle callback,
 * not one message per node: each message costs a round trip to the service worker.
 */
export async function requestConversions(texts: readonly string[]): Promise<Conversion[][]> {
  if (texts.length === 0) return [];
  const request: ConvertRequest = { type: "swapsies/convert", texts };
  const response: ConvertResponse = await chrome.runtime.sendMessage(request);
  if (!response.ok) throw new Error(response.error);
  return response.results;
}

/** A line of text read from a video frame, with its box in the frame's pixels: x, y, width, height. */
export interface FrameLine {
  text: string;
  box: [number, number, number, number];
  /** Left and right edge of each character of `text`, in the frame's pixels. */
  spans: [number, number][];
}

/**
 * Sent by the page script with a paused video frame as a JPEG data URL. The background worker
 * passes it to the offscreen OCR page as `OcrRun`, which answers with an `OcrResponse`.
 */
export interface OcrRequest {
  type: "swapsies/ocr";
  image: string;
}
export interface OcrRun {
  type: "swapsies/ocr-run";
  image: string;
}
export type OcrResponse = { ok: true; lines: FrameLine[] } | { ok: false; error: string };

export const isOcrRequest = (message: unknown): message is OcrRequest =>
  typeof message === "object" && message !== null && (message as OcrRequest).type === "swapsies/ocr";
export const isOcrRun = (message: unknown): message is OcrRun =>
  typeof message === "object" && message !== null && (message as OcrRun).type === "swapsies/ocr-run";

/** Reads the text in a video frame on the device. */
export async function requestOcr(image: string): Promise<FrameLine[]> {
  const response: OcrResponse = await chrome.runtime.sendMessage({ type: "swapsies/ocr", image } satisfies OcrRequest);
  if (!response.ok) throw new Error(response.error);
  return response.lines;
}

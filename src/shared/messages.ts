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

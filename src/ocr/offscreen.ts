// Offscreen page that reads text in paused video frames. The background worker opens it on the
// first frame; it loads the models once and closes itself when unused, to free their memory.
import { isOcrRun, type OcrResponse } from "../shared/messages";
import { PaddleOcr } from "./paddle";

/** Closes the page this long after the last frame. The next pause reopens it, which takes about a second. */
const IDLE_MS = 5 * 60_000;

let ocr: Promise<PaddleOcr> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
/** Frames are read one at a time: a second pause waits for the first. */
let queue: Promise<unknown> = Promise.resolve();

async function read(image: string): Promise<OcrResponse> {
  ocr ??= PaddleOcr.load(chrome.runtime.getURL("ocr/"));
  const engine = await ocr;
  const bitmap = await createImageBitmap(await (await fetch(image)).blob());
  const lines = await engine.read(bitmap, bitmap.width, bitmap.height);
  bitmap.close();
  return { ok: true, lines: lines.map(({ text, box, spans }) => ({ text, box, spans })) };
}

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (!isOcrRun(message)) return false;
  clearTimeout(idle);
  queue = queue
    .then(() => read(message.image))
    .catch((error) => ({ ok: false, error: String(error) }) satisfies OcrResponse)
    .then((response) => {
      reply(response);
      idle = setTimeout(() => close(), IDLE_MS);
    });
  return true;
});

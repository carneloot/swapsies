// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { DEFAULT_SETTINGS, isSiteSkipped } from "../src/shared/settings";
import type { Conversion, Settings } from "../src/shared/types";
import { pageOptsOut, REPORT_MS, runSwapsies } from "../src/content/run";
import { badgeText } from "../src/shared/messages";
import type { Find, Scanner } from "../src/content/scanner";

// Stand-in engine: "N mi" becomes kilometres, "H:00 PT" becomes two zones.
function fakeFind(text: string): Conversion[] {
  const out: Conversion[] = [];
  for (const m of text.matchAll(/(\d+) mi\b|(\d+):00 PT/g)) {
    const start = m.index!;
    const original = m[0];
    const conv = m[1]
      ? { kind: "distance" as const, converted: `${Math.round(Number(m[1]) * 1.609)} km`, alternates: [] }
      : { kind: "time" as const, converted: `${(Number(m[2]) + 9) % 24}:00 Amsterdam`, alternates: [`${(Number(m[2]) + 17) % 24}:00 Tokyo`] };
    out.push({ start, end: start + original.length, original, ...conv });
  }
  return out;
}

const settle = () => new Promise((r) => setTimeout(r, 30));
const settings = (change: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, animation: "none", ...change });

/** Visible text: the page as a reader sees it, without the hidden originals. */
function shown(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll(".swapsies-original").forEach((n) => n.remove());
  return clone.textContent ?? "";
}

let push: (s: Settings) => void;
let find: Mock<Find>;
let report: Mock<(count: number) => void>;
/** Holds worker replies until released, to test changes that land while a batch is in flight. */
let hold: Promise<void> | null = null;
let scanner: () => Scanner | null;
let readFrame: Mock<(image: string) => Promise<[]>>;

async function start(html: string, initial = settings()) {
  document.body.innerHTML = html;
  find = vi.fn(async (texts: readonly string[]) => {
    await hold;
    return texts.map(fakeFind);
  });
  report = vi.fn();
  readFrame = vi.fn(async () => []);
  ({ scanner } = await runSwapsies({
    root: document.body,
    hostname: "news.example.com",
    loadSettings: async () => initial,
    watchSettings: (cb) => {
      push = cb;
      return () => {};
    },
    find,
    readFrame,
    isSiteSkipped,
    report,
  }));
  await settle();
}

beforeEach(() => {
  document.body.innerHTML = "";
  hold = null;
});
afterEach(() => scanner?.()?.stop());

describe("content script", () => {
  it("swaps values in place, keeps the page text, and restores it exactly", async () => {
    const html = `<p id="p">The route is 655 mi long and starts at 6:00 PT sharp.</p>`;
    await start(html);
    const p = document.getElementById("p")!;
    const pageNode = p.firstChild;

    expect(shown(p)).toBe("The route is 1054 km long and starts at 15:00 Amsterdam sharp.");
    expect(p.textContent).toContain("655 mi");
    expect(p.querySelectorAll(".swapsies-flip.swapsies-converted")).toHaveLength(2);

    scanner()!.stop();
    expect(document.body.innerHTML).toBe(html);
    expect(p.firstChild).toBe(pageNode);
    expect(p.childNodes).toHaveLength(1);
  });

  it("leaves text boxes, editable areas, and code alone", async () => {
    await start(`
      <input value="5 mi"><textarea>5 mi</textarea>
      <div contenteditable="true"><span>5 mi</span></div>
      <pre>5 mi</pre><code>5 mi</code><kbd>5 mi</kbd><script>var a = "5 mi"</script>
      <p id=ok>5 mi</p>`);
    expect(document.querySelectorAll(".swapsies")).toHaveLength(1);
    expect(document.getElementById("ok")!.querySelector(".swapsies")).not.toBeNull();
  });

  it("converts added content without rescanning the rest", async () => {
    await start("<p>10 mi</p><p>20 mi</p>");
    find.mockClear();
    const added = document.createElement("p");
    added.textContent = "30 mi ahead";
    document.body.append(added);
    await settle();

    expect(find.mock.calls.map((c) => c[0])).toEqual([["30 mi ahead"]]);
    expect(shown(added)).toBe("48 km ahead");
  });

  it("steps a tapped time through every zone and back to the original", async () => {
    await start("<p>Live at 6:00 PT.</p>");
    const flip = document.querySelector<HTMLElement>(".swapsies-flip")!;
    const seen = [shown(flip)];
    for (let i = 0; i < 3; i++) {
      flip.click();
      seen.push(shown(flip));
    }
    expect(seen).toEqual(["15:00 Amsterdam", "23:00 Tokyo", "6:00 PT", "15:00 Amsterdam"]);
    expect(flip.classList.contains("swapsies-converted")).toBe(true);
  });

  it("follows settings: style re-renders, skipping restores, un-skipping scans again", async () => {
    await start("<p id=p>Only 5 mi left.</p>");
    const p = document.getElementById("p")!;

    push(settings({ style: "brackets" }));
    await settle();
    expect(shown(p)).toBe("Only 5 mi【8 km】 left.");

    push(settings({ style: "brackets", skipSites: ["example.com"] }));
    await settle();
    expect(p.innerHTML).toBe("Only 5 mi left.");

    push(settings({ style: "sticker" }));
    await settle();
    expect(p.querySelector(".swapsies-chip")?.textContent).toBe("8 km");
  });

  it("sends one batch for many nodes", async () => {
    await start("<p>1 mi</p><p>2 mi</p><p>3 mi</p><p>no digits</p>");
    expect(find.mock.calls).toEqual([[["1 mi", "2 mi", "3 mi"]]]);
  });

  it("drops a reply for text the page changed or removed while the batch was out", async () => {
    let release!: () => void;
    hold = new Promise((r) => (release = r));
    const done = start('<p id="a">Only 5 mi left.</p><p id="b">Then 7 mi more.</p>');
    await new Promise((r) => setTimeout(r, 10));
    expect(find).toHaveBeenCalledTimes(1);
    const a = document.getElementById("a")!;
    (a.firstChild as Text).data = "Now 50 mi left.";
    document.getElementById("b")!.remove();
    hold = null;
    release();
    await done;
    await settle();
    // The stale "5 mi" reply is not applied; the rewritten text goes out in a new batch.
    expect(shown(a)).toBe("Now 80 km left.");
    expect(find.mock.calls.map((c) => c[0])).toEqual([["Only 5 mi left.", "Then 7 mi more."], ["Now 50 mi left."]]);
  });

  it("re-converts a value the page rewrites", async () => {
    await start("<p id=p>Only 5 mi left.</p>");
    const p = document.getElementById("p")!;
    (p.firstChild as Text).data = "Now 50 mi left.";
    await settle();
    expect(shown(p)).toBe("Now 80 km left.");
    expect(p.querySelectorAll(".swapsies")).toHaveLength(1);
  });

  it("reports the converted count and whether the site is off, once per burst and only when either changes", async () => {
    const reported = async () => {
      await new Promise((r) => setTimeout(r, REPORT_MS + 50));
      return report.mock.calls;
    };
    // 200 nodes go out in three batches, but the badge hears only the total.
    await start(Array.from({ length: 200 }, (_, i) => `<p>${i} mi</p>`).join("") + "<p id=p>Only 5 mi left.</p>");
    expect(await reported()).toEqual([[201, false]]);

    document.getElementById("p")!.remove();
    expect(await reported()).toEqual([[201, false], [200, false]]);

    // Restyling converts the same values again: nothing new to report.
    push(settings({ style: "brackets" }));
    expect(await reported()).toEqual([[201, false], [200, false]]);

    // A parent domain's entry turns this site off.
    push(settings({ skipSites: ["example.com"] }));
    expect(await reported()).toEqual([[201, false], [200, false], [0, true]]);
  });

  it("reports a site that is off even with nothing converted, and when it turns back on", async () => {
    await start("<p>No numbers here.</p>", settings({ skipSites: ["news.example.com"] }));
    await new Promise((r) => setTimeout(r, REPORT_MS + 50));
    expect(report.mock.calls).toEqual([[0, true]]);

    push(settings({ skipSites: [] }));
    await new Promise((r) => setTimeout(r, REPORT_MS + 50));
    expect(report.mock.calls).toEqual([[0, true], [0, false]]);
  });

  it("sends nothing for a page that is on with nothing to convert", async () => {
    await start("<p>No numbers here.</p>");
    await new Promise((r) => setTimeout(r, REPORT_MS + 50));
    expect(report).not.toHaveBeenCalled();
  });
});

describe("video text", () => {
  /** Pauses a YouTube player's video that has a frame to read, and waits past the pause delay. */
  async function pause() {
    const video = document.querySelector("video")!;
    for (const [key, value] of Object.entries({ readyState: 4, videoWidth: 640, videoHeight: 360, paused: true })) {
      Object.defineProperty(video, key, { value, configurable: true });
    }
    video.dispatchEvent(new Event("pause"));
    await new Promise((r) => setTimeout(r, 500));
  }

  beforeEach(() => {
    // jsdom has no canvas; a frame copy only needs to succeed.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage() {} } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,");
  });
  afterEach(() => vi.restoreAllMocks());

  it("reads no frame until the setting is on, and stops when it turns off", async () => {
    await start(`<div id="movie_player"><video></video></div>`);
    await pause();
    expect(readFrame).not.toHaveBeenCalled();

    push(settings({ videoText: true }));
    await pause();
    expect(readFrame).toHaveBeenCalledTimes(1);

    push(settings({ videoText: false }));
    await pause();
    expect(readFrame).toHaveBeenCalledTimes(1);
  });
});

describe("page opt-out", () => {
  const optsOut = (head: string) => pageOptsOut(new DOMParser().parseFromString(`<head>${head}</head><p>55 mi</p>`, "text/html"));

  it("turns off only for a swapsies meta tag that says off", () => {
    expect(optsOut('<meta name="swapsies" content="off">')).toBe(true);
    expect(optsOut('<meta name="Swapsies" content=" OFF ">')).toBe(true);
    expect(optsOut('<meta name="swapsies" content="on">')).toBe(false);
    expect(optsOut('<meta name="robots" content="off">')).toBe(false);
    expect(optsOut("")).toBe(false);
  });
});

describe("badge text", () => {
  it("hides zero and abbreviates counts that would not fit in four characters", () => {
    expect([0, 1, 999, 1000, 1999, 12345].map(badgeText)).toEqual(["", "1", "999", "1k+", "1k+", "12k+"]);
  });
});

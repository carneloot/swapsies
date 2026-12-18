// Swapsies test page: many sample values to check rendering, animation and performance.
// It runs the real page script and the real engine without the extension: settings live in
// the page, and the engine runs here instead of in the background worker.
import { findConversions } from "../../engine";
import { DEFAULT_SETTINGS, isSiteSkipped } from "../../shared/settings";
import type { Settings } from "../../shared/types";
import { runSwapsies } from "../run";

// Settings live in the URL, so a reload keeps them and a screenshot script can set them.
const q = new URLSearchParams(location.search);
let settings: Settings = {
  ...DEFAULT_SETTINGS,
  timeZones: ["Europe/Amsterdam", "Asia/Tokyo"],
  style: (q.get("style") as Settings["style"]) ?? DEFAULT_SETTINGS.style,
  animation: (q.get("animation") as Settings["animation"]) ?? DEFAULT_SETTINGS.animation,
};
let push: (s: Settings) => void = () => {};

const ROWS = Number(q.get("rows") ?? 400);
const article = document.getElementById("article")!;
const table = document.getElementById("rows")!;
const sample = [
  ["Top speed", "110 mph"], ["Range", "410 mi"], ["Curb weight", "7,148 lb"], ["Towing", "7,700 lb"],
  ["Tank", "24 gallons"], ["Cabin at", "72°F"], ["Turning circle", "40 feet"], ["Delivery event", "10:00 AM ET"],
];
const frag = document.createDocumentFragment();
for (let i = 0; i < ROWS; i++) {
  const [k, v] = sample[i % sample.length];
  const tr = document.createElement("tr");
  tr.innerHTML = `<td>${i + 1}. ${k}</td><td>${v.replace(/^\d[\d,]*/, (n) => (i < sample.length ? n : String(Number(n.replace(/,/g, "")) + i)))}</td>`;
  frag.append(tr);
}
table.append(frag);

// Long tasks show whether scanning ever blocks the page.
let longest = 0;
let longTasks = 0;
try {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      longTasks++;
      longest = Math.max(longest, e.duration);
    }
  }).observe({ type: "longtask", buffered: true });
} catch {}
const stats = document.getElementById("stats")!;
let scanner: () => { count: number } | null = () => null;
setInterval(() => {
  stats.textContent = `${scanner()?.count ?? 0} values converted · ${longTasks} long tasks (longest ${Math.round(longest)} ms)`;
}, 250);

function control(id: string, key: "style" | "animation") {
  const seg = document.getElementById(id)!;
  const sync = () => seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.value === settings[key])));
  seg.addEventListener("click", (e) => {
    const b = (e.target as Element).closest("button");
    if (!b) return;
    settings = { ...settings, [key]: b.dataset.value };
    sync();
    push(settings);
  });
  sync();
}
control("style", "style");
control("animation", "animation");
document.getElementById("skip")!.addEventListener("change", (e) => {
  settings = { ...settings, skipSites: (e.target as HTMLInputElement).checked ? [location.hostname || "localhost"] : [] };
  push(settings);
});
let feed = 0;
document.getElementById("more")!.addEventListener("click", () => {
  const p = document.createElement("p");
  feed++;
  p.textContent = `Feed item ${feed}: a ${feed * 3} mi detour, ${40 + feed} mph limit, and a stop at ${(feed % 12) + 1}:30 PM PT.`;
  document.getElementById("feed")!.append(p);
});

runSwapsies({
  root: article,
  hostname: location.hostname || "localhost",
  loadSettings: async () => settings,
  watchSettings: (cb) => {
    push = cb;
    return () => {};
  },
  // Stands in for the worker round trip, which is about 1 ms per batch in Chrome.
  find: (texts) => new Promise((done) => setTimeout(() => done(texts.map((t) => findConversions(t, settings))), 1)),
  isSiteSkipped,
  report: () => {},
}).then((r) => (scanner = r.scanner));

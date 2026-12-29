import { COUNT_REQUEST, OPTED_OUT, reportCount, requestConversions, requestOcr } from "../shared/messages";
import { isSiteSkipped, loadSettings, watchSettings } from "../shared/settings";
import { pageOptsOut, runSwapsies } from "./run";

// A page that opts out is never scanned or converted; it only greys the toolbar icon.
const started = pageOptsOut(document)
  ? null
  : runSwapsies({
      root: document.body,
      hostname: location.hostname,
      loadSettings,
      watchSettings,
      find: requestConversions,
      readFrame: requestOcr,
      isSiteSkipped,
      report: reportCount,
    });
const resend = () => (started ? started.then(({ resend }) => resend()) : reportCount(0, true));
if (!started) resend();

// The toolbar menu asks for the count when it opens.
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.type !== COUNT_REQUEST) return false;
  if (started) started.then(({ scanner }) => reply(scanner()?.count ?? 0));
  else reply(OPTED_OUT);
  return true;
});

// Restoring from the back/forward cache or activating a prerender counts as a new page to Chrome.
addEventListener("pageshow", (e) => e.persisted && resend());
document.addEventListener("prerenderingchange", resend);

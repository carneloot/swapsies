import { COUNT_REQUEST, reportCount, requestConversions } from "../shared/messages";
import { isSiteSkipped, loadSettings, watchSettings } from "../shared/settings";
import { runSwapsies } from "./run";

const started = runSwapsies({
  root: document.body,
  hostname: location.hostname,
  loadSettings,
  watchSettings,
  find: requestConversions,
  isSiteSkipped,
  report: reportCount,
});

// The toolbar menu asks for the count when it opens.
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.type === COUNT_REQUEST) started.then(({ scanner }) => reply(scanner()?.count ?? 0));
  return message?.type === COUNT_REQUEST;
});

// Restoring from the back/forward cache or activating a prerender counts as a new page to Chrome.
addEventListener("pageshow", (e) => e.persisted && started.then(({ resend }) => resend()));
document.addEventListener("prerenderingchange", () => started.then(({ resend }) => resend()));

import { requestConversions } from "../shared/messages";
import { isSiteSkipped, loadSettings, watchSettings } from "../shared/settings";

// Owned by the page scanning thread. This stub only proves the wiring: it loads
// settings, honors the skip list, and asks the background engine to convert the body text.
async function main() {
  const settings = await loadSettings();
  if (isSiteSkipped(location.hostname, settings.skipSites)) return;
  await requestConversions([document.body.innerText]);
  watchSettings(() => {});
}

main();

import { findConversions } from "../engine";
import { isSiteSkipped, loadSettings, watchSettings } from "../shared/settings";

// Owned by the page scanning thread. This stub only proves the wiring: it loads
// settings, honors the skip list, and calls the engine on the body text.
async function main() {
  const settings = await loadSettings();
  if (isSiteSkipped(location.hostname, settings.skipSites)) return;
  findConversions(document.body.innerText, settings);
  watchSettings(() => {});
}

main();

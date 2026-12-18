import { requestConversions } from "../shared/messages";
import { isSiteSkipped, loadSettings, watchSettings } from "../shared/settings";
import { runSwapsies } from "./run";

runSwapsies({
  root: document.body,
  hostname: location.hostname,
  loadSettings,
  watchSettings,
  find: requestConversions,
  isSiteSkipped,
});

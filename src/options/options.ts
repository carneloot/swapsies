import { loadSettings } from "../shared/settings";

// Owned by the settings thread.
loadSettings().then((settings) => {
  document.getElementById("app")!.textContent = JSON.stringify(settings, null, 2);
});

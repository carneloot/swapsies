import { Effect, Layer, Schema } from "effect";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";

// Owned by the settings thread. Toolbar menu with the per-site on/off switch.
const Popup = Html.component({
  name: "Popup",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.p(chrome.i18n.getMessage("appName")),
});

Effect.runFork(Layer.launch(BrowserHost.mount(Popup, {}, document.getElementById("app")!)));

import { Effect, Layer, Schema } from "effect";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";

// Owned by the settings thread. Stub Effect UI component that proves the page mounts.
const Options = Html.component({
  name: "Options",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.h1(`${chrome.i18n.getMessage("appName")} · Settings`),
});

Effect.runFork(Layer.launch(BrowserHost.mount(Options, {}, document.getElementById("app")!)));

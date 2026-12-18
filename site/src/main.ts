// Adopts the prerendered page, so the live demo and its controls run.
import { Effect, Layer, Option } from "effect";
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate";
import { Landing, SiteRoute } from "./Landing";

const state = JSON.parse(document.getElementById("state")!.textContent!);
// The host serves 404.html for any unknown path; the catch-all route matches it as the build rendered it.
const route = Option.getOrElse(SiteRoute.parse(location.pathname), () => SiteRoute.Home());

Effect.runFork(Layer.launch(HtmlHydrate.hydrate(Landing, { route }, document.getElementById("app")!, state)));

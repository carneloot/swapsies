// The build renders the page here and writes it to dist/index.html (HtmlServerVite).
import { document } from "virtual:effect/ui/document";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { Landing, SiteRoute } from "./Landing";

export default layerHttp(Landing, { routes: SiteRoute, document, budget: "300 millis" });

export const prerender = ["/", "/404"];

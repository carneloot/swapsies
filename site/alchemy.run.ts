// Deploys the landing page to Cloudflare as an assets-only Worker: Cloudflare serves the
// prerendered files itself, and no Worker code runs. The prod stage answers on
// swapsies.carneloot.com; any other stage gets only its workers.dev URL.
import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "swapsies-site",
  {
    providers: Cloudflare.providers(),
    // Remote state in the Cloudflare account, so a deploy from any machine or CI sees what is live.
    // Its own store instead of the account-wide default, so other projects' Alchemy versions can't
    // upgrade it out from under this one. CI creates it on the first deploy, as it passes --yes.
    state: Cloudflare.state({ workerName: "swapsies-state" }),
  },
  Effect.gen(function* () {
    const site = yield* Cloudflare.Website.StaticSite(
      "Site",
      Alchemy.Stack.useSync((stack) => ({
        command: "npm run build",
        outdir: "dist",
        domain: stack.stage === "prod" ? "swapsies.carneloot.com" : null,
        assets: { notFoundHandling: "404-page" as const, htmlHandling: "auto-trailing-slash" as const },
        // The page imports the extension's engine, page script and fff components, and uses the root install.
        memo: { include: ["**/*", "../src/**", "../static/fonts/**", "../package-lock.json"], lockfile: true },
      })),
    );
    return { url: site.url };
  }),
);

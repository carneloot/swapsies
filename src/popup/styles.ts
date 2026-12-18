import { Global, Style, Theme, When } from "@pleat/core";
import { applyPage, color, dark, focusRing, font, hovered, light, tokens } from "../ui/theme";

// The menu sits on a raised surface, so its background and switch track differ from the settings page.
applyPage({
  light: Theme.extend(light, tokens, { color: { muted: "#e4e4e8" } }),
  dark: Theme.extend(dark, tokens, { color: { background: "#1b1b1e", muted: "#3a3a40" } }),
});
Global.rule("body", { margin: 0, width: 260, color: color.foreground, background: color.background, WebkitFontSmoothing: "antialiased" });

export { error, note } from "../ui/theme";

// Chrome gives extension pages an unlayered body font, which beats Pleat's layered rules, so the font goes on main.
export const main = Style.make({ font: `13px/1.45 ${font.sans}`, padding: "10px 12px 8px", display: "grid", gap: 8 });

export const top = Style.make({ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 });

export const site = Style.make({ display: "grid", gap: 4, padding: "8px 0", borderBlock: `1px solid ${color.border}` });

export const row = Style.make({ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, cursor: "pointer", minHeight: 28 });

export const host = Style.make({ fontFamily: font.mono, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" });

const switchMarker = When.marker("swapsies-switch");

export const switchTrack = Style.make({
  appearance: "none",
  flex: "none",
  margin: 0,
  padding: 0,
  border: 0,
  width: 32,
  height: 18,
  borderRadius: 9,
  background: color.muted,
  position: "relative",
  cursor: "pointer",
  transition: "background-color 150ms ease-out",
}).pipe(
  Style.merge(Style.mark(switchMarker)),
  Style.merge(focusRing(2)),
  Style.when(When.checked, { background: color.accent }),
  Style.when(When.reducedMotion, { transition: "none" }),
);

export const thumb = Style.make({
  position: "absolute",
  top: 2,
  left: 2,
  width: 14,
  height: 14,
  borderRadius: "50%",
  background: "#fff",
  boxShadow: "0 1px 2px rgb(0 0 0 / 0.25)",
  transition: "transform 150ms ease-out",
}).pipe(
  Style.when(When.within(switchMarker, When.checked), { transform: "translateX(14px)" }),
  Style.when(When.reducedMotion, { transition: "none" }),
);

export const link = Style.make({
  justifySelf: "start",
  font: "inherit",
  fontSize: 12,
  color: color.link,
  background: "none",
  border: 0,
  padding: "2px 0",
  cursor: "pointer",
  borderRadius: 4,
}).pipe(
  Style.merge(focusRing(2)),
  Style.when(hovered, { textDecoration: "underline" }),
);

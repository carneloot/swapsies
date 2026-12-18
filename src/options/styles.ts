import { Global, Style, When } from "@pleat/core";
import { applyPage, color, dark, error, focusRing, font, hovered, light, note } from "../ui/theme";

applyPage({ light, dark });
Global.rule("html", { background: color.background });
Global.rule("body", { margin: 0, color: color.foreground, background: color.background, WebkitFontSmoothing: "antialiased" });

const soft = Global.keyframes("soft", { from: { opacity: 0, transform: "translateY(2px)" } });

const pressable = Style.make({ transition: "transform 100ms ease-out" }).pipe(
  Style.when(When.active, { transform: "scale(0.97)" }),
  Style.when(When.disabled, { transform: "none" }),
  Style.when(When.reducedMotion, { transition: "none" }),
);

// Chrome gives extension pages an unlayered body font, which beats Pleat's layered rules, so the font goes on main.
export const main = Style.make({ font: `14px/1.5 ${font.sans}`, maxWidth: 640, margin: "0 auto", padding: "24px 20px 48px" });

export const top = Style.make({ display: "flex", alignItems: "center", gap: 10, paddingBottom: 4 });
export const title = Style.make({ margin: 0, fontSize: 18, fontWeight: 600 });
export const subtitle = Style.make({ color: color.mutedForeground, fontWeight: 400 });

export const preview = Style.make({
  position: "sticky",
  top: 0,
  zIndex: 1,
  background: color.background,
  padding: "12px 0",
  borderBottom: `1px solid ${color.border}`,
  display: "grid",
  gap: 4,
});
export const previewHead = Style.make({ display: "flex", justifyContent: "space-between", alignItems: "center" });
export const previewText = Style.make({
  margin: 0,
  fontFamily: 'Georgia, "Times New Roman", serif',
  fontSize: 15,
  lineHeight: 1.8,
  textWrap: "pretty",
});

export const hint = note;
export const hintError = Style.merge(note, error);
export const caption = Style.merge(note, Style.make({ fontWeight: 400 }));

const sectionMarker = When.marker("swapsies-section");
export const section = Style.make({ padding: "16px 0 4px", display: "grid", gap: 8 }).pipe(
  Style.merge(Style.mark(sectionMarker)),
  Style.when(When.precededBy(sectionMarker), { borderTop: `1px solid ${color.border}` }),
);
export const heading = Style.make({ margin: 0, fontSize: 14, fontWeight: 500 });
export const count = Style.make({ fontSize: 12, color: color.mutedForeground, fontWeight: 400, marginLeft: 4, fontVariantNumeric: "tabular-nums" });

export const rows = Style.make({ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 });
export const row = Style.make({
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "4px 8px",
  borderRadius: 6,
  background: color.card,
  boxShadow: `0 0 0 1px ${color.border}`,
  minHeight: 34,
});
export const rowEmpty = Style.merge(row, Style.make({ color: color.mutedForeground, fontSize: 12, boxShadow: "none", background: "none", paddingLeft: 0 }));
export const rowAdded = Style.merge(
  row,
  Style.make({ animation: `${soft} 180ms ease-out both` }).pipe(Style.when(When.reducedMotion, { animation: "none" })),
);
export const zoneIndex = Style.make({ width: 16, color: color.mutedForeground, fontSize: 12, fontVariantNumeric: "tabular-nums" });
export const zoneName = Style.make({ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" });
export const zoneNow = Style.make({ color: color.mutedForeground, fontVariantNumeric: "tabular-nums", fontSize: 12 });
export const siteName = Style.make({ flex: 1, fontFamily: font.mono, fontSize: 12, overflowWrap: "anywhere" });

export const iconButton = Style.make({
  font: "inherit",
  background: "none",
  border: 0,
  color: color.mutedForeground,
  cursor: "pointer",
  minWidth: 28,
  minHeight: 28,
  borderRadius: 4,
}).pipe(
  Style.merge(pressable),
  Style.merge(focusRing(1)),
  Style.when(hovered, { color: color.foreground, background: color.muted }),
  Style.when(When.disabled, { opacity: 0.35, cursor: "default", color: color.mutedForeground, background: "none" }),
);

export const addRow = Style.make({ display: "flex", gap: 8, flexWrap: "wrap", margin: 0 });
export const field = Style.make({
  font: "inherit",
  fontSize: 13,
  color: color.foreground,
  background: color.card,
  border: 0,
  boxShadow: `0 0 0 1px ${color.border}`,
  borderRadius: 6,
  padding: "4px 8px",
  minHeight: 30,
  minWidth: 0,
  flex: 1,
  maxWidth: 260,
}).pipe(
  Style.merge(focusRing(1)),
  Style.when(When.disabled, { opacity: 0.5 }),
);

export const grid = Style.make({ display: "grid", gap: 8 });
export const choiceRow = Style.make({ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" });
export const choiceLabel = Style.make({ minWidth: 90 });

const smallButton = Style.make({
  font: "inherit",
  fontSize: 12,
  color: color.mutedForeground,
  background: "none",
  border: 0,
  padding: "3px 10px",
  borderRadius: 6,
  cursor: "pointer",
  minHeight: 26,
}).pipe(Style.merge(pressable), Style.merge(focusRing(1)));

export const segmented = Style.make({ display: "inline-flex", flexWrap: "wrap", padding: 2, borderRadius: 8, background: color.muted });
export const segment = smallButton.pipe(
  Style.when(hovered, { color: color.foreground }),
  Style.when(When.pressed, { background: color.card, color: color.foreground, boxShadow: `0 0 0 1px ${color.border}` }),
);

export const button = smallButton.pipe(
  Style.merge(Style.make({ boxShadow: `0 0 0 1px ${color.border}`, color: color.foreground })),
  Style.when(hovered, { background: color.muted }),
  Style.when(When.disabled, { opacity: 0.5, cursor: "default", background: "none" }),
);

export const toggle = Style.make({ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: color.mutedForeground, width: "fit-content", cursor: "pointer" });
export const checkbox = focusRing(1);

// Preview annotations, approximating the page script's styles in src/content/content.css.
export const annotationValue = Style.make({ display: "inline-block", whiteSpace: "nowrap" });
export const annotationClip = Style.make({ clipPath: "inset(0 -2px)" });
export const brackets = Style.make({ display: "inline-block", color: color.mutedForeground, fontSize: "0.86em" });
export const sticker = Style.make({
  display: "inline-block",
  font: `500 12px/18px ${font.sans}`,
  background: `color-mix(in oklab, ${color.accent} 16%, ${color.background})`,
  boxShadow: `0 0 0 1px color-mix(in oklab, ${color.accent} 35%, transparent)`,
  borderRadius: 9,
  padding: "0 7px",
  margin: "0 2px 0 4px",
  whiteSpace: "nowrap",
});
export const flip = Style.make({
  display: "inline-block",
  borderBottom: `1px dotted ${color.accent}`,
  lineHeight: 1.3,
  cursor: "pointer",
  fontVariantNumeric: "tabular-nums",
  borderRadius: 2,
}).pipe(Style.merge(focusRing(1)));

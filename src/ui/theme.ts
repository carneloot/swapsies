// Design tokens and page rules shared by the settings page and the toolbar menu.
// The page script keeps plain CSS (src/content/content.css): Pleat needs Effect, which never loads on web pages.
import { Global, Style, Theme, Token, When } from "@pleat/core";

export const tokens = Token.make({
  color: {
    background: Token.color,
    card: Token.color,
    foreground: Token.color,
    muted: Token.color,
    mutedForeground: Token.color,
    border: Token.color,
    accent: Token.color,
    link: Token.color,
    danger: Token.color,
  },
  font: { sans: Token.fontFamily, mono: Token.fontFamily },
});

export const { color, font } = tokens;

export const light = Theme.make(tokens, {
  color: {
    background: "#ffffff",
    card: "#ffffff",
    foreground: "#18181b",
    muted: "#f1f1f3",
    mutedForeground: "#6b6b74",
    border: "#e3e3e7",
    accent: "#e0662b",
    link: "#2f6fe4",
    danger: "#c2413a",
  },
  font: {
    sans: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  },
});

export const dark = Theme.extend(light, tokens, {
  color: {
    background: "#141416",
    card: "#1b1b1e",
    foreground: "#ececef",
    muted: "#2a2a2e",
    mutedForeground: "#9c9ca6",
    border: "#323237",
    accent: "#f08a50",
    link: "#7aa7ff",
    danger: "#ff8a80",
  },
});

/** Applies the themes, following the system's light or dark mode, and the rules every page shares. */
export function applyPage(themes: { light: Theme.Theme; dark: Theme.Theme }): void {
  Global.theme(themes.light);
  Global.theme(themes.dark, { when: When.dark });
  Global.rule(":root", { colorScheme: "light dark" });
  Global.rule("*", { boxSizing: "border-box" });
}

/** The outline a focused control shows when focus came from the keyboard. */
export const focusRing = (offset: number) => Style.make({}).pipe(Style.when(When.focusVisible, { outline: `2px solid ${color.link}`, outlineOffset: offset }));

/** Small grey text, for notes and hints. */
export const note = Style.make({ margin: 0, fontSize: 12, color: color.mutedForeground });

/** An error message, hidden while it is empty. */
export const error = Style.make({ color: color.danger }).pipe(Style.when(When.empty, { display: "none" }));

/** Hover styles only on devices that can hover, so a tap doesn't leave them stuck on. */
export const hovered = When.all(When.canHover, When.hover);

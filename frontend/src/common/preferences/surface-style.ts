/**
 * Surface style: how cards, top bars and dialogs are drawn. Glass lets the
 * colour behind show through softly, frosted is thicker glass and solid draws
 * plain surfaces. The choice is a personal preference; this module writes it
 * to the document root as `data-surface-style`, and a stylesheet in the
 * document head turns that attribute into the existing surface hooks
 * (`--ha-card-background`, `--ha-card-backdrop-filter`,
 * `--app-header-backdrop-filter`, `--ha-dialog-surface-*`).
 *
 * The stylesheet sets values on `html` through an attribute selector, never
 * inline, so a theme that sets the same variables still wins. Glass falls
 * back to solid with low stimulation on, when the system asks for reduced
 * transparency, and in browsers without `backdrop-filter`, so text contrast
 * never depends on what is behind a surface.
 */

export type SurfaceStyle = "glass" | "frosted" | "solid";

export const SURFACE_STYLES: SurfaceStyle[] = ["glass", "frosted", "solid"];

export const DEFAULT_SURFACE_STYLE: SurfaceStyle = "glass";

const STYLE_ID = "ha-surface-style";

/** Any stored value that is not a known style reads as the fallback. */
export const normalizeSurfaceStyle = (
  value: unknown,
  fallback: SurfaceStyle = DEFAULT_SURFACE_STYLE
): SurfaceStyle =>
  SURFACE_STYLES.includes(value as SurfaceStyle)
    ? (value as SurfaceStyle)
    : fallback;

/** How opaque each translucent style draws a surface, in percent. */
export const SURFACE_OPACITY: Record<Exclude<SurfaceStyle, "solid">, number> = {
  glass: 62,
  frosted: 84,
};

const translucent = (style: "glass" | "frosted"): string => {
  const card = SURFACE_OPACITY[style];
  const dialog = Math.min(card + 12, 94);
  const blur = style === "glass" ? 20 : 30;
  return `
html[data-surface-style="${style}"] {
  --ha-card-background: color-mix(in srgb, var(--card-background-color, #fff) ${card}%, transparent);
  --ha-card-backdrop-filter: blur(${blur}px) saturate(170%);
  --ha-card-border-width: 1px;
  --ha-card-border-color: color-mix(in srgb, var(--primary-text-color, #141826) 10%, transparent);
  --ha-card-box-shadow: 0 8px 28px color-mix(in srgb, var(--primary-text-color, #141826) 9%, transparent);
  --app-header-background-color: color-mix(in srgb, var(--primary-background-color, #fafafa) ${card}%, transparent);
  --app-header-backdrop-filter: blur(${blur}px) saturate(170%);
  --ha-dialog-surface-background: color-mix(in srgb, var(--card-background-color, #fff) ${dialog}%, transparent);
  --ha-dialog-surface-backdrop-filter: blur(${blur + 10}px) saturate(180%);
  --ha-dialog-scrim-backdrop-filter: blur(6px) brightness(82%);
  --lovelace-background:
    radial-gradient(ellipse 60% 50% at 8% 0%, color-mix(in srgb, var(--primary-color, #3d6bff) 26%, transparent), transparent 70%),
    radial-gradient(ellipse 50% 45% at 100% 60%, color-mix(in srgb, var(--accent-color, #ff9800) 18%, transparent), transparent 70%),
    var(--primary-background-color, #fafafa);
}`;
};

/** The solid values that win over glass whenever glass must not be used. */
const SOLID_OVERRIDES = `
  --ha-card-background: var(--card-background-color, #fff) !important;
  --ha-card-backdrop-filter: none !important;
  --app-header-background-color: var(--primary-background-color, #fafafa) !important;
  --app-header-backdrop-filter: none !important;
  --ha-dialog-surface-background: var(--card-background-color, #fff) !important;
  --ha-dialog-surface-backdrop-filter: none !important;
  --ha-dialog-scrim-backdrop-filter: brightness(68%) !important;
  --lovelace-background: var(--primary-background-color, #fafafa) !important;`;

export const SURFACE_STYLESHEET = `${translucent("glass")}
${translucent("frosted")}
html[data-surface-style][data-low-stimulation] {${SOLID_OVERRIDES}
}
@media (prefers-reduced-transparency: reduce) {
  html[data-surface-style] {${SOLID_OVERRIDES}
  }
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  html[data-surface-style] {${SOLID_OVERRIDES}
  }
}
`;

const ensureStylesheet = (): void => {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) {
    return;
  }
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = SURFACE_STYLESHEET;
  document.head.appendChild(style);
};

/** Writes the style to the given element (the document root). */
export const applySurfaceStyle = (
  style: SurfaceStyle,
  root: HTMLElement = document.documentElement
): void => {
  ensureStylesheet();
  root.setAttribute("data-surface-style", normalizeSurfaceStyle(style));
};

import { describe, expect, it } from "vitest";
import {
  applySurfaceStyle,
  DEFAULT_SURFACE_STYLE,
  normalizeSurfaceStyle,
  SURFACE_STYLESHEET,
} from "../../../src/common/preferences/surface-style";
import {
  DEFAULT_PERSONAL_PREFERENCES,
  normalizePersonalPreferences,
} from "../../../src/common/preferences/personal-preferences";

// Protects the promise the setting makes: glass is the default, a bad stored
// value never breaks the page, and glass always turns solid where it must.
describe("surface style", () => {
  it("defaults to glass", () => {
    expect(DEFAULT_SURFACE_STYLE).toBe("glass");
    expect(DEFAULT_PERSONAL_PREFERENCES.surfaceStyle).toBe("glass");
    expect(normalizePersonalPreferences({}).surfaceStyle).toBe("glass");
  });

  it("keeps known styles and reads anything else as the fallback", () => {
    expect(normalizeSurfaceStyle("frosted")).toBe("frosted");
    expect(normalizeSurfaceStyle("solid")).toBe("solid");
    expect(normalizeSurfaceStyle("neon")).toBe("glass");
    expect(normalizeSurfaceStyle(undefined, "solid")).toBe("solid");
    expect(
      normalizePersonalPreferences({ surfaceStyle: "frosted" }).surfaceStyle
    ).toBe("frosted");
  });

  it("writes the attribute and one stylesheet to the document", () => {
    applySurfaceStyle("frosted");
    applySurfaceStyle("solid");
    expect(document.documentElement.getAttribute("data-surface-style")).toBe(
      "solid"
    );
    expect(document.querySelectorAll("#ha-surface-style")).toHaveLength(1);
  });

  it("draws translucent styles only through the attribute, never for solid", () => {
    expect(SURFACE_STYLESHEET).toContain('html[data-surface-style="glass"]');
    expect(SURFACE_STYLESHEET).toContain('html[data-surface-style="frosted"]');
    expect(SURFACE_STYLESHEET).not.toContain(
      'html[data-surface-style="solid"]'
    );
  });

  it("turns glass solid for low stimulation, reduced transparency and no blur support", () => {
    expect(SURFACE_STYLESHEET).toContain(
      "html[data-surface-style][data-low-stimulation]"
    );
    expect(SURFACE_STYLESHEET).toContain(
      "@media (prefers-reduced-transparency: reduce)"
    );
    expect(SURFACE_STYLESHEET).toMatch(/@supports not \(\(backdrop-filter/);
    const solidBlocks =
      SURFACE_STYLESHEET.split("--ha-card-backdrop-filter: none !important")
        .length - 1;
    expect(solidBlocks).toBe(3);
  });
});

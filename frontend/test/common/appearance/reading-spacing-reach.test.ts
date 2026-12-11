import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readingOptionsToCss } from "../../../src/common/appearance/reading-options";

// Wider letter spacing (for dyslexia) can only reach text inside a component
// whose own style reads it through --ha-reading-letter-spacing; a literal
// value in a shadow root blocks it. This fails when a literal comes back.
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory()
      ? files(path)
      : path.endsWith(".ts")
        ? [path]
        : [];
  });

describe("wider letter spacing reaches every component", () => {
  it("reads every letter-spacing through the reading variable", () => {
    const offenders = files(join(__dirname, "../../../src")).flatMap((file) =>
      [
        ...readFileSync(file, "utf8").matchAll(
          /^\s*letter-spacing:\s*([^;{}]+);/gm
        ),
      ]
        .filter(
          (m) =>
            !/^(var\(\s*--ha-reading-letter-spacing\b|inherit)/.test(
              m[1].trim()
            )
        )
        .map((m) => `${file}: ${m[0].trim()}`)
    );
    expect(offenders).toEqual([]);
  });

  it("sets the variable the components read", () => {
    const css = readingOptionsToCss({
      bodyFont: "theme",
      headingFont: "theme",
      codeFont: "theme",
      headingWeight: 500,
      lineSpacing: "standard",
      wideSpacing: true,
    });
    expect(css).toContain("--ha-reading-letter-spacing: 0.12em !important;");
  });
});

import { describe, expect, it } from "vitest";
import { filterChipStage } from "../../src/components/ha-filter-chip-menu-stage";

// The stage decides whether the menu shows rows, placeholders, the error with
// Try again, or the no-match message. A wrong order would hide a failed read
// behind placeholders that never end.
describe("filterChipStage", () => {
  it("shows the error even while still marked as loading", () => {
    expect(filterChipStage(true, true, 0)).toBe("error");
    expect(filterChipStage(false, true, 5)).toBe("error");
  });

  it("shows placeholders while loading, never the no-match message", () => {
    expect(filterChipStage(true, false, 0)).toBe("loading");
  });

  it("shows rows or no match once loaded", () => {
    expect(filterChipStage(false, false, 3)).toBe("list");
    expect(filterChipStage(false, false, 0)).toBe("no-match");
  });
});

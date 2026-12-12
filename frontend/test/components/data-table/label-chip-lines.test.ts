import { describe, expect, it } from "vitest";
import { fitLabelChips } from "../../../src/components/data-table/ha-data-table-labels";

// Protects the phone rule of the label chips: they may take a second line
// before any of them hide behind +N, and +N always keeps its room on the last
// line, so a chip never runs under the row's buttons.
describe("fitLabelChips", () => {
  it("keeps today's one-line count on wide screens", () => {
    // 3 chips of 60 in 200 with gap 8: 60+8+60 = 128, a third needs 196 + room for +N.
    expect(fitLabelChips([60, 60, 60, 60], 30, 8, 200, 1)).toBe(2);
  });

  it("shows every chip when they fit in one line", () => {
    expect(fitLabelChips([50, 50], 30, 8, 200, 1)).toBe(2);
  });

  it("moves to a second line on a phone instead of hiding chips", () => {
    expect(fitLabelChips([90, 90, 90, 90], 48, 8, 200, 2)).toBe(4);
    // A fifth chip leaves +N on the second line, so only one fits beside it.
    expect(fitLabelChips([90, 90, 90, 90, 90], 48, 8, 200, 2)).toBe(3);
  });

  it("shows all chips across two lines when they fit", () => {
    expect(fitLabelChips([90, 90, 90], 48, 8, 200, 2)).toBe(3);
  });

  it("clamps a chip wider than the row to the row", () => {
    expect(fitLabelChips([400, 60], 48, 8, 200, 2)).toBe(2);
  });

  it("shows nothing in a row of no width", () => {
    expect(fitLabelChips([], 48, 8, 0, 2)).toBe(0);
  });
});

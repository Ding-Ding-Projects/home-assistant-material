import { describe, expect, it } from "vitest";
import {
  cardCountLine,
  cardSearch,
} from "../../../../../src/panels/lovelace/editor/card-editor/card-picker-search";

// The Add to dashboard search: a pattern from the pattern workbench decides by
// card name, plain text is left to the picker's own fuzzy search, and a broken
// pattern filters nothing.
const cards = [
  { name: "3D printer status" },
  { name: "3D printer controls" },
  { name: "3D printer status history" },
  { name: "Entities" },
];
const nameOf = (card: { name: string }) => card.name;

describe("cardSearch", () => {
  it("leaves empty and plain text to the picker", () => {
    expect(cardSearch(cards, "", nameOf).kind).toBe("empty");
    expect(cardSearch(cards, "   ", nameOf).kind).toBe("empty");
    expect(cardSearch(cards, "printer", nameOf).kind).toBe("plain");
  });

  it("tests a pattern against names, anchors and flags included", () => {
    const search = cardSearch(
      cards,
      "/^3d printer (status|controls)$/i",
      nameOf
    );
    expect(search).toEqual({
      kind: "pattern",
      matches: [cards[0], cards[1]],
    });
  });

  it("keeps case when the pattern has no i flag", () => {
    const search = cardSearch(cards, "/^3d printer/", nameOf);
    expect(search).toEqual({ kind: "pattern", matches: [] });
  });

  it("reports a pattern that cannot be used instead of filtering", () => {
    const search = cardSearch(cards, "/^3d printer (status|controls/i", nameOf);
    expect(search.kind).toBe("invalid");
  });
});

describe("cardCountLine", () => {
  it("counts every card when nothing is typed", () => {
    expect(cardCountLine("empty", 4, 4)).toEqual({
      key: "count",
      values: { count: 4 },
    });
  });

  it("says how many of all match", () => {
    expect(cardCountLine("plain", 2, 4).key).toBe("count_of");
    expect(cardCountLine("pattern", 2, 4)).toEqual({
      key: "count_pattern",
      values: { shown: 2, total: 4 },
    });
  });

  it("says every card is shown while the pattern is broken", () => {
    expect(cardCountLine("invalid", 4, 4)).toEqual({
      key: "count_all",
      values: { total: 4 },
    });
  });
});

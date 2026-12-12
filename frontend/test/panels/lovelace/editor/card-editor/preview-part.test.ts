import { describe, expect, it } from "vitest";
import {
  findPreviewPart,
  previewPartOf,
  previewScrollTop,
} from "../../../../../src/panels/lovelace/editor/card-editor/preview-part";

// The card editor's short preview window on a phone moves to the part of the
// card a setting changes.
describe("previewPartOf", () => {
  it("names the part a show switch changes", () => {
    expect(previewPartOf("show_chamber")).toBe("chamber");
    expect(previewPartOf("show_fans")).toBe("fans");
    expect(previewPartOf("image")).toBe("image");
  });
});

describe("previewScrollTop", () => {
  it("puts the part just under the label row", () => {
    // The part is 300 px below the window's top, which is scrolled 40 px.
    expect(previewScrollTop(400, 100, 40, 56)).toBe(284);
  });

  it("never scrolls above the top", () => {
    expect(previewScrollTop(110, 100, 0, 56)).toBe(0);
  });
});

describe("findPreviewPart", () => {
  it("finds a part inside a card's shadow root", () => {
    const root = document.createElement("div");
    const card = document.createElement("div");
    root.appendChild(card);
    const shadow = card.attachShadow({ mode: "open" });
    const inner = document.createElement("section");
    inner.dataset.previewPart = "fans";
    shadow.appendChild(inner);
    expect(findPreviewPart(root, "fans")).toBe(inner);
    expect(findPreviewPart(root, "lights")).toBeUndefined();
  });
});

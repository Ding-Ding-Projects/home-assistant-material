import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollRowIntoView } from "../../../../src/panels/config/automation/scroll-row-into-view";

// Bringing a step into view must move only the editor's scroller. The native
// scrollIntoView also scrolls the page behind a bottom sheet, which on
// iPhones throws the editor back to the top.
const rect = (top: number, bottom: number) =>
  ({
    top,
    bottom,
    left: 0,
    right: 0,
    width: 0,
    height: bottom - top,
  }) as DOMRect;

const setup = (rowTop: number, rowBottom: number, marginBottom = "0px") => {
  const scroller = document.createElement("div");
  scroller.style.overflowY = "auto";
  const row = document.createElement("div");
  row.style.scrollMarginBottom = marginBottom;
  scroller.append(row);
  document.body.append(scroller);
  scroller.getBoundingClientRect = () => rect(0, 800);
  row.getBoundingClientRect = () => rect(rowTop, rowBottom);
  const scrollBy = vi.fn();
  scroller.scrollBy = scrollBy as typeof scroller.scrollBy;
  const nativeScroll = vi.fn();
  row.scrollIntoView = nativeScroll;
  return { row, scrollBy, nativeScroll };
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("scrollRowIntoView", () => {
  it("leaves a row that is already visible where it is", () => {
    const { row, scrollBy, nativeScroll } = setup(100, 200);
    scrollRowIntoView(row);
    expect(scrollBy).not.toHaveBeenCalled();
    expect(nativeScroll).not.toHaveBeenCalled();
  });

  it("centres a row hidden behind the sheet by moving only the scroller", () => {
    // The sheet covers the bottom 400px, so 0 to 400 is visible.
    const { row, scrollBy, nativeScroll } = setup(500, 600, "400px");
    scrollRowIntoView(row);
    expect(nativeScroll).not.toHaveBeenCalled();
    expect(scrollBy).toHaveBeenCalledWith(
      expect.objectContaining({ top: 350 })
    );
  });

  it("aligns a row taller than the visible space to the top", () => {
    const { row, scrollBy } = setup(-300, 900, "400px");
    scrollRowIntoView(row);
    expect(scrollBy).toHaveBeenCalledWith(
      expect.objectContaining({ top: -300 })
    );
  });
});

import { describe, expect, it } from "vitest";
import "../../src/components/ha-sortable";

// The automation editor draws add-here slots between its rows. SortableJS's
// raw indexes count those slots too, so a moved row must be reported by its
// position among the draggable rows, or it lands in the wrong place.
const sortable = () =>
  document.createElement("ha-sortable") as HTMLElement &
    Record<string, (evt: Record<string, unknown>) => void>;

const capture = (el: HTMLElement, type: string) => {
  const seen: unknown[] = [];
  el.addEventListener(type, (ev) => seen.push((ev as CustomEvent).detail));
  return seen;
};

describe("ha-sortable", () => {
  it("reports moves by position among the draggable items", () => {
    const el = sortable();
    const moved = capture(el, "item-moved");
    el._handleUpdate({
      oldIndex: 0,
      newIndex: 4,
      oldDraggableIndex: 0,
      newDraggableIndex: 2,
    });
    expect(moved).toEqual([{ oldIndex: 0, newIndex: 2 }]);
  });

  it("reports adds and removes by draggable position", () => {
    const el = sortable();
    const added = capture(el, "item-added");
    const removed = capture(el, "item-removed");
    const item = Object.assign(document.createElement("div"), {
      sortableData: { action: "light.turn_on" },
    });
    el._handleAdd({ newIndex: 2, newDraggableIndex: 1, item });
    el._handleRemove({ oldIndex: 6, oldDraggableIndex: 3 });
    expect(added).toEqual([
      { index: 1, data: { action: "light.turn_on" }, item },
    ]);
    expect(removed).toEqual([{ index: 3 }]);
  });

  it("falls back to the raw indexes when no draggable index is given", () => {
    const el = sortable();
    const moved = capture(el, "item-moved");
    el._handleUpdate({ oldIndex: 1, newIndex: 3 });
    expect(moved).toEqual([{ oldIndex: 1, newIndex: 3 }]);
  });
});

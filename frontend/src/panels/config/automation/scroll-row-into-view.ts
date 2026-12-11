const parentInFlatTree = (element: Element): Element | null => {
  if (element.assignedSlot) {
    return element.assignedSlot;
  }
  if (element.parentElement) {
    return element.parentElement;
  }
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
};

const scrollContainer = (element: Element): Element | null => {
  for (
    let parent = parentInFlatTree(element);
    parent;
    parent = parentInFlatTree(parent)
  ) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === "auto" || overflowY === "scroll") {
      return parent;
    }
  }
  return null;
};

/**
 * Brings a row into the part of the editor that is visible above the bottom
 * sheet, which covers as much as the row's scroll-margin-bottom. A row already
 * there stays put; otherwise it is centered there, or aligned to the top when
 * it is taller than that space.
 *
 * Only the editor's own scroller moves. Element.scrollIntoView also scrolls
 * every ancestor, and on iPhones that includes the page behind a bottom
 * sheet, which then jumps to the top.
 */
export const scrollRowIntoView = (row: HTMLElement) => {
  const scroller = scrollContainer(row);
  const container = scroller?.getBoundingClientRect() ?? {
    top: 0,
    bottom: window.innerHeight,
  };
  const style = getComputedStyle(row);
  const visibleTop = container.top + (parseFloat(style.scrollMarginTop) || 0);
  const visibleBottom =
    container.bottom - (parseFloat(style.scrollMarginBottom) || 0);
  const { top, bottom } = row.getBoundingClientRect();
  if (top >= visibleTop && bottom <= visibleBottom) {
    return;
  }
  const behavior: ScrollBehavior = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)"
  ).matches
    ? "auto"
    : "smooth";
  const tall = bottom - top > visibleBottom - visibleTop;
  const offset = tall
    ? top - visibleTop
    : (top + bottom) / 2 - (visibleTop + visibleBottom) / 2;
  if (!scroller) {
    window.scrollBy({ top: offset, behavior });
    return;
  }
  scroller.scrollBy({ top: offset, behavior });
};

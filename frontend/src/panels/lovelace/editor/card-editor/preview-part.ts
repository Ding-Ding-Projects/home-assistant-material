/**
 * Moving the card editor's preview to the part of the card a setting changes.
 *
 * A card editor fires `preview-part` with a part name when a setting changes
 * one part of the card; an empty name means the whole card. The card marks
 * that part with `data-preview-part`. On a phone the preview is a short
 * window above the form, so the dialog scrolls that window to the part.
 */

declare global {
  interface HASSDomEvents {
    "preview-part": { part: string };
  }
}

/** The part a `show_…` switch of a card editor changes: `show_fans` is `fans`. */
export const previewPartOf = (key: string): string =>
  key.startsWith("show_") ? key.slice("show_".length) : key;

/**
 * Where the preview window scrolls so a part sits just under its top edge.
 * `partTop` and `boxTop` are the part's and the window's top on screen,
 * `scrollTop` how far the window is scrolled now, `gap` the room kept above
 * the part (the label row that stays at the top, and a little air).
 */
export const previewScrollTop = (
  partTop: number,
  boxTop: number,
  scrollTop: number,
  gap: number
): number => Math.max(0, Math.round(partTop - boxTop + scrollTop - gap));

/** Most elements looked at while searching the preview for a part. */
const SEARCH_LIMIT = 5000;

/**
 * The element marked with `data-preview-part="<part>"` inside `root`,
 * looking through the shadow roots of the cards it holds.
 */
export const findPreviewPart = (
  root: Element,
  part: string
): Element | undefined => {
  const selector = `[data-preview-part="${CSS.escape(part)}"]`;
  const queue: (Element | ShadowRoot)[] = [root];
  let seen = 0;
  while (queue.length && seen < SEARCH_LIMIT) {
    const node = queue.shift()!;
    const found = node.querySelector(selector);
    if (found) {
      return found;
    }
    for (const el of node.querySelectorAll("*")) {
      seen++;
      if (el.shadowRoot) {
        queue.push(el.shadowRoot);
      }
    }
    if (node instanceof Element && node.shadowRoot) {
      queue.push(node.shadowRoot);
    }
  }
  return undefined;
};

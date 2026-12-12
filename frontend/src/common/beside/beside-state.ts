import { BESIDE_FRAME_ATTRIBUTE } from "../../data/main_window";
import { getStorage } from "../decorators/storage";

/**
 * Pages beside: on a wide window a page can be opened beside the page in
 * use, in a side workspace on the right of the pane. Each page beside is the
 * same frontend at that page's address, shown without the rail and the tab
 * strip. Up to two pages sit beside at once, as tabs or one above the other,
 * and the workspace can also float over the page. On a narrow window the
 * pages beside open as a sheet from the bottom instead.
 *
 * This module is the saved model and the layout arithmetic. Nothing here
 * touches the page, so every rule can be tested alone.
 */

export const BESIDE_STORAGE_KEY = "pagesBeside";

/** Whether the tab menu offers Open beside. On unless turned off. */
export const BESIDE_MENU_STORAGE_KEY = "pagesBesideMenu";

/** At most this many pages sit beside at once. */
export const MAX_BESIDE = 2;

/** The share of the pane the side workspace takes before it is resized. */
export const DEFAULT_SIDE_FRACTION = 0.42;

/** The side workspace is never narrower than this. */
export const MIN_SIDE_WIDTH = 320;

/** The page in use keeps at least this much room beside the workspace. */
export const MIN_MAIN_WIDTH = 360;

/** The divider between the page and the workspace. */
export const SASH_WIDTH = 8;

/** Below this window width the pages beside open as a sheet. */
export const SPLIT_MIN_WINDOW = 900;

/** One keyboard step of the divider, and with Shift. */
export const SASH_STEP = 16;
export const SASH_STEP_LARGE = 64;

/** The share of two stacked pages the top one takes, within these bounds. */
export const MIN_SPLIT = 0.2;
export const MAX_SPLIT = 0.8;

/** The smallest floating window, and its first size. */
export const MIN_FLOAT_WIDTH = 280;
export const MIN_FLOAT_HEIGHT = 200;
export const DEFAULT_FLOAT = { x: -1, y: 120, width: 380, height: 300 };

/** The floating window keeps this far from the window edges. */
export const FLOAT_MARGIN = 8;

export interface BesidePage {
  id: string;
  /** The address of the page, with its query, on this instance. */
  path: string;
}

/** Two pages beside sit one above the other, or as tabs. */
export type BesideArrangement = "stacked" | "tabs";

export interface FloatRect {
  /** -1 means "not placed yet": the window is put near the right edge. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BesideState {
  pages: BesidePage[];
  /** The page beside that has the focus, or that a tab layout shows. */
  active?: string;
  /** The share of the pane the workspace takes, 0 to 1. */
  width: number;
  /** The share the top page takes when two are stacked. */
  split: number;
  arrangement: BesideArrangement;
  floating: boolean;
  float: FloatRect;
}

/** How the pages beside are shown right now. */
export type BesideMode = "split" | "float" | "sheet";

export const emptyBeside = (): BesideState => ({
  pages: [],
  width: DEFAULT_SIDE_FRACTION,
  split: 0.5,
  arrangement: "stacked",
  floating: false,
  float: { ...DEFAULT_FLOAT },
});

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * A page beside is always this instance's own frontend: an absolute path on
 * the same origin, never another site, a protocol-relative address or a
 * script address.
 */
export const isSafeBesidePath = (path: unknown): path is string =>
  typeof path === "string" &&
  path.length > 0 &&
  path.length <= 2000 &&
  path.startsWith("/") &&
  !path.startsWith("//") &&
  // No control characters or backslashes anywhere.
  ![...path].some((char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127 || char === "\\";
  });

/**
 * The address a frame beside loads. The demo routes with the hash, so a plain
 * path such as /map becomes the demo's own page with #/map after it; a path
 * that already has a hash, and every path outside the demo, stays as it is.
 */
export const besideFrameAddress = (
  path: string,
  hashRouting: boolean,
  basePath: string
): string => {
  if (!hashRouting || path.includes("#")) {
    return path;
  }
  const url = new URL(path, "http://beside.invalid");
  return `${basePath}${url.search}#${url.pathname}`;
};

/**
 * The path to keep for the page a frame shows. With hash routing the page is
 * in the hash, so that is kept, in the same form as any other path.
 */
export const besideRecordedPath = (
  location: { pathname: string; search: string; hash: string },
  hashRouting: boolean
): string => {
  const { pathname, search, hash } = location;
  if (hashRouting && hash.startsWith("#/")) {
    return hash.substring(1);
  }
  return `${pathname}${search}${hash}`;
};

const isSafeId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-z0-9_-]{1,40}$/i.test(id);

/** The saved state, made safe: anything unusable falls back to the default. */
export const normalizeBeside = (raw: unknown): BesideState => {
  const base = emptyBeside();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return base;
  }
  const value = raw as Record<string, unknown>;
  const seen = new Set<string>();
  const pages: BesidePage[] = [];
  if (Array.isArray(value.pages)) {
    value.pages.forEach((entry) => {
      if (!entry || typeof entry !== "object") {
        return;
      }
      const { id, path } = entry as Record<string, unknown>;
      if (isSafeId(id) && isSafeBesidePath(path) && !seen.has(id)) {
        seen.add(id);
        pages.push({ id, path });
      }
    });
  }
  const kept = pages.slice(-MAX_BESIDE);
  const float = (value.float ?? {}) as Record<string, unknown>;
  return {
    pages: kept,
    active:
      typeof value.active === "string" &&
      kept.some((page) => page.id === value.active)
        ? value.active
        : kept[0]?.id,
    width: isNumber(value.width) ? clamp(value.width, 0.05, 0.95) : base.width,
    split: isNumber(value.split) ? clampSplit(value.split) : base.split,
    arrangement: value.arrangement === "tabs" ? "tabs" : "stacked",
    floating: value.floating === true,
    float: {
      x: isNumber(float.x) ? float.x : base.float.x,
      y: isNumber(float.y) ? float.y : base.float.y,
      width: isNumber(float.width)
        ? Math.max(float.width, MIN_FLOAT_WIDTH)
        : base.float.width,
      height: isNumber(float.height)
        ? Math.max(float.height, MIN_FLOAT_HEIGHT)
        : base.float.height,
    },
  };
};

/**
 * Opens a page beside. A page already beside at the same address is focused,
 * not opened twice. With the workspace full, the oldest page that is not in
 * focus makes room.
 */
export const openBeside = (
  state: BesideState,
  path: string,
  id: string
): BesideState => {
  if (!isSafeBesidePath(path) || !isSafeId(id)) {
    return state;
  }
  const same = state.pages.find((page) => page.path === path);
  if (same) {
    return { ...state, active: same.id };
  }
  let pages = [...state.pages, { id, path }];
  while (pages.length > MAX_BESIDE) {
    const drop =
      pages.find((page) => page.id !== state.active && page.id !== id) ??
      pages[0];
    pages = pages.filter((page) => page !== drop);
  }
  return { ...state, pages, active: id };
};

/** Closes one page beside; the focus moves to the page left beside. */
export const closeBeside = (state: BesideState, id: string): BesideState => {
  const index = state.pages.findIndex((page) => page.id === id);
  if (index === -1) {
    return state;
  }
  const pages = state.pages.filter((page) => page.id !== id);
  const active =
    state.active === id ? (pages[index] ?? pages[index - 1])?.id : state.active;
  return { ...state, pages, active };
};

/** Closes every page beside and keeps the layout for the next one. */
export const closeAllBeside = (state: BesideState): BesideState => ({
  ...state,
  pages: [],
  active: undefined,
});

export const setActiveBeside = (state: BesideState, id: string): BesideState =>
  state.pages.some((page) => page.id === id) && state.active !== id
    ? { ...state, active: id }
    : state;

/** Records where a page beside went when it was used. */
export const setBesidePath = (
  state: BesideState,
  id: string,
  path: string
): BesideState => {
  if (!isSafeBesidePath(path)) {
    return state;
  }
  let changed = false;
  const pages = state.pages.map((page) => {
    if (page.id !== id || page.path === path) {
      return page;
    }
    changed = true;
    return { ...page, path };
  });
  return changed ? { ...state, pages } : state;
};

/**
 * Swaps a page beside with the page in use: the page in use moves beside,
 * and the caller goes to `navigateTo`.
 */
export const swapBeside = (
  state: BesideState,
  id: string,
  mainPath: string
): { state: BesideState; navigateTo?: string } => {
  const page = state.pages.find((entry) => entry.id === id);
  if (!page || !isSafeBesidePath(mainPath)) {
    return { state };
  }
  if (page.path === mainPath) {
    return { state };
  }
  return {
    state: {
      ...state,
      active: id,
      pages: state.pages.map((entry) =>
        entry.id === id ? { ...entry, path: mainPath } : entry
      ),
    },
    navigateTo: page.path,
  };
};

// ---- Layout ----

/** The narrowest pane that still has room for the page and the workspace. */
export const MIN_SPLIT_PANE = MIN_SIDE_WIDTH + MIN_MAIN_WIDTH + SASH_WIDTH;

/**
 * How the pages beside are shown: as a sheet on a narrow window or a pane
 * too narrow for both, floating when the person floated them, and otherwise
 * beside the page.
 */
export const besideMode = (
  windowWidth: number,
  paneWidth: number,
  floating: boolean
): BesideMode => {
  if (windowWidth < SPLIT_MIN_WINDOW || paneWidth < MIN_SPLIT_PANE) {
    return "sheet";
  }
  return floating ? "float" : "split";
};

/** The widest the workspace may be in a pane, keeping room for the page. */
export const maxPanelWidth = (paneWidth: number): number =>
  Math.max(MIN_SIDE_WIDTH, paneWidth - MIN_MAIN_WIDTH - SASH_WIDTH);

/** A workspace width in pixels, kept between its bounds. */
export const clampPanelWidth = (px: number, paneWidth: number): number =>
  Math.round(clamp(px, MIN_SIDE_WIDTH, maxPanelWidth(paneWidth)));

/** The workspace width in pixels for its saved share of the pane. */
export const panelWidthFor = (fraction: number, paneWidth: number): number =>
  clampPanelWidth(fraction * paneWidth, paneWidth);

/** The share of the pane to save for a workspace width. */
export const sideFractionFor = (px: number, paneWidth: number): number =>
  paneWidth > 0
    ? clampPanelWidth(px, paneWidth) / paneWidth
    : DEFAULT_SIDE_FRACTION;

/**
 * The workspace width after a drag of the divider. The workspace is on the
 * right, so moving the divider left (a negative `dx`) widens it.
 */
export const dragPanelWidth = (
  startPx: number,
  dx: number,
  paneWidth: number
): number => clampPanelWidth(startPx - dx, paneWidth);

/**
 * The workspace width after a key on the divider, or undefined for a key
 * that does nothing. Left widens the workspace (the divider moves left),
 * Right narrows it, Home makes it as wide as allowed and End as narrow.
 * In a right-to-left page the workspace is still on the right, so the
 * arrows keep moving the divider the way they point.
 */
export const keyPanelWidth = (
  px: number,
  key: string,
  large: boolean,
  paneWidth: number
): number | undefined => {
  const step = large ? SASH_STEP_LARGE : SASH_STEP;
  switch (key) {
    case "ArrowLeft":
      return clampPanelWidth(px + step, paneWidth);
    case "ArrowRight":
      return clampPanelWidth(px - step, paneWidth);
    case "Home":
      return maxPanelWidth(paneWidth);
    case "End":
      return MIN_SIDE_WIDTH;
    default:
      return undefined;
  }
};

export const clampSplit = (fraction: number): number =>
  clamp(fraction, MIN_SPLIT, MAX_SPLIT);

/** The stacked split after a key on its divider, or undefined. */
export const keySplit = (
  fraction: number,
  key: string,
  large: boolean
): number | undefined => {
  const step = large ? 0.15 : 0.05;
  switch (key) {
    case "ArrowUp":
      return clampSplit(fraction - step);
    case "ArrowDown":
      return clampSplit(fraction + step);
    case "Home":
      return MIN_SPLIT;
    case "End":
      return MAX_SPLIT;
    default:
      return undefined;
  }
};

/**
 * Keeps a floating window inside the browser window, at least its smallest
 * size and at most the window less its margins. A window not placed yet
 * goes near the right edge.
 */
export const clampFloat = (
  rect: FloatRect,
  viewport: { width: number; height: number }
): FloatRect => {
  const maxWidth = Math.max(MIN_FLOAT_WIDTH, viewport.width - 2 * FLOAT_MARGIN);
  const maxHeight = Math.max(
    MIN_FLOAT_HEIGHT,
    viewport.height - 2 * FLOAT_MARGIN
  );
  const width = Math.round(clamp(rect.width, MIN_FLOAT_WIDTH, maxWidth));
  const height = Math.round(clamp(rect.height, MIN_FLOAT_HEIGHT, maxHeight));
  const x = rect.x < 0 ? viewport.width - width - 32 : rect.x;
  return {
    width,
    height,
    x: Math.round(
      clamp(x, FLOAT_MARGIN, viewport.width - width - FLOAT_MARGIN)
    ),
    y: Math.round(
      clamp(rect.y, FLOAT_MARGIN, viewport.height - height - FLOAT_MARGIN)
    ),
  };
};

/** The floating window moved by the arrow keys. */
export const keyFloat = (
  rect: FloatRect,
  key: string,
  large: boolean,
  viewport: { width: number; height: number }
): FloatRect | undefined => {
  const step = large ? SASH_STEP_LARGE : SASH_STEP;
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  const move = moves[key];
  if (!move) {
    return undefined;
  }
  const placed = clampFloat(rect, viewport);
  return clampFloat(
    { ...placed, x: placed.x + move[0], y: placed.y + move[1] },
    viewport
  );
};

// ---- Saved values ----

export const readBeside = (): BesideState =>
  normalizeBeside(getStorage().getValue(BESIDE_STORAGE_KEY));

export const writeBeside = (state: BesideState): void =>
  getStorage().setValue(BESIDE_STORAGE_KEY, state);

/** Closes every page beside and forgets their layout. */
export const resetBeside = (): void =>
  getStorage().setValue(BESIDE_STORAGE_KEY, undefined);

export const readBesideMenu = (): boolean =>
  getStorage().getValue(BESIDE_MENU_STORAGE_KEY) !== false;

export const writeBesideMenu = (on: boolean): void =>
  getStorage().setValue(BESIDE_MENU_STORAGE_KEY, on);

/** A new id for a page beside. */
export const newBesideId = (): string =>
  `p${Date.now().toString(36)}${Math.floor(Math.random() * 1296)
    .toString(36)
    .padStart(2, "0")}`;

// ---- The frame of a page beside ----

export { BESIDE_FRAME_ATTRIBUTE };

/**
 * True inside the frame of a page beside: that page is shown without the
 * rail and the tab strip, and never opens pages beside of its own. Only a
 * frame on this same origin can be read, so no other site can ask for it.
 */
export const isBesideFrame = (): boolean => {
  try {
    return Boolean(
      window.self !== window.top &&
      window.frameElement?.hasAttribute(BESIDE_FRAME_ATTRIBUTE)
    );
  } catch (_err) {
    return false;
  }
};

// ---- Asking for a page beside ----

declare global {
  interface HASSDomEvents {
    /** Opens a page beside the page in use. */
    "hass-open-beside": { path: string };
  }
}

/** Asks the shell to open a page beside; it is ignored where none can be. */
export const requestOpenBeside = (path: string): void => {
  window.dispatchEvent(
    new CustomEvent("hass-open-beside", { detail: { path } })
  );
};

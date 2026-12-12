import { beforeEach, describe, expect, it } from "vitest";
import { getStorage } from "../../../src/common/decorators/storage";
import {
  besideFrameAddress,
  besideRecordedPath,
  BESIDE_MENU_STORAGE_KEY,
  BESIDE_STORAGE_KEY,
  DEFAULT_SIDE_FRACTION,
  MAX_SPLIT,
  MIN_FLOAT_HEIGHT,
  MIN_FLOAT_WIDTH,
  MIN_MAIN_WIDTH,
  MIN_SIDE_WIDTH,
  MIN_SPLIT,
  SASH_WIDTH,
  besideMode,
  clampFloat,
  clampPanelWidth,
  closeAllBeside,
  closeBeside,
  dragPanelWidth,
  emptyBeside,
  isSafeBesidePath,
  keyFloat,
  keyPanelWidth,
  keySplit,
  maxPanelWidth,
  normalizeBeside,
  openBeside,
  readBeside,
  readBesideMenu,
  resetBeside,
  setActiveBeside,
  setBesidePath,
  sideFractionFor,
  panelWidthFor,
  swapBeside,
  writeBeside,
  writeBesideMenu,
} from "../../../src/common/beside/beside-state";

// These rules decide what the side workspace holds and how wide it is. A
// mistake here would lose a page beside, squeeze the page in use to nothing
// or open another site in the frame, and none of it would show in a type
// check.

const two = () =>
  openBeside(
    openBeside(emptyBeside(), "/config/automation", "a"),
    "/logbook",
    "b"
  );

describe("which pages are beside", () => {
  it("opens a page and gives it the focus", () => {
    const state = openBeside(emptyBeside(), "/config/automation", "a");
    expect(state.pages).toEqual([{ id: "a", path: "/config/automation" }]);
    expect(state.active).toBe("a");
  });

  it("focuses a page already beside instead of opening it twice", () => {
    const state = openBeside(two(), "/config/automation", "c");
    expect(state.pages.map((page) => page.id)).toEqual(["a", "b"]);
    expect(state.active).toBe("a");
  });

  it("makes room by dropping the oldest page that is not in focus", () => {
    const focusedFirst = setActiveBeside(two(), "a");
    const state = openBeside(focusedFirst, "/history", "c");
    expect(state.pages.map((page) => page.id)).toEqual(["a", "c"]);
    expect(state.active).toBe("c");
  });

  it("never opens another site, a script or a protocol-relative address", () => {
    [
      "https://example.com/",
      "//example.com/x",
      ["java", "script:alert(1)"].join(""),
      "/x\\y",
      "/a\nb",
      "",
      "config",
    ].forEach((path) => {
      expect(isSafeBesidePath(path)).toBe(false);
      expect(openBeside(emptyBeside(), path, "a").pages).toEqual([]);
    });
    expect(isSafeBesidePath("/config/devices?domain=hue#top")).toBe(true);
  });

  it("moves the focus to the page left beside when one closes", () => {
    const state = closeBeside(two(), "b");
    expect(state.pages.map((page) => page.id)).toEqual(["a"]);
    expect(state.active).toBe("a");
    expect(closeBeside(state, "a").active).toBeUndefined();
  });

  it("closes every page but keeps the layout", () => {
    const wide = { ...two(), width: 0.6, arrangement: "tabs" as const };
    const state = closeAllBeside(wide);
    expect(state.pages).toEqual([]);
    expect(state.width).toBe(0.6);
    expect(state.arrangement).toBe("tabs");
  });

  it("records where a page beside went, and only to a safe address", () => {
    const moved = setBesidePath(two(), "a", "/config/automation/edit/1");
    expect(moved.pages[0].path).toBe("/config/automation/edit/1");
    expect(setBesidePath(moved, "a", "https://example.com")).toBe(moved);
    expect(setBesidePath(moved, "a", "/config/automation/edit/1")).toBe(moved);
  });

  it("swaps a page beside with the page in use", () => {
    const { state, navigateTo } = swapBeside(two(), "b", "/config/devices");
    expect(navigateTo).toBe("/logbook");
    expect(state.pages[1]).toEqual({ id: "b", path: "/config/devices" });
    expect(state.active).toBe("b");
    expect(swapBeside(two(), "b", "/logbook").navigateTo).toBeUndefined();
    expect(swapBeside(two(), "zz", "/x").navigateTo).toBeUndefined();
  });
});

describe("the saved state", () => {
  it("falls back to the default for anything unusable", () => {
    expect(normalizeBeside(undefined)).toEqual(emptyBeside());
    expect(normalizeBeside("x")).toEqual(emptyBeside());
    const state = normalizeBeside({
      pages: [
        { id: "a", path: "/one" },
        { id: "a", path: "/again" },
        { id: "bad id!", path: "/two" },
        { id: "c", path: "https://example.com" },
        { id: "d", path: "/three" },
        { id: "e", path: "/four" },
      ],
      active: "missing",
      width: 4,
      split: -1,
      arrangement: "grid",
      floating: "yes",
      float: { x: 10, y: "no", width: 10, height: 900 },
    });
    expect(state.pages.map((page) => page.id)).toEqual(["d", "e"]);
    expect(state.active).toBe("d");
    expect(state.width).toBe(0.95);
    expect(state.split).toBe(MIN_SPLIT);
    expect(state.arrangement).toBe("stacked");
    expect(state.floating).toBe(false);
    expect(state.float).toEqual({
      x: 10,
      y: 120,
      width: MIN_FLOAT_WIDTH,
      height: 900,
    });
  });

  describe("in storage", () => {
    beforeEach(() => {
      getStorage().setValue(BESIDE_STORAGE_KEY, undefined);
      getStorage().setValue(BESIDE_MENU_STORAGE_KEY, undefined);
    });

    it("comes back after a reload and is forgotten by a reset", () => {
      writeBeside({ ...two(), floating: true });
      expect(readBeside().pages).toHaveLength(2);
      expect(readBeside().floating).toBe(true);
      resetBeside();
      expect(readBeside()).toEqual(emptyBeside());
    });

    it("offers Open beside until it is turned off", () => {
      expect(readBesideMenu()).toBe(true);
      writeBesideMenu(false);
      expect(readBesideMenu()).toBe(false);
      writeBesideMenu(true);
      expect(readBesideMenu()).toBe(true);
    });
  });
});

describe("the layout", () => {
  it("is a sheet on a narrow window or a pane too narrow for both", () => {
    expect(besideMode(800, 780, false)).toBe("sheet");
    expect(besideMode(1440, 600, false)).toBe("sheet");
    expect(besideMode(1440, 1300, false)).toBe("split");
    expect(besideMode(1440, 1300, true)).toBe("float");
    expect(besideMode(600, 580, true)).toBe("sheet");
  });

  it("keeps the workspace and the page in use above their smallest widths", () => {
    const pane = 1300;
    expect(maxPanelWidth(pane)).toBe(pane - MIN_MAIN_WIDTH - SASH_WIDTH);
    expect(clampPanelWidth(100, pane)).toBe(MIN_SIDE_WIDTH);
    expect(clampPanelWidth(5000, pane)).toBe(maxPanelWidth(pane));
    expect(panelWidthFor(DEFAULT_SIDE_FRACTION, 1000)).toBe(420);
    // A saved share follows the window, within the bounds.
    expect(panelWidthFor(0.9, 1000)).toBe(maxPanelWidth(1000));
    expect(sideFractionFor(500, 1000)).toBe(0.5);
    expect(sideFractionFor(500, 0)).toBe(DEFAULT_SIDE_FRACTION);
  });

  it("widens the workspace when the divider is dragged left", () => {
    expect(dragPanelWidth(400, -50, 1300)).toBe(450);
    expect(dragPanelWidth(400, 50, 1300)).toBe(350);
    expect(dragPanelWidth(400, 500, 1300)).toBe(MIN_SIDE_WIDTH);
  });

  it("moves the divider with the keys", () => {
    expect(keyPanelWidth(400, "ArrowLeft", false, 1300)).toBe(416);
    expect(keyPanelWidth(400, "ArrowRight", true, 1300)).toBe(336);
    expect(keyPanelWidth(400, "Home", false, 1300)).toBe(maxPanelWidth(1300));
    expect(keyPanelWidth(400, "End", false, 1300)).toBe(MIN_SIDE_WIDTH);
    expect(keyPanelWidth(400, "a", false, 1300)).toBeUndefined();
  });

  it("keeps two stacked pages within their bounds", () => {
    expect(keySplit(0.5, "ArrowUp", false)).toBeCloseTo(0.45);
    expect(keySplit(0.5, "ArrowDown", true)).toBeCloseTo(0.65);
    expect(keySplit(0.75, "ArrowDown", true)).toBe(MAX_SPLIT);
    expect(keySplit(0.5, "Home", false)).toBe(MIN_SPLIT);
    expect(keySplit(0.5, "x", false)).toBeUndefined();
  });

  it("keeps a floating page inside the window", () => {
    const viewport = { width: 1440, height: 860 };
    // Not placed yet: near the right edge, as drawn.
    expect(
      clampFloat({ x: -1, y: 120, width: 380, height: 300 }, viewport)
    ).toEqual({ x: 1028, y: 120, width: 380, height: 300 });
    // Dragged off the window: pulled back in.
    expect(
      clampFloat({ x: 5000, y: -40, width: 380, height: 300 }, viewport)
    ).toEqual({ x: 1052, y: 8, width: 380, height: 300 });
    // A window smaller than the page: the page shrinks to fit.
    expect(
      clampFloat({ x: 0, y: 0, width: 2000, height: 2000 }, viewport)
    ).toEqual({ x: 8, y: 8, width: 1424, height: 844 });
    expect(
      clampFloat({ x: 0, y: 0, width: 10, height: 10 }, viewport)
    ).toMatchObject({ width: MIN_FLOAT_WIDTH, height: MIN_FLOAT_HEIGHT });
    expect(
      keyFloat(
        { x: 100, y: 100, width: 380, height: 300 },
        "ArrowDown",
        true,
        viewport
      )
    ).toMatchObject({ x: 100, y: 164 });
    expect(
      keyFloat({ x: 100, y: 100, width: 380, height: 300 }, "q", true, viewport)
    ).toBeUndefined();
  });
});

describe("besideFrameAddress", () => {
  it("keeps the path outside the demo", () => {
    expect(besideFrameAddress("/map?x=1", false, "/demo/")).toBe("/map?x=1");
  });

  it("moves the path into the hash in the demo", () => {
    expect(besideFrameAddress("/map", true, "/repo/demo/")).toBe(
      "/repo/demo/#/map"
    );
    expect(besideFrameAddress("/config/areas?tab=2", true, "/demo/")).toBe(
      "/demo/?tab=2#/config/areas"
    );
  });

  it("keeps a demo path that already has a hash", () => {
    expect(besideFrameAddress("/demo/#/energy", true, "/demo/")).toBe(
      "/demo/#/energy"
    );
  });
});

describe("besideRecordedPath", () => {
  it("keeps the whole address without hash routing", () => {
    expect(
      besideRecordedPath({ pathname: "/map", search: "?a=1", hash: "" }, false)
    ).toBe("/map?a=1");
  });

  it("keeps the page in the hash with hash routing", () => {
    expect(
      besideRecordedPath(
        { pathname: "/demo/", search: "?v=7", hash: "#/map/0" },
        true
      )
    ).toBe("/map/0");
  });

  it("keeps the address when the hash holds no page", () => {
    expect(
      besideRecordedPath({ pathname: "/demo/", search: "", hash: "" }, true)
    ).toBe("/demo/");
  });
});

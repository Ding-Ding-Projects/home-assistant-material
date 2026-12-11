import { describe, expect, it, vi } from "vitest";

const setValue = vi.fn();
vi.mock("../../../src/common/decorators/storage", () => ({
  getStorage: () => ({ setValue }),
}));
vi.mock("../../../src/common/appearance/appearance-session", () => ({
  reloadAppearance: vi.fn(),
}));

const { restoreHistoryEntry } =
  await import("../../../src/common/history/restore-history");

const entry = (subject: string, kept: boolean, before?: string) =>
  ({ id: "1", subject, page: "/", at: 0, kept, before, after: "{}" }) as any;

// Undo from the dialog and the page panel now share this; it must never write
// a subject whose value is not kept (locks hold credentials) and must put
// accessibility back under its own storage key.
describe("restoreHistoryEntry", () => {
  it("puts accessibility back under its own key", () => {
    setValue.mockClear();
    expect(
      restoreHistoryEntry(entry("accessibility", true, '{"x":1}'), "before")
    ).toBe(true);
    expect(setValue).toHaveBeenCalledWith("accessibilityTools", { x: 1 });
  });

  it("never writes a subject that is not kept", () => {
    setValue.mockClear();
    expect(restoreHistoryEntry(entry("tabLocks", true, "{}"), "before")).toBe(
      false
    );
    expect(restoreHistoryEntry(entry("tabs", false, "[]"), "before")).toBe(
      false
    );
    expect(setValue).not.toHaveBeenCalled();
  });

  it("refuses a stored value it cannot read", () => {
    setValue.mockClear();
    expect(
      restoreHistoryEntry(entry("tabs", true, "{not json"), "before")
    ).toBe(false);
    expect(setValue).not.toHaveBeenCalled();
  });
});

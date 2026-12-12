import { describe, expect, it } from "vitest";
import { cardPreviewNotice } from "../../../../../src/panels/lovelace/editor/card-editor/card-preview-notice";

const known = (entityId: string) => entityId === "light.kitchen";

// The notice decides whether the preview says no entity is picked (and Save
// is off) or that the picked entity is gone, so a wrong answer either blocks
// saving a working card or hides a broken one.
describe("cardPreviewNotice", () => {
  it("asks for an entity on a card that shows one", () => {
    expect(cardPreviewNotice({ type: "tile" }, known)).toBe("no_entity");
    expect(cardPreviewNotice({ type: "tile", entity: "" }, known)).toBe(
      "no_entity"
    );
  });

  it("says nothing for a card that needs no entity", () => {
    expect(cardPreviewNotice({ type: "markdown" }, known)).toBeUndefined();
    expect(cardPreviewNotice({ type: "vertical-stack" }, known)).toBe(
      undefined
    );
  });

  it("reports an entity that is not in Home Assistant", () => {
    expect(
      cardPreviewNotice({ type: "tile", entity: "light.gone" }, known)
    ).toBe("entity_missing");
    expect(
      cardPreviewNotice({ type: "custom:thing", entity: "light.gone" }, known)
    ).toBe("entity_missing");
  });

  it("is quiet for an entity that exists", () => {
    expect(
      cardPreviewNotice({ type: "tile", entity: "light.kitchen" }, known)
    ).toBeUndefined();
  });
});

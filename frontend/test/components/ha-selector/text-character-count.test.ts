import { describe, expect, it } from "vitest";
import { characterCount } from "../../../src/components/ha-selector/text-character-count";

// The count under a text field with a length limit, such as an 8 character
// access code.
describe("characterCount", () => {
  it("shows nothing for a field without a limit", () => {
    expect(characterCount("abc", undefined)).toBeUndefined();
    expect(characterCount("abc", 0)).toBeUndefined();
  });

  it("counts what is typed against the limit", () => {
    expect(characterCount("1234", 8)).toEqual({
      count: 4,
      max: 8,
      full: false,
    });
    expect(characterCount("12345678", 8)).toEqual({
      count: 8,
      max: 8,
      full: true,
    });
  });

  it("treats an empty or missing value as nothing typed", () => {
    expect(characterCount(undefined, 8)).toEqual({
      count: 0,
      max: 8,
      full: false,
    });
  });

  it("counts an emoji as one character", () => {
    expect(characterCount("a😀", 8)?.count).toBe(2);
  });
});

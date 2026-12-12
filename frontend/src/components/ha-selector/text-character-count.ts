export interface CharacterCount {
  count: number;
  max: number;
  /** Every character the field takes has been typed. */
  full: boolean;
}

/**
 * The count shown under a text field that takes at most `max` characters, or
 * undefined when the field has no such limit. Characters are counted as the
 * person sees them, so an emoji counts once.
 */
export const characterCount = (
  value: unknown,
  max: number | undefined
): CharacterCount | undefined => {
  if (!max || max < 1) {
    return undefined;
  }
  const text = typeof value === "string" ? value : "";
  const count = [...text].length;
  return { count, max, full: count >= max };
};

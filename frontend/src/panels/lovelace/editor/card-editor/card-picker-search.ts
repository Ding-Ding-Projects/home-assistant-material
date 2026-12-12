import { matchesAny, regexQuery } from "../../../../common/regex/filter";

/**
 * How the Add to dashboard search reads its text. Plain text keeps the
 * picker's own fuzzy search over names, types and descriptions. A pattern
 * (`/pattern/flags`, as the pattern workbench writes it) is tested against
 * card names as written. A pattern that cannot be used filters nothing, so
 * every card stays listed while the field says what is wrong with it.
 */
export type CardSearch<T> =
  | { kind: "empty" }
  | { kind: "plain" }
  | { kind: "pattern"; matches: T[] }
  | { kind: "invalid"; error: string };

export const cardSearch = <T>(
  items: readonly T[],
  raw: string | null | undefined,
  nameOf: (item: T) => string
): CardSearch<T> => {
  const text = (raw ?? "").trim();
  if (!text) {
    return { kind: "empty" };
  }
  const query = regexQuery(text);
  if (!query) {
    return { kind: "plain" };
  }
  if (query.error) {
    return { kind: "invalid", error: query.error };
  }
  return {
    kind: "pattern",
    matches: items.filter((item) => matchesAny(query, [nameOf(item)])),
  };
};

/** The line under the search that counts the cards, as a key and its values. */
export const cardCountLine = (
  kind: CardSearch<unknown>["kind"],
  shown: number,
  total: number
): { key: string; values: Record<string, number> } => {
  switch (kind) {
    case "empty":
      return { key: "count", values: { count: total } };
    case "invalid":
      return { key: "count_all", values: { total } };
    case "pattern":
      return { key: "count_pattern", values: { shown, total } };
    default:
      return { key: "count_of", values: { shown, total } };
  }
};

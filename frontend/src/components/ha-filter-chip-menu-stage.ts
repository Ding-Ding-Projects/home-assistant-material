export type FilterChipStage = "list" | "loading" | "error" | "no-match";

/**
 * Which body a filter chip menu shows. An error wins over loading, so a failed
 * read never looks like it is still loading; a search that matches nothing
 * only counts once the rows are there.
 */
export const filterChipStage = (
  loading: boolean,
  error: boolean,
  shown: number
): FilterChipStage =>
  error ? "error" : loading ? "loading" : shown ? "list" : "no-match";

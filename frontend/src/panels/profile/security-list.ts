import { searchMatcher } from "../../common/regex/filter";
import type { RefreshToken } from "../../data/refresh_token";

export type SecurityListKind = "normal" | "long_lived_access_token";
export type Scope = "selected" | "others" | "all";

export const filterRecords = (
  records: RefreshToken[],
  query: string,
  name: (record: RefreshToken) => string
) => {
  const matches = searchMatcher(query);
  return records.filter((record) =>
    matches(
      name(record),
      record.client_id,
      record.last_used_ip,
      record.created_at,
      record.last_used_at
    )
  );
};

export const targetsFor = (
  records: RefreshToken[],
  kind: SecurityListKind,
  scope: Scope,
  selected: ReadonlySet<string>
) =>
  records.filter(
    (record) =>
      record.type === kind &&
      !record.is_current &&
      (scope !== "selected" || selected.has(record.id))
  );

// Keep the connection available for retries. The caller logs out locally
// only after all requested remote sessions have been removed.
export const revokeRecords = async (
  records: RefreshToken[],
  revoke: (id: string) => Promise<unknown>
) => {
  const failed = new Set<string>();
  for (const record of records) {
    try {
      // Serialize mutations to avoid flooding the authentication socket.
      // eslint-disable-next-line no-await-in-loop
      await revoke(record.id);
    } catch {
      failed.add(record.id);
    }
  }
  return failed;
};

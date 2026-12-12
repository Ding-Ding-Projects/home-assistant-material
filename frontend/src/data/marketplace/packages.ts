import type { HomeAssistant } from "../../types";

type CallWS = Pick<HomeAssistant, "callWS">;

export type InstalledPackageState = "idle" | "updating" | "restart" | "failed";

// A package that was installed from a file and names where its updates are
export interface InstalledPackage {
  key: string;
  kind: string;
  name: string;
  title: string;
  version: string;
  // Set when a newer version is on offer
  latest_version: string | null;
  notes: string | null;
  auto_update: boolean;
  state: InstalledPackageState;
  error: string | null;
  update_url: string;
  // When the package index was last read, ISO 8601; unset until the first check
  checked_at?: string | null;
}

export type PackageStatus =
  "up_to_date" | "available" | "updating" | "restart" | "failed";

// The one word shown beside a package's name. A failed update that is still
// offered says it failed, so the person knows why Try again is there.
export const packageStatus = (pkg: InstalledPackage): PackageStatus => {
  if (pkg.state === "updating") {
    return "updating";
  }
  if (pkg.state === "restart") {
    return "restart";
  }
  if (pkg.state === "failed") {
    return "failed";
  }
  return pkg.latest_version ? "available" : "up_to_date";
};

// Where a package comes from, short enough for one line: the repository name
// for an index on GitHub, otherwise the host of the index.
export const packageSourceLabel = (updateUrl: string): string => {
  let url: URL;
  try {
    url = new URL(updateUrl);
  } catch (_err) {
    return "";
  }
  const parts = url.pathname.split("/").filter(Boolean);
  if (
    (url.hostname === "github.com" ||
      url.hostname === "raw.githubusercontent.com") &&
    parts.length >= 2
  ) {
    return parts[1];
  }
  if (url.hostname.endsWith(".github.io") && parts.length >= 1) {
    return parts[0];
  }
  return url.hostname;
};

// The newest of the packages' last checks, or undefined before any check
export const lastPackageCheck = (
  packages: InstalledPackage[]
): string | undefined =>
  packages
    .map((pkg) => pkg.checked_at)
    .filter((value): value is string => !!value)
    .sort()
    .pop();

export const fetchInstalledPackages = (hass: CallWS) =>
  hass.callWS<InstalledPackage[]>({ type: "marketplace/packages/list" });

export const setPackageAutoUpdate = (
  hass: CallWS,
  key: string,
  enabled: boolean
) =>
  hass.callWS<unknown>({
    type: "marketplace/packages/auto_update",
    key,
    enabled,
  });

export const checkPackageUpdate = (hass: CallWS, key: string) =>
  hass.callWS<InstalledPackage>({ type: "marketplace/packages/check", key });

export const installPackageUpdate = (hass: CallWS, key: string) =>
  hass.callWS<InstalledPackage>({ type: "marketplace/packages/update", key });

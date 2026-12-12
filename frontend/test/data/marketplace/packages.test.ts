import { describe, expect, it } from "vitest";
import type { InstalledPackage } from "../../../src/data/marketplace/packages";
import {
  lastPackageCheck,
  packageSourceLabel,
  packageStatus,
} from "../../../src/data/marketplace/packages";

// Protects what the list of packages installed from a file says about each
// one: the status word beside its name, where it comes from, and when the
// Marketplace last looked for a newer version.

const pkg = (changes: Partial<InstalledPackage> = {}): InstalledPackage => ({
  key: "integration:bin_day",
  kind: "integration",
  name: "bin_day",
  title: "Bin day",
  version: "1.0.0",
  latest_version: null,
  notes: null,
  auto_update: true,
  state: "idle",
  error: null,
  update_url:
    "https://raw.githubusercontent.com/example/home-assistant-integrations/main/index.json",
  ...changes,
});

describe("packageStatus", () => {
  it("is up to date without an offer, and available with one", () => {
    expect(packageStatus(pkg())).toBe("up_to_date");
    expect(packageStatus(pkg({ latest_version: "1.1.0" }))).toBe("available");
  });

  it("reports a running, finished or failed update before an offer", () => {
    expect(
      packageStatus(pkg({ state: "updating", latest_version: "1.1.0" }))
    ).toBe("updating");
    expect(packageStatus(pkg({ state: "restart" }))).toBe("restart");
    expect(
      packageStatus(pkg({ state: "failed", latest_version: "1.1.0" }))
    ).toBe("failed");
  });
});

describe("packageSourceLabel", () => {
  it("names the repository for an index on GitHub", () => {
    expect(packageSourceLabel(pkg().update_url)).toBe(
      "home-assistant-integrations"
    );
    expect(
      packageSourceLabel(
        "https://github.com/example/packages/releases/latest/download/index.json"
      )
    ).toBe("packages");
    expect(
      packageSourceLabel("https://example.github.io/packs/index.json")
    ).toBe("packs");
  });

  it("falls back to the host, and to nothing for a broken address", () => {
    expect(packageSourceLabel("https://packages.example.com/index.json")).toBe(
      "packages.example.com"
    );
    expect(packageSourceLabel("not a url")).toBe("");
  });
});

describe("lastPackageCheck", () => {
  it("takes the newest check and ignores packages never checked", () => {
    expect(lastPackageCheck([pkg(), pkg({ checked_at: null })])).toBe(
      undefined
    );
    expect(
      lastPackageCheck([
        pkg({ checked_at: "2026-11-24T08:10:00+00:00" }),
        pkg({ checked_at: null }),
        pkg({ checked_at: "2026-11-24T02:10:00+00:00" }),
      ])
    ).toBe("2026-11-24T08:10:00+00:00");
  });
});

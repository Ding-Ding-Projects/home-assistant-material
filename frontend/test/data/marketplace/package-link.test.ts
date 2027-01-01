import { describe, expect, it, vi } from "vitest";
import {
  installConfirmedPackage,
  packageLinkError,
  packageRepositoryUrl,
  resolvePackageLink,
} from "../../../src/data/marketplace/package-link";

const url = "https://github.com/example/Smart_Home";
const pkg = {
  kind: "integration",
  name: "sample",
  title: "Sample",
  version: "2.0",
  sha256: "a".repeat(64),
  notes: "A new release",
};

describe("Package links", () => {
  it("resolves shorthand without installing, then sends only the reviewed identity", async () => {
    const callWS = vi.fn().mockResolvedValueOnce({ packages: [pkg] });
    const result = await resolvePackageLink({ callWS }, "example/Smart_Home");
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS).toHaveBeenCalledWith({
      type: "marketplace/packages/resolve",
      url,
    });
    await installConfirmedPackage({ callWS }, url, result.packages[0]);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "marketplace/packages/install_link",
      url,
      kind: "integration",
      name: "sample",
      version: "2.0",
      sha256: pkg.sha256,
      confirmed: true,
    });
  });

  it.each([
    "http://github.com/example/a",
    "https://github.com.example.org/example/a",
    "https://user@github.com/example/a",
    "https://github.com:443/example/a",
    "example/a/",
    "example/a?test",
    "example/a#test",
    "example/a%20",
    "example/..",
    "example/.",
    "-example/a",
    "example-/a",
    "example/a/tree/main",
    "x".repeat(40) + "/a",
    "example/" + "x".repeat(101),
  ])("rejects %s before either request", async (input) => {
    const callWS = vi.fn();
    expect(packageRepositoryUrl(input)).toBeUndefined();
    await expect(resolvePackageLink({ callWS }, input)).rejects.toMatchObject({
      code: "package_link_invalid",
    });
    await expect(
      installConfirmedPackage({ callWS }, input, pkg)
    ).rejects.toMatchObject({ code: "package_link_invalid" });
    expect(callWS).not.toHaveBeenCalled();
  });

  it("uses local messages even when the server supplies raw text", () => {
    expect(
      packageLinkError({ code: "package_link_mismatch", message: "raw" })
    ).toBe("changed");
    expect(packageLinkError({ code: "package_link_unavailable" })).toBe(
      "access"
    );
    expect(packageLinkError({ message: "raw" })).toBe("failed");
  });
});

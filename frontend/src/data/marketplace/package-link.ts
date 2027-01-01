import type { HomeAssistant } from "../../types";

type Api = Pick<HomeAssistant, "callWS">;

export interface PackagePreview {
  kind: string;
  name: string;
  title: string;
  version: string;
  sha256: string;
  notes: string | null;
}

export interface PackageReceipt {
  name: string;
  version: string;
  restart_required: boolean;
}

// Match the entire input before URL parsing can normalize paths or credentials.
export const packageRepositoryUrl = (input: string): string | undefined => {
  const match =
    /^(?:https:\/\/github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\/([A-Za-z0-9_.-]{1,100})$/.exec(
      input
    );
  if (!match || match[2] === "." || match[2] === "..") {
    return undefined;
  }
  return `https://github.com/${match[1]}/${match[2]}`;
};

const checkedUrl = (input: string) => {
  const url = packageRepositoryUrl(input);
  if (!url) {
    throw Object.assign(new Error("Invalid package repository"), {
      code: "package_link_invalid",
    });
  }
  return url;
};

export const resolvePackageLink = async (api: Api, input: string) =>
  api.callWS<{ packages: PackagePreview[] }>({
    type: "marketplace/packages/resolve",
    url: checkedUrl(input),
  });

export const installConfirmedPackage = async (
  api: Api,
  input: string,
  { kind, name, version, sha256 }: PackagePreview
) =>
  api.callWS<PackageReceipt>({
    type: "marketplace/packages/install_link",
    url: checkedUrl(input),
    kind,
    name,
    version,
    sha256,
    confirmed: true,
  });

export const packageLinkError = (err: unknown) => {
  switch ((err as { code?: unknown } | null)?.code) {
    case "package_link_invalid":
      return "invalid";
    case "package_link_invalid_index":
      return "index";
    case "package_link_mismatch":
    case "upload_package_download_checksum":
      return "changed";
    case "package_link_conflict":
      return "conflict";
    case "package_link_warning_required":
    case "package_link_confirmation_required":
      return "warning";
    case "upload_too_large":
      return "large";
    case "github_not_connected":
    case "github_rate_limited":
    case "package_link_unavailable":
      return "access";
    default:
      return "failed";
  }
};

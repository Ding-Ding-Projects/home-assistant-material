import type { HomeAssistant } from "../types";
import type { RegistryKind } from "./registry_storage";

/**
 * The registry manager: the accounts signed in to container registries, their
 * repositories, making and deleting them, and the guided sign-in.
 *
 * Every command lives in the registry_storage integration and is for
 * administrators only. Keep every name in this one block: a test here and the
 * contract test in Core check the same list. No command carries a password or
 * a token; signing in happens only in the integration's config flow, which the
 * guided sign-in drives step by step.
 */
export const REGISTRY_MANAGER_WS = {
  overview: "registry_storage/manager/overview",
  lookup: "registry_storage/manager/lookup",
  repositories: "registry_storage/manager/repositories",
  repository: "registry_storage/manager/repository",
  create: "registry_storage/manager/create",
  visibility: "registry_storage/manager/visibility",
  describe: "registry_storage/manager/describe",
  delete: "registry_storage/manager/delete",
  assign: "registry_storage/manager/assign",
} as const;

/** The keys each command takes besides its type, as Core's schemas accept them. */
export const REGISTRY_MANAGER_KEYS: Record<
  keyof typeof REGISTRY_MANAGER_WS,
  string[]
> = {
  overview: [],
  lookup: ["registry", "username"],
  repositories: ["entry_id"],
  repository: ["entry_id", "repository"],
  create: ["description", "entry_id", "name", "private"],
  visibility: ["entry_id", "private", "repository"],
  describe: ["description", "entry_id", "repository"],
  delete: ["confirm", "entry_id", "repository"],
  assign: ["camera", "entry_id", "purpose", "repository"],
};

/** Docker Hub keeps short descriptions to this many characters. */
export const REPOSITORY_DESCRIPTION_MAX = 100;

/** The token name the guided sign-in suggests, so the owner can find it later. */
export const SUGGESTED_TOKEN_NAME = "home-assistant-storage";

export interface RegistryCapabilities {
  list_repositories: boolean;
  create_repository: boolean;
  set_visibility: boolean;
  set_description: boolean;
  delete_repository: boolean;
  /** How a new repository starts when the registry decides; null when it varies. */
  new_repositories_private: boolean | null;
}

export interface RegistryAccount {
  entry_id: string;
  title: string;
  registry: RegistryKind;
  address: string | null;
  username: string;
  state: string;
  loaded: boolean;
  default_repository: string;
  backups_repository: string | null;
  camera_repositories: Record<string, string>;
  capabilities: RegistryCapabilities;
  token_page: string | null;
}

export interface RegistryOverview {
  places: RegistryAccount[];
  registries: Record<
    RegistryKind,
    { capabilities: RegistryCapabilities; token_page: string | null }
  >;
}

export type RepositoryPurpose = "default" | "backups" | "camera";

export interface RepositoryUse {
  purpose: RepositoryPurpose;
  camera?: string;
}

export interface ManagedRepository {
  /** account/name, lower case. */
  name: string;
  /** null when the registry does not say. */
  private: boolean | null;
  description: string | null;
  updated_at: string | null;
  web_url: string | null;
  settings_url: string | null;
  pull_count: number | null;
  uses: RepositoryUse[];
}

export interface RepositoryList {
  repositories: ManagedRepository[];
  /** False when the registry could not, or cannot, list the account. */
  listed: boolean;
  reason: string | null;
}

export type RepositoryLock = "ours" | "other" | "foreign" | "none";

export interface RepositoryDetail {
  repository: string;
  lock: RepositoryLock;
  tags: number;
  public: boolean | null;
  objects: number | null;
  stored_bytes: number | null;
  uses: RepositoryUse[];
}

export interface AccountLookup {
  found: boolean;
  kind: "user" | "organization" | null;
  display_name: string | null;
  joined: string | null;
  web_url: string | null;
}

export const fetchRegistryOverview = (hass: HomeAssistant) =>
  hass.callWS<RegistryOverview>({ type: REGISTRY_MANAGER_WS.overview });

export const lookupRegistryAccount = (
  hass: HomeAssistant,
  registry: RegistryKind,
  username: string
) =>
  hass.callWS<AccountLookup>({
    type: REGISTRY_MANAGER_WS.lookup,
    registry,
    username,
  });

export const fetchManagedRepositories = (
  hass: HomeAssistant,
  entryId: string
) =>
  hass.callWS<RepositoryList>({
    type: REGISTRY_MANAGER_WS.repositories,
    entry_id: entryId,
  });

export const fetchRepositoryDetail = (
  hass: HomeAssistant,
  entryId: string,
  repository: string
) =>
  hass.callWS<RepositoryDetail>({
    type: REGISTRY_MANAGER_WS.repository,
    entry_id: entryId,
    repository,
  });

export const createManagedRepository = (
  hass: HomeAssistant,
  entryId: string,
  name: string,
  isPrivate: boolean,
  description: string
) =>
  hass.callWS<{
    repository: ManagedRepository;
    made_by: "registry" | "upload";
  }>({
    type: REGISTRY_MANAGER_WS.create,
    entry_id: entryId,
    name,
    private: isPrivate,
    description,
  });

export const setRepositoryPrivate = (
  hass: HomeAssistant,
  entryId: string,
  repository: string,
  isPrivate: boolean
) =>
  hass.callWS<{ private: boolean }>({
    type: REGISTRY_MANAGER_WS.visibility,
    entry_id: entryId,
    repository,
    private: isPrivate,
  });

export const setRepositoryDescription = (
  hass: HomeAssistant,
  entryId: string,
  repository: string,
  description: string
) =>
  hass.callWS<{ description: string }>({
    type: REGISTRY_MANAGER_WS.describe,
    entry_id: entryId,
    repository,
    description,
  });

/** Sent after the two keys and the slider; the repository name is the confirmation Core checks. */
export const deleteManagedRepository = (
  hass: HomeAssistant,
  entryId: string,
  repository: string,
  confirm: string
) =>
  hass.callWS<{ deleted: string }>({
    type: REGISTRY_MANAGER_WS.delete,
    entry_id: entryId,
    repository,
    confirm,
  });

/** Give the backups, or one camera, a repository of their own; null sends it back. */
export const assignRepository = (
  hass: HomeAssistant,
  entryId: string,
  purpose: "backups" | "camera",
  repository: string | null,
  camera?: string
) =>
  hass.callWS<{ uses: Record<string, RepositoryUse[]> }>({
    type: REGISTRY_MANAGER_WS.assign,
    entry_id: entryId,
    purpose,
    repository,
    ...(camera ? { camera } : {}),
  });

/** The part after account/: what Docker Hub and the registry interface accept. */
export const isValidRepositoryPart = (name: string): boolean =>
  name.length >= 2 &&
  name.length <= 200 &&
  /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(name);

/** A repository name typed in any case, with spaces turned into dashes. */
export const tidyRepositoryPart = (name: string): string =>
  name.trim().toLowerCase().replace(/\s+/g, "-");

export type RepositoryFilter = "all" | "here" | "other" | "private" | "public";

export const REPOSITORY_FILTERS: RepositoryFilter[] = [
  "all",
  "here",
  "other",
  "private",
  "public",
];

export const repositoryMatchesFilter = (
  repository: ManagedRepository,
  filter: RepositoryFilter
): boolean => {
  switch (filter) {
    case "here":
      return repository.uses.length > 0;
    case "other":
      return repository.uses.length === 0;
    case "private":
      return repository.private === true;
    case "public":
      return repository.private === false;
    default:
      return true;
  }
};

/** Why a delete is not offered, or undefined when it is. */
export const deleteBlocker = (
  account: RegistryAccount,
  repository: ManagedRepository
): "in_use" | "not_supported" | undefined => {
  if (repository.uses.length) {
    return "in_use";
  }
  if (!account.capabilities.delete_repository) {
    return "not_supported";
  }
  return undefined;
};

/** Whether a delete confirmation typed by the owner names the repository. */
export const deleteConfirmed = (repository: string, typed: string): boolean =>
  typed.trim().toLowerCase() === repository;

/** The steps of the guided sign-in, in the order they are shown. */
export const SIGN_IN_STEPS = [
  "user",
  "account",
  "sign_in",
  "checks",
  "password",
  "repository",
  "finish",
] as const;

export type SignInStep = (typeof SIGN_IN_STEPS)[number];

/** The place of a config flow step on the stepper; unknown steps sit on the last. */
export const signInStepIndex = (stepId: string): number => {
  const index = SIGN_IN_STEPS.indexOf(stepId as SignInStep);
  return index === -1 ? SIGN_IN_STEPS.length - 1 : index;
};

/** One line of the checks step, read from the flow's placeholders. */
export type CheckAnswer = "yes" | "no" | "unknown";

export const SIGN_IN_CHECKS = [
  "accepted",
  "belongs",
  "upload",
  "list",
  "create",
  "delete",
] as const;

export const checkAnswer = (value: string | undefined): CheckAnswer =>
  value === "yes" ? "yes" : value === "no" ? "no" : "unknown";

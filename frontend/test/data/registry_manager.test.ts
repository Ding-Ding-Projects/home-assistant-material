import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  ManagedRepository,
  RegistryAccount,
} from "../../src/data/registry_manager";
import {
  checkAnswer,
  deleteBlocker,
  deleteConfirmed,
  isValidRepositoryPart,
  REGISTRY_MANAGER_KEYS,
  REGISTRY_MANAGER_WS,
  REPOSITORY_FILTERS,
  repositoryMatchesFilter,
  SIGN_IN_CHECKS,
  SIGN_IN_STEPS,
  signInStepIndex,
  tidyRepositoryPart,
} from "../../src/data/registry_manager";

const read = (path: string) =>
  readFileSync(join(__dirname, "../..", path), "utf8");

const en = JSON.parse(read("src/translations/en.json"));
const words = en.ui.panel.config.container_registries;

const core = (() => {
  try {
    return read(
      "../core/homeassistant/components/registry_storage/websocket.py"
    );
  } catch {
    return undefined;
  }
})();

const repository = (
  extra: Partial<ManagedRepository> = {}
): ManagedRepository => ({
  name: "demo/storage",
  private: true,
  description: null,
  updated_at: null,
  web_url: null,
  settings_url: null,
  pull_count: null,
  uses: [],
  ...extra,
});

const account = (deleteRepository = true): RegistryAccount => ({
  entry_id: "entry",
  title: "demo/storage",
  registry: "docker_hub",
  address: null,
  username: "demo",
  state: "loaded",
  loaded: true,
  default_repository: "demo/storage",
  backups_repository: null,
  camera_repositories: {},
  capabilities: {
    list_repositories: true,
    create_repository: true,
    set_visibility: true,
    set_description: true,
    delete_repository: deleteRepository,
    new_repositories_private: false,
  },
  token_page: null,
});

describe("registry manager commands", () => {
  it("are all under the manager prefix", () => {
    for (const type of Object.values(REGISTRY_MANAGER_WS)) {
      expect(type.startsWith("registry_storage/manager/")).toBe(true);
    }
  });

  it("never carry a password or a token", () => {
    for (const keys of Object.values(REGISTRY_MANAGER_KEYS)) {
      for (const key of keys) {
        expect(key).not.toMatch(/password|token/);
      }
    }
  });

  it.skipIf(!core)("match the commands Core registers", () => {
    for (const [name, keys] of Object.entries(REGISTRY_MANAGER_KEYS)) {
      expect(core).toContain(`f"{PREFIX}/${name}"`);
      for (const key of keys) {
        expect(core).toContain(`"${key}"`);
      }
    }
  });
});

describe("repository names", () => {
  it("accepts what Docker Hub accepts", () => {
    expect(isValidRepositoryPart("home-assistant-storage")).toBe(true);
    expect(isValidRepositoryPart("a.b_c")).toBe(true);
    expect(isValidRepositoryPart("a")).toBe(false);
    expect(isValidRepositoryPart("-start")).toBe(false);
    expect(isValidRepositoryPart("Upper")).toBe(false);
    expect(isValidRepositoryPart("two--marks")).toBe(false);
  });

  it("tidies a typed name", () => {
    expect(tidyRepositoryPart("  Garage Camera ")).toBe("garage-camera");
  });
});

describe("filters and delete", () => {
  it("sorts repositories by use and visibility", () => {
    const used = repository({ uses: [{ purpose: "default" }] });
    const open = repository({ private: false });
    expect(repositoryMatchesFilter(used, "here")).toBe(true);
    expect(repositoryMatchesFilter(open, "here")).toBe(false);
    expect(repositoryMatchesFilter(open, "public")).toBe(true);
    expect(repositoryMatchesFilter(open, "private")).toBe(false);
    expect(repositoryMatchesFilter(repository({ private: null }), "all")).toBe(
      true
    );
  });

  it("never offers a delete for a repository in use", () => {
    expect(
      deleteBlocker(account(), repository({ uses: [{ purpose: "backups" }] }))
    ).toBe("in_use");
    expect(deleteBlocker(account(false), repository())).toBe("not_supported");
    expect(deleteBlocker(account(), repository())).toBeUndefined();
  });

  it("confirms with the repository name only", () => {
    expect(deleteConfirmed("demo/storage", " Demo/Storage ")).toBe(true);
    expect(deleteConfirmed("demo/storage", "demo")).toBe(false);
  });
});

describe("guided sign-in", () => {
  it("places unknown steps on the last dot", () => {
    expect(signInStepIndex("user")).toBe(0);
    expect(signInStepIndex("checks")).toBe(3);
    expect(signInStepIndex("restore_key")).toBe(SIGN_IN_STEPS.length - 1);
  });

  it("reads the checks Core sends", () => {
    expect(checkAnswer("yes")).toBe("yes");
    expect(checkAnswer("no")).toBe("no");
    expect(checkAnswer("not known until it is tried")).toBe("unknown");
    expect(checkAnswer(undefined)).toBe("unknown");
  });
});

describe("words", () => {
  it("has a title, a lead and a button for every step", () => {
    for (const step of SIGN_IN_STEPS) {
      const own = words.sign_in.steps[step];
      expect(own.short && own.title && own.lead && own.next).toBeTruthy();
    }
  });

  it("has a line for every check, filter and registry", () => {
    for (const check of SIGN_IN_CHECKS) {
      expect(words.sign_in.checks[check]).toBeTruthy();
    }
    for (const filter of REPOSITORY_FILTERS) {
      expect(words.filters[filter]).toBeTruthy();
    }
    for (const kind of ["docker_hub", "github", "other"]) {
      expect(words.sign_in.token[`guide_access_${kind}`]).toBeTruthy();
      expect(words.sign_in.registry[`${kind}_text`]).toBeTruthy();
    }
  });

  it("has words for every error the config flow sends", () => {
    if (!core) {
      return;
    }
    const strings = JSON.parse(
      read("../core/homeassistant/components/registry_storage/strings.json")
    );
    for (const code of Object.keys(strings.config.error)) {
      expect(words.sign_in.errors[code], code).toBeTruthy();
    }
  });
});

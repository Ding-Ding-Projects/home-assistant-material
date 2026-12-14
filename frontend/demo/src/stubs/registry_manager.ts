import type { DataEntryFlowStep } from "../../../src/data/data_entry_flow";
import type { MockHomeAssistant } from "../../../src/fake_data/provide_hass";
import type {
  ManagedRepository,
  RegistryAccount,
  RegistryCapabilities,
  RepositoryDetail,
  RepositoryLock,
  RepositoryUse,
} from "../../../src/data/registry_manager";
import { REGISTRY_MANAGER_WS } from "../../../src/data/registry_manager";
import type { RegistryKind } from "../../../src/data/registry_storage";

// The container registry manager and its guided sign-in, in memory for the
// demo. There is a Docker Hub account with four repositories (the default,
// backups, a camera and an old public one nobody uses here) and a GitHub
// account with one package. The sign-in walks every step of the real flow;
// no token or password typed into it goes anywhere.

const DOCKER: RegistryCapabilities = {
  list_repositories: true,
  create_repository: true,
  set_visibility: true,
  set_description: true,
  delete_repository: true,
  new_repositories_private: false,
};

const GITHUB: RegistryCapabilities = {
  list_repositories: true,
  create_repository: false,
  set_visibility: false,
  set_description: false,
  delete_repository: true,
  new_repositories_private: true,
};

const OTHER: RegistryCapabilities = {
  list_repositories: false,
  create_repository: false,
  set_visibility: false,
  set_description: false,
  delete_repository: false,
  new_repositories_private: null,
};

const CAPS: Record<RegistryKind, RegistryCapabilities> = {
  docker_hub: DOCKER,
  github: GITHUB,
  other: OTHER,
};

const TOKEN_PAGES: Record<RegistryKind, string | null> = {
  docker_hub: "https://app.docker.com/settings/personal-access-tokens",
  github:
    "https://github.com/settings/tokens/new?description=home-assistant-storage&scopes=write:packages,read:packages,delete:packages",
  other: null,
};

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86400000).toISOString();

interface DemoRepo extends Omit<ManagedRepository, "uses"> {
  lock: RepositoryLock;
  tags: number;
  objects: number | null;
}

const accounts: RegistryAccount[] = [
  {
    entry_id: "registry_docker",
    title: "demo-home/home-assistant-storage",
    registry: "docker_hub",
    address: null,
    username: "demo-home",
    state: "loaded",
    loaded: true,
    default_repository: "demo-home/home-assistant-storage",
    backups_repository: "demo-home/backups",
    camera_repositories: { "camera.workshop": "demo-home/workshop-camera" },
    capabilities: DOCKER,
    token_page: TOKEN_PAGES.docker_hub,
  },
  {
    entry_id: "registry_github",
    title: "demo-lab/storage",
    registry: "github",
    address: null,
    username: "demo-lab",
    state: "loaded",
    loaded: true,
    default_repository: "demo-lab/storage",
    backups_repository: null,
    camera_repositories: {},
    capabilities: GITHUB,
    token_page: TOKEN_PAGES.github,
  },
];

const dockerRepo = (
  name: string,
  isPrivate: boolean,
  description: string | null,
  days: number,
  lock: RepositoryLock,
  tags: number,
  objects: number | null
): DemoRepo => ({
  name,
  private: isPrivate,
  description,
  updated_at: daysAgo(days),
  web_url: `https://hub.docker.com/r/${name}`,
  settings_url: `https://hub.docker.com/repository/docker/${name}/settings`,
  pull_count: 0,
  lock,
  tags,
  objects,
});

const repos: Record<string, DemoRepo[]> = {
  registry_docker: [
    dockerRepo(
      "demo-home/home-assistant-storage",
      true,
      "Encrypted storage for Home Assistant",
      0,
      "ours",
      214,
      212
    ),
    dockerRepo("demo-home/backups", true, null, 1, "ours", 38, 36),
    dockerRepo("demo-home/workshop-camera", true, null, 0, "ours", 1290, 1288),
    dockerRepo(
      "demo-home/old-builds",
      false,
      "Test images from 2024",
      410,
      "foreign",
      6,
      null
    ),
  ],
  registry_github: [
    {
      name: "demo-lab/storage",
      private: true,
      description: null,
      updated_at: daysAgo(2),
      web_url:
        "https://github.com/users/demo-lab/packages/container/package/storage",
      settings_url:
        "https://github.com/users/demo-lab/packages/container/storage/settings",
      pull_count: null,
      lock: "ours",
      tags: 52,
      objects: 50,
    },
  ],
};

const usesOf = (account: RegistryAccount, name: string): RepositoryUse[] => {
  const uses: RepositoryUse[] = [];
  if (account.default_repository === name) {
    uses.push({ purpose: "default" });
  }
  if (account.backups_repository === name) {
    uses.push({ purpose: "backups" });
  }
  for (const [camera, repository] of Object.entries(
    account.camera_repositories
  )) {
    if (repository === name) {
      uses.push({ purpose: "camera", camera });
    }
  }
  return uses;
};

const fail = (code: string) => Promise.reject({ code, message: code });

const findAccount = (entryId: string) =>
  accounts.find((account) => account.entry_id === entryId);

const rows = (account: RegistryAccount): ManagedRepository[] =>
  (repos[account.entry_id] ?? [])
    .map(({ lock: _lock, tags: _tags, objects: _objects, ...repo }) => ({
      ...repo,
      uses: usesOf(account, repo.name),
    }))
    .sort(
      (a, b) =>
        Number(b.uses.length > 0) - Number(a.uses.length > 0) ||
        a.name.localeCompare(b.name)
    );

// The guided sign-in, step by step, as the integration's config flow answers.
interface DemoFlow {
  id: string;
  registry: RegistryKind;
  username: string;
  entryId?: string;
}

const flows: Record<string, DemoFlow> = {};

let flowCount = 0;

const registryName = (flow: DemoFlow) =>
  flow.registry === "docker_hub"
    ? "Docker Hub"
    : flow.registry === "github"
      ? "GitHub"
      : "registry.example.com";

const form = (
  flow: DemoFlow,
  stepId: string,
  schema: any[],
  placeholders: Record<string, string> = {},
  errors: Record<string, string> = {}
): DataEntryFlowStep =>
  ({
    type: "form",
    flow_id: flow.id,
    handler: "registry_storage",
    step_id: stepId,
    data_schema: schema,
    errors,
    description_placeholders: placeholders,
    last_step: stepId === "finish",
    preview: null,
  }) as unknown as DataEntryFlowStep;

const signInStep = (flow: DemoFlow, errors: Record<string, string> = {}) =>
  form(
    flow,
    "sign_in",
    [
      { name: "username", required: true, default: flow.username },
      { name: "token", required: true },
    ],
    {
      token_page: TOKEN_PAGES[flow.registry] ?? "",
      registry: registryName(flow),
      registry_name: registryName(flow),
      account: flow.username,
      token_name: "home-assistant-storage",
    },
    errors
  );

const existingFor = (flow: DemoFlow): string[] =>
  flow.username === "demo-home"
    ? (repos.registry_docker ?? []).map((repo) => repo.name)
    : [];

const repositoryStep = (
  flow: DemoFlow,
  errors: Record<string, string> = {}
) => {
  const existing = existingFor(flow);
  const schema: any[] = [
    {
      name: "repository",
      required: true,
      default: `${flow.username}/home-assistant-storage`,
      selector: { select: { options: existing, custom_value: true } },
    },
  ];
  if (CAPS[flow.registry].create_repository) {
    schema.push({ name: "private", default: true });
    schema.push({ name: "description", default: "" });
  }
  return form(
    flow,
    "repository",
    schema,
    { count: String(existing.length), account: flow.username },
    errors
  );
};

const flowStep = (
  flow: DemoFlow,
  stepId: string,
  data: Record<string, any>
): DataEntryFlowStep => {
  switch (stepId) {
    case "user": {
      flow.registry = data.registry ?? "docker_hub";
      if (flow.registry === "other" && !data.address) {
        return form(
          flow,
          "user",
          [
            { name: "registry", required: true, default: "other" },
            { name: "address" },
          ],
          {},
          { address: "invalid_address" }
        );
      }
      return form(
        flow,
        "account",
        [{ name: "username", required: true, default: "" }],
        { registry: registryName(flow) }
      );
    }
    case "account": {
      const name = String(data.username ?? "")
        .trim()
        .toLowerCase();
      if (!/^[a-z0-9][a-z0-9_-]{1,38}$/.test(name)) {
        return form(
          flow,
          "account",
          [{ name: "username", required: true, default: name }],
          { registry: registryName(flow) },
          { username: "invalid_account" }
        );
      }
      flow.username = name;
      return signInStep(flow);
    }
    case "sign_in": {
      flow.username = String(data.username ?? flow.username).toLowerCase();
      const token = String(data.token ?? "");
      if (token.length < 8) {
        return signInStep(flow, { base: "invalid_auth" });
      }
      if (flow.entryId) {
        return {
          type: "abort",
          flow_id: flow.id,
          handler: "registry_storage",
          reason: "reconfigure_successful",
          description_placeholders: null,
        } as unknown as DataEntryFlowStep;
      }
      const caps = CAPS[flow.registry];
      return form(flow, "checks", [], {
        registry_name: registryName(flow),
        account: flow.username,
        accepted: "yes",
        belongs: flow.registry === "other" ? "not known" : "yes",
        upload: "yes",
        list: caps.list_repositories ? "yes" : "no",
        create: caps.create_repository ? "yes" : "no",
        delete: caps.delete_repository ? "yes" : "no",
      });
    }
    case "checks":
      return form(
        flow,
        "password",
        [
          { name: "password", required: true },
          { name: "password_confirmation", required: true },
          { name: "understand", required: true, default: false },
        ],
        { strength: "not typed yet" }
      );
    case "password": {
      const errors: Record<string, string> = {};
      if (String(data.password ?? "").length < 14) {
        errors.password = "password_too_weak";
      } else if (data.password !== data.password_confirmation) {
        errors.password_confirmation = "password_mismatch";
      } else if (!data.understand) {
        errors.understand = "understand_required";
      }
      if (Object.keys(errors).length) {
        return form(
          flow,
          "password",
          [
            { name: "password", required: true },
            { name: "password_confirmation", required: true },
            { name: "understand", required: true, default: false },
          ],
          { strength: "weak" },
          errors
        );
      }
      return repositoryStep(flow);
    }
    case "repository": {
      const repository = String(data.repository ?? "")
        .trim()
        .toLowerCase();
      if (!repository.startsWith(`${flow.username}/`)) {
        return repositoryStep(flow, { repository: "invalid_repository" });
      }
      if (
        accounts.some((account) => account.default_repository === repository)
      ) {
        return {
          type: "abort",
          flow_id: flow.id,
          handler: "registry_storage",
          reason: "already_configured",
          description_placeholders: null,
        } as unknown as DataEntryFlowStep;
      }
      (flow as any).repository = repository;
      (flow as any).private = data.private !== false;
      return form(flow, "finish", [], {
        repository,
        visibility: data.private === false ? "public" : "private",
      });
    }
    case "finish": {
      const repository: string = (flow as any).repository;
      const entryId = `registry_${flowCount}`;
      accounts.push({
        entry_id: entryId,
        title: repository,
        registry: flow.registry,
        address:
          flow.registry === "other" ? "https://registry.example.com" : null,
        username: flow.username,
        state: "loaded",
        loaded: true,
        default_repository: repository,
        backups_repository: null,
        camera_repositories: {},
        capabilities: CAPS[flow.registry],
        token_page: TOKEN_PAGES[flow.registry],
      });
      repos[entryId] = [
        {
          name: repository,
          private: (flow as any).private,
          description: null,
          updated_at: new Date().toISOString(),
          web_url: null,
          settings_url: null,
          pull_count: 0,
          lock: "ours",
          tags: 1,
          objects: 0,
        },
      ];
      delete flows[flow.id];
      return {
        type: "create_entry",
        flow_id: flow.id,
        handler: "registry_storage",
        title: repository,
        description: null,
        description_placeholders: null,
        result: { entry_id: entryId },
      } as unknown as DataEntryFlowStep;
    }
    default:
      return form(flow, stepId, []);
  }
};

const stepIds: Record<string, string> = {};

export const mockRegistryManager = (hass: MockHomeAssistant) => {
  hass.mockWS(REGISTRY_MANAGER_WS.overview, () => ({
    places: accounts,
    registries: {
      docker_hub: { capabilities: DOCKER, token_page: TOKEN_PAGES.docker_hub },
      github: { capabilities: GITHUB, token_page: TOKEN_PAGES.github },
      other: { capabilities: OTHER, token_page: null },
    },
  }));

  hass.mockWS(REGISTRY_MANAGER_WS.lookup, (msg) => {
    const name = String(msg.username).trim().toLowerCase();
    if (name.length < 2 || name.includes("missing")) {
      return {
        found: false,
        kind: null,
        display_name: null,
        joined: null,
        web_url: null,
      };
    }
    return {
      found: true,
      kind: name.endsWith("-team") ? "organization" : "user",
      display_name: name,
      joined: "2023-04-18",
      web_url:
        msg.registry === "github"
          ? `https://github.com/${name}`
          : `https://hub.docker.com/u/${name}`,
    };
  });

  hass.mockWS(REGISTRY_MANAGER_WS.repositories, (msg) => {
    const account = findAccount(msg.entry_id);
    if (!account) {
      return fail("not_found");
    }
    return {
      repositories: rows(account),
      listed: account.capabilities.list_repositories,
      reason: account.capabilities.list_repositories ? null : "not_supported",
    };
  });

  hass.mockWS(REGISTRY_MANAGER_WS.repository, (msg): any => {
    const account = findAccount(msg.entry_id);
    const repo = repos[msg.entry_id]?.find(
      (item) => item.name === msg.repository
    );
    if (!account || !repo) {
      return fail("not_found");
    }
    const uses = usesOf(account, repo.name);
    const detail: RepositoryDetail = {
      repository: repo.name,
      lock: repo.lock,
      tags: repo.tags,
      public: repo.private === null ? null : !repo.private,
      objects: uses.length && repo.lock === "ours" ? repo.objects : null,
      stored_bytes: null,
      uses,
    };
    return detail;
  });

  hass.mockWS(REGISTRY_MANAGER_WS.create, (msg): any => {
    const account = findAccount(msg.entry_id);
    if (!account) {
      return fail("not_found");
    }
    const name = `${account.username}/${msg.name}`;
    const list = (repos[account.entry_id] ??= []);
    if (list.some((item) => item.name === name)) {
      return fail("already_exists");
    }
    const created = account.capabilities.create_repository;
    const repo: DemoRepo = {
      name,
      private: created
        ? msg.private !== false
        : account.capabilities.new_repositories_private,
      description: created ? msg.description || null : null,
      updated_at: new Date().toISOString(),
      web_url:
        account.registry === "docker_hub"
          ? `https://hub.docker.com/r/${name}`
          : null,
      settings_url: null,
      pull_count: 0,
      lock: "ours",
      tags: 1,
      objects: 0,
    };
    list.push(repo);
    return {
      repository: { ...repo, uses: [] },
      made_by: created ? "registry" : "upload",
    };
  });

  hass.mockWS(REGISTRY_MANAGER_WS.visibility, (msg): any => {
    const repo = repos[msg.entry_id]?.find(
      (item) => item.name === msg.repository
    );
    if (!repo) {
      return fail("not_found");
    }
    if (!findAccount(msg.entry_id)?.capabilities.set_visibility) {
      return fail("not_supported");
    }
    repo.private = Boolean(msg.private);
    return { private: repo.private };
  });

  hass.mockWS(REGISTRY_MANAGER_WS.describe, (msg): any => {
    const repo = repos[msg.entry_id]?.find(
      (item) => item.name === msg.repository
    );
    if (!repo) {
      return fail("not_found");
    }
    repo.description = String(msg.description).trim() || null;
    return { description: repo.description ?? "" };
  });

  hass.mockWS(REGISTRY_MANAGER_WS.delete, (msg): any => {
    const account = findAccount(msg.entry_id);
    if (!account) {
      return fail("not_found");
    }
    if (String(msg.confirm).trim().toLowerCase() !== msg.repository) {
      return fail("confirmation_required");
    }
    if (usesOf(account, msg.repository).length) {
      return fail("in_use");
    }
    repos[msg.entry_id] = (repos[msg.entry_id] ?? []).filter(
      (item) => item.name !== msg.repository
    );
    return { deleted: msg.repository };
  });

  hass.mockWS(REGISTRY_MANAGER_WS.assign, (msg): any => {
    const account = findAccount(msg.entry_id);
    if (!account) {
      return fail("not_found");
    }
    const repo = msg.repository
      ? repos[msg.entry_id]?.find((item) => item.name === msg.repository)
      : undefined;
    if (repo && (repo.lock === "other" || repo.lock === "foreign")) {
      return fail("not_locked");
    }
    if (msg.purpose === "backups") {
      account.backups_repository = msg.repository ?? null;
    } else if (msg.camera) {
      if (msg.repository) {
        account.camera_repositories[msg.camera] = msg.repository;
      } else {
        delete account.camera_repositories[msg.camera];
      }
    }
    return {
      uses: Object.fromEntries(
        rows(account).map((row) => [row.name, row.uses])
      ),
    };
  });

  // The guided sign-in drives the integration's config flow over REST.
  hass.mockAPI(
    /^config\/config_entries\/flow(\/.+)?$/,
    (_hass, method, path, params) => {
      const flowId = path.split("/")[3];
      if (!flowId) {
        if (params?.handler !== "registry_storage") {
          return Promise.reject(`API Mock for ${path} is not implemented`);
        }
        flowCount += 1;
        const flow: DemoFlow = {
          id: `demo_registry_flow_${flowCount}`,
          registry: "docker_hub",
          username: "",
        };
        flows[flow.id] = flow;
        if (params.entry_id) {
          const account = findAccount(params.entry_id);
          if (account) {
            flow.entryId = account.entry_id;
            flow.registry = account.registry;
            flow.username = account.username;
            stepIds[flow.id] = "sign_in";
            return signInStep(flow);
          }
        }
        stepIds[flow.id] = "user";
        return form(flow, "user", [
          { name: "registry", required: true, default: "docker_hub" },
          { name: "address" },
        ]);
      }
      const flow = flows[flowId];
      if (!flow) {
        return Promise.reject({ message: "Flow not found" });
      }
      if (method === "DELETE") {
        delete flows[flowId];
        return {};
      }
      const step = flowStep(flow, stepIds[flowId], params ?? {});
      if (step.type === "form") {
        stepIds[flowId] = step.step_id;
      }
      return step;
    }
  );
};

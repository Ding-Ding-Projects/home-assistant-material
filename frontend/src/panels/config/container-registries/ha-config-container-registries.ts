import {
  mdiAccountKeyOutline,
  mdiClose,
  mdiCubeOutline,
  mdiDeleteOutline,
  mdiLock,
  mdiLockOpenVariantOutline,
  mdiOpenInNew,
  mdiPlus,
  mdiRefresh,
} from "@mdi/js";
import type { CSSResultGroup, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";
import { searchMatcher } from "../../../common/regex/filter";
import type { LocalizeFunc } from "../../../common/translations/localize";
import "../../../components/ha-alert";
import "../../../components/ha-button";
import "../../../components/ha-card";
import "../../../components/ha-icon-button";
import "../../../components/ha-spinner";
import "../../../components/ha-svg-icon";
import "../../../components/ha-switch";
import { searchCountText } from "../../../components/ha-top-bar-search";
import "../../../components/ha-two-key-confirm";
import "../../../components/input/ha-input";
import type {
  ManagedRepository,
  RegistryAccount,
  RegistryOverview,
  RepositoryDetail,
  RepositoryFilter,
  RepositoryList,
  RepositoryUse,
} from "../../../data/registry_manager";
import {
  assignRepository,
  createManagedRepository,
  deleteBlocker,
  deleteManagedRepository,
  fetchManagedRepositories,
  fetchRegistryOverview,
  fetchRepositoryDetail,
  isValidRepositoryPart,
  REPOSITORY_DESCRIPTION_MAX,
  REPOSITORY_FILTERS,
  repositoryMatchesFilter,
  setRepositoryDescription,
  setRepositoryPrivate,
  tidyRepositoryPart,
} from "../../../data/registry_manager";
import type { RegistryKind } from "../../../data/registry_storage";
import { REGISTRY_NAMES } from "../../../data/registry_storage";
import "../../../layouts/hass-subpage";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant } from "../../../types";
import { showToast } from "../../../util/toast";
import "./registry-sign-in-wizard";

/** Errors Core sends that have words of their own here. */
const KNOWN_ERRORS = new Set([
  "already_exists",
  "auth_failed",
  "denied",
  "in_use",
  "invalid_repository",
  "not_found",
  "not_locked",
  "not_supported",
  "rate_limited",
  "rejected",
  "timeout",
  "unavailable",
]);

/**
 * Settings > System > Container registries: every account this system signed
 * in to, the repositories each one has, making, changing and deleting them,
 * and the guided sign-in. See docs/features/storage/container-registry.md.
 */
// A camera that is not loaded yet still gets a readable name, "Garden gate"
// for camera.garden_gate, instead of its entity id.
const cameraFallbackName = (entityId?: string): string => {
  if (!entityId) {
    return "";
  }
  const words = (entityId.split(".")[1] ?? entityId).replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

@customElement("ha-config-container-registries")
class HaConfigContainerRegistries extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean }) public narrow = false;

  @state() private _overview?: RegistryOverview;

  /** True when the integration is not set up yet, so it has no commands. */
  @state() private _noAccounts = false;

  @state() private _loadError?: string;

  @state() private _entryId?: string;

  @state() private _lists: Record<string, RepositoryList | "loading" | string> =
    {};

  @state() private _filter = "";

  @state() private _chip: RepositoryFilter = "all";

  @state() private _selected?: string;

  @state() private _detail?: RepositoryDetail | "loading" | string;

  @state() private _busy = false;

  @state() private _deleting = false;

  @state() private _editingDescription?: string;

  @state() private _signIn?: { entryId?: string; registry?: RegistryKind };

  @state() private _creating = false;

  @state() private _newName = "";

  @state() private _newPrivate = true;

  @state() private _newDescription = "";

  @state() private _createError?: string;

  private _lang = new LanguageModeController(this);

  private get _modeLocalize(): LocalizeFunc {
    return this._lang.cachedLocalizer(this.hass.localize);
  }

  private _l = (key: string, values?: Record<string, unknown>): string =>
    this._modeLocalize(
      `ui.panel.config.container_registries.${key}` as never,
      values as never
    ) as string;

  protected firstUpdated(): void {
    this._load();
  }

  private async _load(): Promise<void> {
    this._loadError = undefined;
    try {
      this._overview = await fetchRegistryOverview(this.hass);
      this._noAccounts = false;
    } catch (err: any) {
      if (err?.code === "unknown_command") {
        // The integration loads with its first account.
        this._overview = { places: [], registries: {} as never };
        this._noAccounts = true;
      } else {
        this._loadError = this._errorText(err);
        return;
      }
    }
    const places = this._overview.places;
    if (!places.some((place) => place.entry_id === this._entryId)) {
      this._entryId = places[0]?.entry_id;
      this._selected = undefined;
      this._detail = undefined;
    }
    this._lists = {};
    if (this._entryId) {
      this._loadList(this._entryId);
    }
  }

  private async _loadList(entryId: string): Promise<void> {
    this._lists = { ...this._lists, [entryId]: "loading" };
    try {
      const list = await fetchManagedRepositories(this.hass, entryId);
      this._lists = { ...this._lists, [entryId]: list };
    } catch (err: any) {
      this._lists = { ...this._lists, [entryId]: this._errorText(err) };
    }
  }

  private _errorText(err: any): string {
    const code = String(err?.code ?? "");
    if (KNOWN_ERRORS.has(code)) {
      return this._l(`errors.${code}`);
    }
    return err?.message || code || String(err);
  }

  private get _account(): RegistryAccount | undefined {
    return this._overview?.places.find(
      (place) => place.entry_id === this._entryId
    );
  }

  private get _list(): RepositoryList | undefined {
    const list = this._entryId ? this._lists[this._entryId] : undefined;
    return typeof list === "object" ? list : undefined;
  }

  private _useText(use: RepositoryUse): string {
    return use.purpose === "camera"
      ? this._l("uses.camera", {
          camera:
            (use.camera &&
              this.hass.states[use.camera]?.attributes.friendly_name) ||
            cameraFallbackName(use.camera),
        })
      : this._l(`uses.${use.purpose}`);
  }

  private _matches(repository: ManagedRepository): boolean {
    return (
      repositoryMatchesFilter(repository, this._chip) &&
      searchMatcher(this._filter)(
        repository.name,
        repository.description ?? "",
        ...repository.uses.map((use) => this._useText(use))
      )
    );
  }

  protected render(): TemplateResult {
    const all = this._list?.repositories ?? [];
    const shown = all.filter((repository) => this._matches(repository));
    return html`
      <hass-subpage
        searchable
        .searchLabel=${this._l("search")}
        .searchValue=${this._filter}
        .searchCountText=${
          this._filter
            ? searchCountText(this._modeLocalize, {
                current: shown.length,
                total: all.length,
              })
            : undefined
        }
        .searchSamples=${all.map((repository) => repository.name)}
        @top-bar-search-input=${this._filterChanged}
        .hass=${this.hass}
        .narrow=${this.narrow}
        back-path="/config/system"
        .header=${this._l("caption")}
      >
        <ha-icon-button
          slot="toolbar-icon"
          .path=${mdiRefresh}
          .label=${this._l("refresh")}
          @click=${this._load}
        ></ha-icon-button>
        <div class="content">
          <p class="intro">${this._l("intro")}</p>
          ${
            this._loadError
              ? html`<ha-alert alert-type="error">${this._loadError}</ha-alert>`
              : !this._overview
                ? html`<div class="center">
                    <ha-spinner .ariaLabel=${this._l("loading")}></ha-spinner>
                  </div>`
                : this._renderAccounts()
          }
          ${this._account ? this._renderRepositories(shown, all) : nothing}
        </div>
      </hass-subpage>
      ${this._selected && this._account ? this._renderDetail(this._account) : nothing}
      ${this._creating && this._account ? this._renderCreate(this._account) : nothing}
      ${
        this._signIn
          ? html`<registry-sign-in-wizard
              .hass=${this.hass}
              .entryId=${this._signIn.entryId}
              .registry=${this._signIn.registry}
              @registry-sign-in-closed=${this._signInClosed}
            ></registry-sign-in-wizard>`
          : nothing
      }
    `;
  }

  private _renderAccounts(): TemplateResult {
    const places = this._overview?.places ?? [];
    return html`
      <section class="accounts" aria-label=${this._l("accounts")}>
        ${places.map((place) => {
          const list = this._lists[place.entry_id];
          const count =
            typeof list === "object" ? list.repositories.length : null;
          const stateKey =
            place.state === "setup_error" || place.state === "setup_retry"
              ? "sign_in_again"
              : place.loaded
                ? "signed_in"
                : "not_loaded";
          return html`<button
            type="button"
            class="account ${place.entry_id === this._entryId ? "on" : ""}"
            aria-pressed=${place.entry_id === this._entryId ? "true" : "false"}
            .entryId=${place.entry_id}
            @click=${this._pickAccount}
          >
            <ha-svg-icon .path=${mdiAccountKeyOutline}></ha-svg-icon>
            <span class="text">
              <strong>${place.username}</strong>
              <span class="secondary"
                >${REGISTRY_NAMES[place.registry] ?? place.address}</span
              >
              <span class="state ${stateKey}"
                >${this._l(`state.${stateKey}`)}${
                  count !== null
                    ? html` · ${this._l("count", { count })}`
                    : nothing
                }</span
              >
            </span>
          </button>`;
        })}
        <button type="button" class="account add" @click=${this._startSignIn}>
          <ha-svg-icon .path=${mdiPlus}></ha-svg-icon>
          <span class="text">
            <strong>${this._l("sign_in_button")}</strong>
            <span class="secondary">${this._l("sign_in_text")}</span>
          </span>
        </button>
      </section>
      ${
        this._noAccounts
          ? html`<div class="empty">
              <ha-svg-icon .path=${mdiCubeOutline}></ha-svg-icon>
              <h2>${this._l("empty_title")}</h2>
              <p>${this._l("empty_text")}</p>
              <ha-button appearance="filled" @click=${this._startSignIn}
                >${this._l("sign_in_button")}</ha-button
              >
            </div>`
          : nothing
      }
    `;
  }

  private _renderRepositories(
    shown: ManagedRepository[],
    all: ManagedRepository[]
  ): TemplateResult {
    const account = this._account!;
    const raw = this._lists[account.entry_id];
    return html`
      <section class="repositories">
        <div class="head">
          <h2>${this._l("repositories")}</h2>
          <ha-button
            size="small"
            appearance="outlined"
            @click=${this._changeToken}
            >${this._l("change_token")}</ha-button
          >
          <ha-button
            size="small"
            appearance="filled"
            .disabled=${!account.loaded}
            @click=${this._openCreate}
            ><ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon
            >${this._l("new_repository")}</ha-button
          >
        </div>
        <div class="chips" role="group" aria-label=${this._l("filter")}>
          ${REPOSITORY_FILTERS.map(
            (chip) =>
              html`<button
                type="button"
                class="chip ${chip === this._chip ? "on" : ""}"
                aria-pressed=${chip === this._chip ? "true" : "false"}
                .value=${chip}
                @click=${this._chipChanged}
              >
                ${this._l(`filters.${chip}`)}
              </button>`
          )}
        </div>
        ${
          raw === "loading" || raw === undefined
            ? html`<div class="center">
                <ha-spinner .ariaLabel=${this._l("loading")}></ha-spinner>
              </div>`
            : typeof raw === "string"
              ? html`<ha-alert alert-type="error">${raw}</ha-alert>`
              : html`
                  ${
                    !raw.listed
                      ? html`<ha-alert alert-type="info"
                          >${this._l("not_listed")}</ha-alert
                        >`
                      : nothing
                  }
                  ${
                    !all.length
                      ? html`<p class="note">${this._l("no_repositories")}</p>`
                      : !shown.length
                        ? html`<p class="note" role="status">
                            ${this._l("no_match")}
                          </p>`
                        : html`<ul class="rows">
                            ${shown.map((repository) =>
                              this._renderRow(repository)
                            )}
                          </ul>`
                  }
                `
        }
      </section>
    `;
  }

  private _visibility(repository: ManagedRepository): TemplateResult {
    const key =
      repository.private === true
        ? "private"
        : repository.private === false
          ? "public"
          : "unknown";
    return html`<span class="badge ${key}"
      ><ha-svg-icon
        .path=${repository.private === false ? mdiLockOpenVariantOutline : mdiLock}
      ></ha-svg-icon
      >${this._l(`visibility.${key}`)}</span
    >`;
  }

  private _renderRow(repository: ManagedRepository): TemplateResult {
    return html`<li>
      <button
        type="button"
        class="row ${repository.name === this._selected ? "on" : ""}"
        .value=${repository.name}
        @click=${this._select}
      >
        <span class="text">
          <strong>${repository.name}</strong>
          ${
            repository.description
              ? html`<span class="secondary">${repository.description}</span>`
              : nothing
          }
          <span class="tags">
            ${this._visibility(repository)}
            ${repository.uses.map(
              (use) =>
                html`<span class="badge use">${this._useText(use)}</span>`
            )}
          </span>
        </span>
      </button>
    </li>`;
  }

  private _renderDetail(
    account: RegistryAccount
  ): TemplateResult | typeof nothing {
    const repository = this._list?.repositories.find(
      (item) => item.name === this._selected
    );
    if (!repository) {
      return nothing;
    }
    const detail = this._detail;
    const blocker = deleteBlocker(account, repository);
    const caps = account.capabilities;
    return html`
      <div class="scrim" @click=${this._closeDetail}></div>
      <aside
        class="panel"
        role="dialog"
        aria-modal="true"
        aria-label=${repository.name}
      >
        <header>
          <h2>${repository.name}</h2>
          <ha-icon-button
            .path=${mdiClose}
            .label=${this._l("close")}
            @click=${this._closeDetail}
          ></ha-icon-button>
        </header>
        <div class="panel-body">
          <div class="tags">
            ${this._visibility(repository)}
            ${repository.uses.map(
              (use) =>
                html`<span class="badge use">${this._useText(use)}</span>`
            )}
          </div>
          <div class="links">
            ${
              repository.web_url?.startsWith("https://")
                ? html`<ha-button
                    size="small"
                    appearance="outlined"
                    href=${repository.web_url}
                    target="_blank"
                    rel="noreferrer"
                    ><ha-svg-icon slot="end" .path=${mdiOpenInNew}></ha-svg-icon
                    >${this._l("detail.open")}</ha-button
                  >`
                : nothing
            }
            ${
              repository.settings_url?.startsWith("https://")
                ? html`<ha-button
                    size="small"
                    appearance="outlined"
                    href=${repository.settings_url}
                    target="_blank"
                    rel="noreferrer"
                    ><ha-svg-icon slot="end" .path=${mdiOpenInNew}></ha-svg-icon
                    >${this._l("detail.settings")}</ha-button
                  >`
                : nothing
            }
          </div>
          ${
            detail === "loading" || detail === undefined
              ? html`<ha-spinner size="small"></ha-spinner>`
              : typeof detail === "string"
                ? html`<ha-alert alert-type="warning">${detail}</ha-alert>`
                : html`<dl>
                    <dt>${this._l("detail.lock")}</dt>
                    <dd>${this._l(`lock.${detail.lock}`)}</dd>
                    <dt>${this._l("detail.tags")}</dt>
                    <dd>${detail.tags}</dd>
                    ${
                      detail.objects !== null
                        ? html`<dt>${this._l("detail.objects")}</dt>
                            <dd>${detail.objects}</dd>`
                        : nothing
                    }
                  </dl>`
          }
          <div class="setting">
            <span class="text">
              <span>${this._l("detail.private")}</span>
              <span class="secondary"
                >${
                  !caps.set_visibility
                    ? this._l("detail.private_elsewhere")
                    : repository.private === false
                      ? this._l("detail.public_text")
                      : this._l("detail.private_text")
                }</span
              >
            </span>
            <ha-switch
              .checked=${repository.private !== false}
              .disabled=${!caps.set_visibility || this._busy || repository.private === null}
              @change=${this._togglePrivate}
            ></ha-switch>
          </div>
          <div class="setting column">
            <span>${this._l("detail.description")}</span>
            ${
              this._editingDescription !== undefined
                ? html`<ha-input
                      .value=${this._editingDescription}
                      .label=${this._l("detail.description")}
                      .hint=${this._l("new.description_hint", {
                        count:
                          REPOSITORY_DESCRIPTION_MAX -
                          this._editingDescription.length,
                      })}
                      .invalid=${
                        this._editingDescription.length >
                        REPOSITORY_DESCRIPTION_MAX
                      }
                      @input=${this._descriptionInput}
                    ></ha-input>
                    <div class="row-actions">
                      <ha-button
                        size="small"
                        appearance="plain"
                        @click=${this._cancelDescription}
                        >${this._l("cancel")}</ha-button
                      >
                      <ha-button
                        size="small"
                        appearance="filled"
                        .loading=${this._busy}
                        .disabled=${
                          this._editingDescription.length >
                          REPOSITORY_DESCRIPTION_MAX
                        }
                        @click=${this._saveDescription}
                        >${this._l("save")}</ha-button
                      >
                    </div>`
                : html`<span class="secondary"
                      >${repository.description || this._l("detail.no_description")}</span
                    >
                    ${
                      caps.set_description
                        ? html`<ha-button
                            size="small"
                            appearance="plain"
                            @click=${this._editDescription}
                            >${this._l("detail.edit_description")}</ha-button
                          >`
                        : nothing
                    }`
            }
          </div>
          <div class="setting">
            <span class="text">
              <span>${this._l("detail.backups")}</span>
              <span class="secondary">${this._l("detail.backups_text")}</span>
            </span>
            <ha-switch
              .checked=${repository.uses.some((use) => use.purpose === "backups")}
              .disabled=${
                this._busy ||
                repository.uses.some((use) => use.purpose === "default") ||
                (typeof detail === "object" &&
                  (detail.lock === "other" || detail.lock === "foreign"))
              }
              @change=${this._toggleBackups}
            ></ha-switch>
          </div>
          <div class="danger">
            <h3>${this._l("detail.delete")}</h3>
            ${
              blocker
                ? html`<p class="secondary">
                    ${this._l(`delete_blocked.${blocker}`)}
                  </p>`
                : this._deleting
                  ? html`<p>
                        ${this._l("detail.delete_text", { name: repository.name })}
                      </p>
                      <ha-two-key-confirm
                        .disabled=${this._busy}
                        @two-key-confirmed=${this._delete}
                      ></ha-two-key-confirm>
                      <ha-button
                        size="small"
                        appearance="plain"
                        @click=${this._stopDelete}
                        >${this._l("cancel")}</ha-button
                      >`
                  : html`<ha-button
                      variant="danger"
                      appearance="outlined"
                      size="small"
                      @click=${this._startDelete}
                      ><ha-svg-icon
                        slot="start"
                        .path=${mdiDeleteOutline}
                      ></ha-svg-icon
                      >${this._l("detail.delete")}</ha-button
                    >`
            }
          </div>
        </div>
      </aside>
    `;
  }

  private _renderCreate(account: RegistryAccount): TemplateResult {
    const part = tidyRepositoryPart(this._newName);
    const valid = isValidRepositoryPart(part);
    const taken = this._list?.repositories.some(
      (item) => item.name === `${account.username.toLowerCase()}/${part}`
    );
    const caps = account.capabilities;
    const nameHint = !part
      ? this._l("new.name_hint")
      : taken
        ? this._l("errors.already_exists")
        : valid
          ? this._l("new.name_ok", { name: `${account.username}/${part}` })
          : this._l("new.name_bad");
    return html`
      <div class="scrim" @click=${this._closeCreate}></div>
      <section
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-title"
      >
        <header>
          <h2 id="new-title">${this._l("new_repository")}</h2>
          <ha-icon-button
            .path=${mdiClose}
            .label=${this._l("close")}
            @click=${this._closeCreate}
          ></ha-icon-button>
        </header>
        <div class="panel-body">
          ${
            this._createError
              ? html`<ha-alert alert-type="error"
                  >${this._createError}</ha-alert
                >`
              : nothing
          }
          <div class="name">
            <span class="prefix">${account.username}/</span>
            <ha-input
              .label=${this._l("new.name")}
              .value=${this._newName}
              .hint=${nameHint}
              .invalid=${Boolean(part) && (!valid || Boolean(taken))}
              autocomplete="off"
              @input=${this._newNameInput}
            ></ha-input>
          </div>
          ${
            caps.create_repository
              ? html`<div class="setting">
                    <span class="text">
                      <span>${this._l("detail.private")}</span>
                      <span class="secondary"
                        >${
                          this._newPrivate
                            ? this._l("new.private_text")
                            : this._l("new.public_text")
                        }</span
                      >
                    </span>
                    <ha-switch
                      .checked=${this._newPrivate}
                      @change=${this._newPrivateChanged}
                    ></ha-switch>
                  </div>
                  <ha-input
                    .label=${this._l("detail.description")}
                    .value=${this._newDescription}
                    .hint=${this._l("new.description_hint", {
                      count:
                        REPOSITORY_DESCRIPTION_MAX -
                        this._newDescription.length,
                    })}
                    .invalid=${this._newDescription.length > REPOSITORY_DESCRIPTION_MAX}
                    @input=${this._newDescriptionInput}
                  ></ha-input>`
              : html`<ha-alert alert-type="info"
                  >${
                    caps.new_repositories_private
                      ? this._l("new.first_upload_private")
                      : this._l("new.first_upload")
                  }</ha-alert
                >`
          }
          <p class="secondary">${this._l("new.lock_note")}</p>
          <div class="row-actions">
            <ha-button appearance="plain" @click=${this._closeCreate}
              >${this._l("cancel")}</ha-button
            >
            <ha-button
              appearance="filled"
              .loading=${this._busy}
              .disabled=${
                !valid ||
                Boolean(taken) ||
                this._busy ||
                this._newDescription.length > REPOSITORY_DESCRIPTION_MAX
              }
              @click=${this._create}
              >${this._l("new.create")}</ha-button
            >
          </div>
        </div>
      </section>
    `;
  }

  private _filterChanged(ev: CustomEvent<{ value: string }>): void {
    this._filter = ev.detail.value;
  }

  private _chipChanged(ev: Event): void {
    this._chip = (ev.currentTarget as HTMLButtonElement)
      .value as RepositoryFilter;
  }

  private _pickAccount(ev: Event): void {
    const entryId = (ev.currentTarget as any).entryId as string;
    this._entryId = entryId;
    this._selected = undefined;
    this._detail = undefined;
    if (typeof this._lists[entryId] !== "object") {
      this._loadList(entryId);
    }
  }

  private async _select(ev: Event): Promise<void> {
    const name = (ev.currentTarget as HTMLButtonElement).value;
    const entryId = this._entryId!;
    this._selected = name;
    this._deleting = false;
    this._editingDescription = undefined;
    this._detail = "loading";
    try {
      const detail = await fetchRepositoryDetail(this.hass, entryId, name);
      if (this._selected === name) {
        this._detail = detail;
      }
    } catch (err: any) {
      if (this._selected === name) {
        this._detail = this._errorText(err);
      }
    }
  }

  private _closeDetail(): void {
    this._selected = undefined;
    this._detail = undefined;
    this._deleting = false;
  }

  private _replaceRow(name: string, change: Partial<ManagedRepository>): void {
    const entryId = this._entryId!;
    const list = this._list;
    if (!list) {
      return;
    }
    this._lists = {
      ...this._lists,
      [entryId]: {
        ...list,
        repositories: list.repositories.map((item) =>
          item.name === name ? { ...item, ...change } : item
        ),
      },
    };
  }

  private async _togglePrivate(ev: Event): Promise<void> {
    const target = ev.currentTarget as HTMLInputElement;
    const name = this._selected!;
    this._busy = true;
    try {
      const answer = await setRepositoryPrivate(
        this.hass,
        this._entryId!,
        name,
        target.checked
      );
      this._replaceRow(name, { private: answer.private });
      showToast(this, {
        message: this._l(answer.private ? "toast.private" : "toast.public"),
      });
    } catch (err: any) {
      target.checked = !target.checked;
      showToast(this, { message: this._errorText(err) });
    } finally {
      this._busy = false;
    }
  }

  private _editDescription(): void {
    const repository = this._list?.repositories.find(
      (item) => item.name === this._selected
    );
    this._editingDescription = repository?.description ?? "";
  }

  private _descriptionInput(ev: Event): void {
    this._editingDescription = (ev.currentTarget as HTMLInputElement).value;
  }

  private _cancelDescription(): void {
    this._editingDescription = undefined;
  }

  private async _saveDescription(): Promise<void> {
    const name = this._selected!;
    this._busy = true;
    try {
      const answer = await setRepositoryDescription(
        this.hass,
        this._entryId!,
        name,
        this._editingDescription ?? ""
      );
      this._replaceRow(name, { description: answer.description || null });
      this._editingDescription = undefined;
      showToast(this, { message: this._l("toast.described") });
    } catch (err: any) {
      showToast(this, { message: this._errorText(err) });
    } finally {
      this._busy = false;
    }
  }

  private async _toggleBackups(ev: Event): Promise<void> {
    const target = ev.currentTarget as HTMLInputElement;
    const name = this._selected!;
    this._busy = true;
    try {
      await assignRepository(
        this.hass,
        this._entryId!,
        "backups",
        target.checked ? name : null
      );
      showToast(this, {
        message: this._l(
          target.checked ? "toast.backups_here" : "toast.backups_back"
        ),
      });
      const overview = await fetchRegistryOverview(this.hass);
      this._overview = overview;
      await this._loadList(this._entryId!);
    } catch (err: any) {
      target.checked = !target.checked;
      showToast(this, { message: this._errorText(err) });
    } finally {
      this._busy = false;
    }
  }

  private _startDelete(): void {
    this._deleting = true;
  }

  private _stopDelete(): void {
    this._deleting = false;
  }

  private async _delete(): Promise<void> {
    const name = this._selected!;
    this._busy = true;
    try {
      await deleteManagedRepository(this.hass, this._entryId!, name, name);
      const list = this._list;
      if (list) {
        this._lists = {
          ...this._lists,
          [this._entryId!]: {
            ...list,
            repositories: list.repositories.filter(
              (item) => item.name !== name
            ),
          },
        };
      }
      this._closeDetail();
      showToast(this, { message: this._l("toast.deleted", { name }) });
    } catch (err: any) {
      this._deleting = false;
      showToast(this, {
        message: this._l("toast.delete_failed", {
          reason: this._errorText(err),
        }),
      });
    } finally {
      this._busy = false;
    }
  }

  private _openCreate(): void {
    this._creating = true;
    this._newName = "";
    this._newPrivate = true;
    this._newDescription = "";
    this._createError = undefined;
  }

  private _closeCreate(): void {
    this._creating = false;
  }

  private _newNameInput(ev: Event): void {
    this._newName = (ev.currentTarget as HTMLInputElement).value;
  }

  private _newPrivateChanged(ev: Event): void {
    this._newPrivate = (ev.currentTarget as HTMLInputElement).checked;
  }

  private _newDescriptionInput(ev: Event): void {
    this._newDescription = (ev.currentTarget as HTMLInputElement).value;
  }

  private async _create(): Promise<void> {
    const part = tidyRepositoryPart(this._newName);
    this._busy = true;
    this._createError = undefined;
    try {
      const answer = await createManagedRepository(
        this.hass,
        this._entryId!,
        part,
        this._newPrivate,
        this._newDescription.trim()
      );
      this._creating = false;
      showToast(this, {
        message: this._l(
          answer.made_by === "registry"
            ? "toast.created"
            : "toast.created_upload",
          { name: answer.repository.name }
        ),
      });
      await this._loadList(this._entryId!);
    } catch (err: any) {
      this._createError = this._errorText(err);
    } finally {
      this._busy = false;
    }
  }

  private _startSignIn(): void {
    this._signIn = {};
  }

  private _changeToken(): void {
    this._signIn = {
      entryId: this._entryId,
      registry: this._account?.registry,
    };
  }

  private _signInClosed(ev: CustomEvent<{ finished: boolean }>): void {
    this._signIn = undefined;
    if (ev.detail.finished) {
      this._load();
    }
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        .content {
          padding: var(--ha-space-4);
          max-width: 1040px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-4);
        }
        .intro {
          margin: 0;
          color: var(--secondary-text-color);
        }
        .secondary {
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-m, 0.875rem);
        }
        .accounts {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
          gap: var(--ha-space-3);
        }
        .account {
          font: inherit;
          color: inherit;
          text-align: left;
          display: flex;
          gap: var(--ha-space-3);
          align-items: flex-start;
          padding: var(--ha-space-4);
          border-radius: var(--ha-border-radius-xl, 16px);
          border: 1px solid var(--divider-color);
          background: var(--card-background-color);
          cursor: pointer;
        }
        .account.on {
          border-color: var(--primary-color);
          background: color-mix(
            in srgb,
            var(--primary-color) 10%,
            var(--card-background-color)
          );
        }
        .account.add {
          border-style: dashed;
        }
        .text {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
          overflow-wrap: anywhere;
        }
        .state {
          font-size: var(--ha-font-size-s, 0.75rem);
        }
        .state.signed_in {
          color: var(--success-color);
        }
        .state.sign_in_again {
          color: var(--error-color);
        }
        .state.not_loaded {
          color: var(--warning-color);
        }
        .repositories {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
        }
        .head {
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
          flex-wrap: wrap;
        }
        .head h2 {
          margin: 0 auto 0 0;
          font-size: var(--ha-font-size-l, 1.125rem);
          font-weight: var(--ha-font-weight-medium, 500);
        }
        .chips {
          display: flex;
          flex-wrap: wrap;
          gap: var(--ha-space-2);
        }
        .chip {
          font: inherit;
          border: 1px solid var(--divider-color);
          border-radius: 16px;
          padding: 4px 12px;
          background: none;
          color: var(--primary-text-color);
          cursor: pointer;
        }
        .chip.on {
          background: color-mix(in srgb, var(--primary-color) 18%, transparent);
          border-color: var(--primary-color);
        }
        .rows {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
        }
        .row {
          font: inherit;
          color: inherit;
          width: 100%;
          text-align: left;
          padding: var(--ha-space-3) var(--ha-space-4);
          border-radius: var(--ha-border-radius-lg, 12px);
          border: 1px solid var(--divider-color);
          background: var(--card-background-color);
          cursor: pointer;
        }
        .row.on {
          border-color: var(--primary-color);
        }
        .tags {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 4px;
        }
        .badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: var(--ha-font-size-s, 0.75rem);
          padding: 2px 8px;
          border-radius: 10px;
          background: var(--secondary-background-color);
        }
        .badge ha-svg-icon {
          --mdc-icon-size: 14px;
        }
        .badge.public {
          color: var(--warning-color);
        }
        .badge.use {
          background: color-mix(in srgb, var(--primary-color) 16%, transparent);
        }
        .note {
          color: var(--secondary-text-color);
        }
        .empty {
          text-align: center;
          padding: var(--ha-space-8) var(--ha-space-4);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: var(--ha-space-2);
        }
        .empty ha-svg-icon {
          --mdc-icon-size: 48px;
          color: var(--secondary-text-color);
        }
        .empty h2 {
          margin: 0;
        }
        .center {
          display: grid;
          place-items: center;
          padding: var(--ha-space-6);
        }
        .scrim {
          position: fixed;
          inset: 0;
          z-index: 6;
          background: rgba(0, 0, 0, 0.4);
        }
        .panel,
        .sheet {
          position: fixed;
          z-index: 7;
          background: var(--card-background-color);
          color: var(--primary-text-color);
          overflow: auto;
          box-shadow: var(--ha-box-shadow-l, 0 8px 32px rgba(0, 0, 0, 0.3));
        }
        .panel {
          top: 0;
          right: 0;
          bottom: 0;
          width: min(420px, 100vw);
          border-radius: var(--ha-border-radius-2xl, 28px) 0 0
            var(--ha-border-radius-2xl, 28px);
        }
        .sheet {
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: min(560px, calc(100vw - 32px));
          max-height: calc(100vh - 48px);
          border-radius: var(--ha-border-radius-2xl, 28px);
        }
        .panel header,
        .sheet header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--ha-space-2);
          padding: var(--ha-space-4) var(--ha-space-4) 0 var(--ha-space-6);
        }
        .panel header h2,
        .sheet header h2 {
          margin: 0;
          font-size: var(--ha-font-size-l, 1.125rem);
          overflow-wrap: anywhere;
        }
        .panel-body {
          padding: var(--ha-space-4) var(--ha-space-6) var(--ha-space-6);
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-4);
        }
        .links,
        .row-actions {
          display: flex;
          flex-wrap: wrap;
          gap: var(--ha-space-2);
        }
        .row-actions {
          justify-content: flex-end;
        }
        dl {
          display: grid;
          grid-template-columns: auto 1fr;
          gap: 4px var(--ha-space-4);
          margin: 0;
        }
        dt {
          color: var(--secondary-text-color);
        }
        dd {
          margin: 0;
        }
        .setting {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--ha-space-3);
        }
        .setting.column {
          flex-direction: column;
          align-items: stretch;
        }
        .setting.column ha-button {
          align-self: flex-start;
        }
        .danger {
          border-top: 1px solid var(--divider-color);
          padding-top: var(--ha-space-3);
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
          align-items: flex-start;
        }
        .danger h3 {
          margin: 0;
          color: var(--error-color);
          font-size: var(--ha-font-size-m, 0.875rem);
        }
        .danger ha-two-key-confirm {
          align-self: stretch;
        }
        .name {
          display: flex;
          align-items: flex-start;
          gap: var(--ha-space-2);
        }
        .name .prefix {
          padding-top: 18px;
          color: var(--secondary-text-color);
          white-space: nowrap;
        }
        .name ha-input {
          flex: 1;
        }
        @media (max-width: 600px) {
          .panel {
            top: auto;
            left: 0;
            width: 100vw;
            max-height: 88vh;
            border-radius: var(--ha-border-radius-2xl, 28px)
              var(--ha-border-radius-2xl, 28px) 0 0;
          }
          .sheet {
            top: auto;
            bottom: 0;
            left: 0;
            transform: none;
            width: 100vw;
            border-radius: var(--ha-border-radius-2xl, 28px)
              var(--ha-border-radius-2xl, 28px) 0 0;
          }
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-container-registries": HaConfigContainerRegistries;
  }
}

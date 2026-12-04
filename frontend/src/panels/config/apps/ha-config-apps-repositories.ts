import { mdiDelete, mdiDeleteOff, mdiPlus } from "@mdi/js";
import type { CSSResultGroup } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import memoizeOne from "memoize-one";
import { fireEvent } from "../../../common/dom/fire_event";
import { caseInsensitiveStringCompare } from "../../../common/string/compare";
import "../../../components/data-table/ha-data-table";
import type { DataTableColumnContainer } from "../../../components/data-table/ha-data-table";
import "../../../components/ha-button";
import "../../../components/ha-icon-button";
import "../../../components/ha-svg-icon";
import "../../../components/ha-tooltip";
import type {
  HassioAddonInfo,
  HassioAddonRepository,
  HassioAddonsInfo,
} from "../../../data/hassio/addon";
import { fetchHassioAddonsInfo } from "../../../data/hassio/addon";
import { extractApiErrorMessage } from "../../../data/hassio/common";
import {
  addStoreRepository,
  fetchStoreRepositories,
  removeStoreRepository,
} from "../../../data/supervisor/store";
import {
  showAlertDialog,
  showConfirmationDialog,
  showPromptDialog,
} from "../../../dialogs/generic/show-dialog-box";
import "../../../layouts/hass-error-screen";
import "../../../layouts/hass-loading-screen";
import "../../../layouts/hass-subpage";
import type { HomeAssistant, Route } from "../../../types";
import { groupRepositories } from "./repository-groups";

import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";
import type { LocalizeFunc } from "../../../common/translations/localize";

interface RepositoryRowData {
  slug: string;
  name: string;
  maintainer: string;
  url: string;
}

@customElement("ha-config-apps-repositories")
export class HaConfigAppsRepositories extends LitElement {
  // Draws the page again when the language mode changes.
  private _lang = new LanguageModeController(this);

  // The page's strings in the chosen language mode, where they have Cantonese.
  private get _modeLocalize(): LocalizeFunc {
    return this._lang.cachedLocalizer(this.hass.localize);
  }

  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean }) public narrow = false;

  @property({ attribute: false }) public route!: Route;

  @state() private _repositories?: HassioAddonRepository[];

  @state() private _addon?: HassioAddonsInfo;

  @state() private _error?: string;

  protected firstUpdated() {
    this._loadData();
  }

  private _columns = memoizeOne(
    (
      localize: HomeAssistant["localize"],
      usedRepositories: string[]
    ): DataTableColumnContainer<RepositoryRowData> => ({
      name: {
        title: localize("ui.panel.config.apps.store.repositories"),
        main: true,
        sortable: true,
        filterable: true,
        direction: "asc" as const,
        flex: 2,
      },
      maintainer: {
        title: localize("ui.panel.config.apps.repositories.maintainer"),
        sortable: true,
        filterable: true,
        flex: 1,
      },
      url: {
        title: localize("ui.panel.config.apps.repositories.url"),
        sortable: true,
        filterable: true,
        flex: 2,
      },
      actions: {
        title: "",
        label: localize("ui.panel.config.apps.repositories.remove"),
        type: "icon-button",
        showNarrow: true,
        lastFixed: true,
        template: (row) => {
          const used = usedRepositories.includes(row.slug);
          return html`
            <ha-tooltip .for="delete-btn-${row.slug}">
              ${localize(
                used
                  ? "ui.panel.config.apps.repositories.used"
                  : "ui.panel.config.apps.repositories.remove"
              )}
            </ha-tooltip>
            <ha-icon-button
              .id="delete-btn-${row.slug}"
              .disabled=${used}
              .slug=${row.slug}
              .path=${used ? mdiDeleteOff : mdiDelete}
              .label=${localize("ui.panel.config.apps.repositories.remove")}
              hide-title
              @click=${this._removeRepository}
              class="delete"
            ></ha-icon-button>
          `;
        },
      },
    })
  );

  private _groups = memoizeOne((repos: HassioAddonRepository[]) =>
    groupRepositories(repos, (a, b) =>
      caseInsensitiveStringCompare(a, b, this.hass.locale.language)
    )
  );

  private _filteredUsedRepositories = memoizeOne(
    (repos: HassioAddonRepository[], addons: HassioAddonInfo[]) =>
      repos
        .filter((repo) =>
          addons.some((addon) => addon.repository === repo.slug)
        )
        .map((repo) => repo.slug)
  );

  private _data = memoizeOne(
    (repos: HassioAddonRepository[]): RepositoryRowData[] =>
      repos.map((repo) => ({
        slug: repo.slug,
        name: repo.name,
        maintainer: repo.maintainer,
        url: repo.url,
      }))
  );

  protected render() {
    if (this._error) {
      return html`
        <hass-error-screen
          .hass=${this.hass}
          .error=${this._error}
        ></hass-error-screen>
      `;
    }

    if (!this._repositories || !this._addon) {
      return html`
        <hass-loading-screen
          .hass=${this.hass}
          .narrow=${this.narrow}
        ></hass-loading-screen>
      `;
    }

    const { builtIn, own: repositories } = this._groups(this._repositories);
    const usedRepositories = this._filteredUsedRepositories(
      repositories,
      this._addon.addons
    );

    return html`
      <hass-subpage
        .hass=${this.hass}
        .narrow=${this.narrow}
        .route=${this.route}
        back-path="/config/apps/available"
        .header=${this._modeLocalize("ui.panel.config.apps.store.repositories")}
      >
        <div class="content">
          ${
            builtIn.length
              ? html`<section
                  class="built-in"
                  aria-labelledby="built-in-heading"
                >
                  <h2 id="built-in-heading">
                    ${this._modeLocalize(
                      "ui.panel.config.apps.repositories.built_in_title"
                    )}
                  </h2>
                  <p>
                    ${this._modeLocalize(
                      "ui.panel.config.apps.repositories.built_in_description"
                    )}
                  </p>
                  <ul>
                    ${builtIn.map(
                      (repo) =>
                        html`<li>
                          <span class="name">${repo.name}</span>
                          <span class="badge"
                            >${this._modeLocalize(
                              "ui.panel.config.apps.repositories.built_in"
                            )}</span
                          >
                          <span class="meta"
                            >${[repo.maintainer, repo.url]
                              .filter(Boolean)
                              .join(" · ")}</span
                          >
                        </li>`
                    )}
                  </ul>
                  <h2>
                    ${this._modeLocalize(
                      "ui.panel.config.apps.repositories.own_title"
                    )}
                  </h2>
                </section>`
              : nothing
          }
          <ha-data-table
            .columns=${this._columns(this._modeLocalize, usedRepositories)}
            .data=${this._data(repositories)}
            .noDataText=${this._modeLocalize(
              "ui.panel.config.apps.repositories.no_repositories"
            )}
            id="slug"
            has-fab
          ></ha-data-table>
        </div>
        <ha-button size="l" @click=${this._showAddRepositoryDialog}>
          <ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.apps.repositories.add")}
        </ha-button>
      </hass-subpage>
    `;
  }

  private async _showAddRepositoryDialog() {
    showPromptDialog(this, {
      title: this._modeLocalize("ui.panel.config.apps.repositories.add_title"),
      inputLabel: this._modeLocalize("ui.panel.config.apps.repositories.url"),
      inputType: "url",
      confirmText: this._modeLocalize("ui.panel.config.apps.repositories.add"),
      action: async (url) => {
        try {
          await addStoreRepository(this.hass, url!);
          await this._loadData();
          fireEvent(this, "apps-collection-refresh", { collection: "store" });
        } catch (err: any) {
          showAlertDialog(this, {
            text: extractApiErrorMessage(err),
          });
          throw err;
        }
      },
    });
  }

  private _removeRepository = async (ev: Event) => {
    const slug = (ev.currentTarget as any).slug;
    const repo = this._repositories?.find((r) => r.slug === slug);

    showConfirmationDialog(this, {
      title: this._modeLocalize("ui.panel.config.apps.repositories.remove"),
      text: this._modeLocalize(
        "ui.panel.config.apps.repositories.confirm_remove",
        { name: repo?.name || slug }
      ),
      destructive: true,
      confirmText: this._modeLocalize(
        "ui.panel.config.apps.repositories.remove"
      ),
      action: async () => {
        try {
          await removeStoreRepository(this.hass, slug);
          await this._loadData();
          fireEvent(this, "apps-collection-refresh", { collection: "store" });
        } catch (err: any) {
          showAlertDialog(this, {
            text: extractApiErrorMessage(err),
          });
          throw err;
        }
      },
    });
  };

  private async _loadData(): Promise<void> {
    try {
      const [repositories, addon] = await Promise.all([
        fetchStoreRepositories(this.hass),
        fetchHassioAddonsInfo(this.hass),
      ]);
      this._repositories = repositories;
      this._addon = addon;
    } catch (err: any) {
      this._error = extractApiErrorMessage(err);
    }
  }

  static styles: CSSResultGroup = css`
    :host {
      display: block;
      height: 100%;
    }
    .content {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .built-in {
      flex: none;
      padding: var(--ha-space-4) var(--ha-space-4) 0;
    }
    h2 {
      margin: var(--ha-space-4) 0 var(--ha-space-2);
      font-size: var(--ha-font-size-l);
      font-weight: var(--ha-font-weight-medium);
    }
    .built-in h2:first-child {
      margin-top: 0;
    }
    .built-in p {
      margin: 0 0 var(--ha-space-2);
      color: var(--secondary-text-color);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ha-space-1) var(--ha-space-2);
      min-height: 48px;
      padding: var(--ha-space-2) 0;
      border-bottom: 1px solid var(--divider-color);
    }
    .name {
      font-weight: var(--ha-font-weight-medium);
      overflow-wrap: anywhere;
    }
    .badge {
      padding: 0 var(--ha-space-2);
      border-radius: var(--ha-border-radius-pill, 999px);
      background: var(--secondary-background-color);
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
    }
    .meta {
      flex-basis: 100%;
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
      overflow-wrap: anywhere;
    }
    ha-data-table {
      flex: 1;
      min-height: 240px;
      width: 100%;
      --data-table-border-width: 0;
    }
    ha-icon-button.delete {
      color: var(--error-color);
    }
    ha-button[size="l"] {
      position: fixed;
      right: calc(var(--ha-space-4) + var(--safe-area-inset-right));
      bottom: calc(var(--ha-space-4) + var(--safe-area-inset-bottom));
      inset-inline-end: calc(var(--ha-space-4) + var(--safe-area-inset-right));
      inset-inline-start: initial;
      z-index: 1;
      --ha-button-box-shadow: var(--ha-box-shadow-l);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-apps-repositories": HaConfigAppsRepositories;
  }
}

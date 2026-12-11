import {
  mdiDotsVertical,
  mdiPower,
  mdiRefresh,
  mdiUpdate,
  mdiWrench,
} from "@mdi/js";
import type { UnsubscribeFunc } from "home-assistant-js-websocket";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { keyed } from "lit/directives/keyed";
import { styleMap } from "lit/directives/style-map";
import { customElement, property, state } from "lit/decorators";
import memoizeOne from "memoize-one";
import { isComponentLoaded } from "../../../common/config/is_component_loaded";
import { restoreScroll } from "../../../common/decorators/restore-scroll";
import { computeStateName } from "../../../common/entity/compute_state_name";
import { ctrlOrCmdLabel } from "../../../common/keyboard/ctrl-or-cmd";
import { ShortcutManager } from "../../../common/keyboard/shortcuts";
import { PageLockController } from "../../../common/locks/page-lock-controller";
import {
  joinForMode,
  textParts,
  withLanguageMode,
} from "../../../common/language-mode/language-mode";
import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";
import type { LanguageMode } from "../../../common/preferences/personal-preferences";
import "../../../components/ha-dropdown";
import type { HaDropdownSelectEvent } from "../../../components/ha-dropdown";
import "../../../components/ha-dropdown-item";
import "../../../components/ha-icon-button";
import "../../../components/ha-svg-icon";
import "../../../components/ha-menu-button";
import "../../../components/ha-tip";
import { navigate } from "../../../common/navigate";
import { searchCountText } from "../../../components/ha-top-bar-search";
import type {
  HASSDomEvent,
  HASSDomTargetEvent,
} from "../../../common/dom/fire_event";
import "../../../components/page/ha-page-footer";
import "../../../components/page/ha-page-lock-banner";
import "../../../components/page/ha-page-tools";
import { fetchBackupInfo } from "../../../data/backup";
import { getConfigEntries } from "../../../data/config_entries";
import type { CloudStatus } from "../../../data/cloud";
import type { RepairsIssue } from "../../../data/repairs";
import {
  severitySort,
  subscribeRepairsIssueRegistry,
} from "../../../data/repairs";
import type { UpdateEntity } from "../../../data/update";
import {
  checkForEntityUpdates,
  filterUpdateEntitiesParameterized,
} from "../../../data/update";
import { showRestartDialog } from "../../../dialogs/restart/show-dialog-restart";
import { showShortcutsDialog } from "../../../dialogs/shortcuts/show-shortcuts-dialog";
import type { PageNavigation } from "../../../layouts/hass-tabs-subpage";
import { ChildPanelReady } from "../../../layouts/panel-ready";
import { SubscribeMixin } from "../../../mixins/subscribe-mixin";
import { haStyle, haStyleScrollbar } from "../../../resources/styles";
import type { LocalizeFunc } from "../../../common/translations/localize";
import type { HomeAssistant } from "../../../types";
import { isMobileClient } from "../../../util/is_mobile";
import { configSections } from "../config-sections";
import { summarizeUpdateNames } from "./attention-names";
import "./ha-config-navigation";
import { sectionCounts, sectionSummaries } from "./section-summaries";
import {
  SettingsDramaController,
  settingsMotionStyles,
} from "./settings-motion";

type DashboardSummary<Key extends string, Item> = Record<Key, Item[]> & {
  total: number;
};

const randomTip = (
  openFn: any,
  openHelpFn: any,
  hass: HomeAssistant,
  narrow: boolean
) => {
  // The tips follow the language mode; they are picked once per visit.
  const localize = withLanguageMode(hass.localize) as LocalizeFunc;
  const weighted: string[] = [];
  let tips = [
    {
      content: localize("ui.panel.config.tips.help_articles", {
        help_link: html`<a href="#" @click=${openHelpFn}
          >${localize("ui.panel.config.tips.help_articles_link")}</a
        >`,
      }),
      weight: 2,
      narrow: true,
    },
  ];

  if (hass?.enableShortcuts && !isMobileClient) {
    const localizeParam = {
      keyboard_shortcut: html`<a href="#" @click=${openFn}
        >${localize("ui.tips.keyboard_shortcut")}</a
      >`,
    };

    if (hass.user?.is_admin) {
      tips.push({
        content: localize("ui.tips.key_c_tip", localizeParam),
        weight: 1,
        narrow: false,
      });
    }
    tips.push(
      {
        content: localize("ui.tips.key_m_tip", localizeParam),
        weight: 1,
        narrow: false,
      },
      {
        content: localize("ui.tips.key_a_tip", localizeParam),
        weight: 1,
        narrow: false,
      },
      {
        content: localize("ui.tips.key_shortcut_quick_search", {
          ...localizeParam,
          modifier: ctrlOrCmdLabel(hass.localize),
        }),
        weight: 1,
        narrow: false,
      }
    );
  }

  if (narrow) {
    tips = tips.filter((tip) => tip.narrow);
  }

  tips.forEach((tip) => {
    for (let i = 0; i < tip.weight; i++) {
      weighted.push(tip.content);
    }
  });

  return weighted[Math.floor(Math.random() * weighted.length)];
};

@customElement("ha-config-dashboard")
class HaConfigDashboard extends SubscribeMixin(LitElement) {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean, reflect: true }) public narrow = false;

  @property({ attribute: "is-wide", type: Boolean }) public isWide = false;

  @property({ attribute: false }) public cloudStatus?: CloudStatus;

  @state() private _tip?: string;

  // Opening a tile and coming back returns to the same place in the list,
  // as on the pages built on the shared subpage layouts. The decorator reads
  // the value; the compiler cannot see that.
  // @ts-ignore
  @restoreScroll(".content") private _savedScrollPos?: number;

  @state() private _repairsIssues: DashboardSummary<"issues", RepairsIssue> = {
    issues: [],
    total: 0,
  };

  @state() private _filter = "";

  /** The search is in the page's own bar, which never scrolls. */
  @state() private _searchOpen = false;

  /** What the search shows, reported by the navigation below. */
  @state() private _matches = { shown: 0, total: 0 };

  private _shortcuts = new ShortcutManager();

  @state() private _integrations?: number;

  /** How many backups there are, for the Backups tile; read once. */
  @state() private _backups?: number;

  private _pageLock = new PageLockController(this);

  // Keeps the motion strength attribute in step with the person's choice.
  protected readonly _drama = new SettingsDramaController(this);

  // The last attention count, so the numeral pops only when it changes.
  private _lastAttention?: number;

  public constructor() {
    super();
    new ChildPanelReady(this);
  }

  private _pages = memoizeOne(
    (hasExternalSettings, isAppsInfoDismissed, isHassioLoaded) => {
      const filterApps = (pages: PageNavigation[]) =>
        isAppsInfoDismissed && !isHassioLoaded
          ? pages.filter((page) => page.path !== "/config/apps")
          : pages;
      return [
        ...filterApps(configSections.dashboard),
        ...(hasExternalSettings
          ? configSections.dashboard_external_settings
          : []),
        ...configSections.dashboard_2,
        ...configSections.dashboard_3,
        ...configSections.backup,
      ];
    }
  );

  public hassSubscribe(): UnsubscribeFunc[] {
    return [
      subscribeRepairsIssueRegistry(this.hass.connection!, (repairs) => {
        const repairsIssues = repairs.issues.filter((issue) => !issue.ignored);

        this._repairsIssues = {
          issues: repairsIssues
            .sort((a, b) => severitySort[a.severity] - severitySort[b.severity])
            .slice(0, repairsIssues.length === 3 ? repairsIssues.length : 2),
          total: repairsIssues.length,
        };

        const integrations = new Set<string>();
        for (const issue of this._repairsIssues.issues) {
          integrations.add(issue.domain);
        }
        this.hass.loadBackendTranslation("issues", [...integrations]);
      }),
    ];
  }

  private _counts = memoizeOne(
    (
      devices: HomeAssistant["devices"],
      states: HomeAssistant["states"],
      areas: HomeAssistant["areas"],
      floors: HomeAssistant["floors"],
      panels: HomeAssistant["panels"],
      config: HomeAssistant["config"],
      integrations: number | undefined,
      backups: number | undefined
    ) =>
      sectionCounts(
        { devices, states, areas, floors, panels, config },
        integrations,
        backups
      )
  );

  private _summaries = memoizeOne(
    (
      devices: HomeAssistant["devices"],
      states: HomeAssistant["states"],
      areas: HomeAssistant["areas"],
      floors: HomeAssistant["floors"],
      panels: HomeAssistant["panels"],
      config: HomeAssistant["config"],
      integrations: number | undefined,
      localize: HomeAssistant["localize"],
      mode: LanguageMode
    ) => {
      const counts = sectionCounts(
        { devices, states, areas, floors, panels, config },
        integrations
      );
      const english = sectionSummaries(counts, localize);
      if (mode === "english") {
        return english;
      }
      // Each summary is joined as a whole, so two languages read as one line
      // per language instead of being mixed inside the sentence.
      const cantonese = sectionSummaries(counts, (key, values) => {
        const parts = textParts(localize, key, values);
        return parts.cantonese ?? parts.english;
      });
      return Object.fromEntries(
        Object.entries(english).map(([path, text]) => [
          path,
          joinForMode({ english: text, cantonese: cantonese[path] }, mode),
        ])
      );
    }
  );

  // Draws the page again when the language mode changes.
  private _lang = new LanguageModeController(this);

  // A string that follows the language mode where it has Cantonese.
  private _t = (
    key: string,
    values?: Record<string, string | number>
  ): string => this._lang.text(this.hass.localize, key, values);

  public connectedCallback(): void {
    super.connectedCallback();
    // The slash key opens the search, except while typing in a field.
    this._shortcuts.add({
      "/": {
        handler: (ev) => {
          if (!this._searchOpen) {
            ev.preventDefault();
            this._searchOpen = true;
          }
        },
      },
    });
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._shortcuts.remove();
  }

  protected firstUpdated(changedProps: PropertyValues<this>): void {
    super.firstUpdated(changedProps);
    if (this.hass.user?.is_admin) {
      getConfigEntries(this.hass).then(
        (entries) => {
          this._integrations = new Set(
            entries.map((entry) => entry.domain)
          ).size;
        },
        () => undefined
      );
      if (isComponentLoaded(this.hass.config, "backup")) {
        fetchBackupInfo(this.hass).then(
          (info) => {
            this._backups = info.backups.length;
          },
          () => undefined
        );
      }
    }
  }

  private _updateNames(
    updates: Parameters<typeof computeStateName>[0][]
  ): string {
    return summarizeUpdateNames(
      updates.map((entity) => computeStateName(entity)),
      (names, count) =>
        this._t("ui.panel.config.dashboard.updates_more", { names, count })
    );
  }

  /** Pending updates and repairs together: what needs the person. */
  private _attentionCount(): number {
    const { updates, total } = this._filterUpdateEntitiesParameterized(
      this.hass.states,
      this.hass.entities,
      this.hass.formatEntityName
    );
    return (
      (updates.length ? total : 0) +
      (this._repairsIssues.issues.length ? this._repairsIssues.total : 0)
    );
  }

  private _issueTitle(issue: RepairsIssue): string {
    return (
      this.hass.localize(
        `component.${issue.domain}.issues.${issue.translation_key || issue.issue_id}.title`,
        issue.translation_placeholders || {}
      ) || `${issue.domain}: ${issue.translation_key || issue.issue_id}`
    );
  }

  protected render(): TemplateResult {
    const { updates: canInstallUpdates, total: totalUpdates } =
      this._filterUpdateEntitiesParameterized(
        this.hass.states,
        this.hass.entities,
        this.hass.formatEntityName
      );

    const { issues: repairsIssues, total: totalRepairIssues } =
      this._repairsIssues;

    const attention = this._attentionCount();
    const popped =
      this._lastAttention !== undefined && this._lastAttention !== attention;

    const locked = this._pageLock.locked;
    const title = this._t("panel.config");

    return html`
      <header>
        ${
          this.narrow
            ? html`<ha-menu-button
                .hass=${this.hass}
                .narrow=${this.narrow}
              ></ha-menu-button>`
            : nothing
        }
        <div class="spacer" ?hidden=${this._searchOpen && this.narrow}></div>
        <ha-top-bar-search
          .localize=${this.hass.localize}
          .label=${this._t("ui.panel.config.dashboard.search")}
          .value=${this._filter}
          .countText=${
            this._matches.total
              ? searchCountText(
                  this._lang.cachedLocalizer(this.hass.localize),
                  {
                    current: this._matches.shown,
                    total: this._matches.total,
                  }
                )
              : undefined
          }
          .open=${this._searchOpen}
          .wide=${!this.narrow}
          @top-bar-search-open=${this._openSearch}
          @top-bar-search-close=${this._closeSearch}
          @top-bar-search-input=${this._filterChanged}
        ></ha-top-bar-search>
        <ha-page-tools
          no-find
          ?hidden=${this._searchOpen && this.narrow}
          .compact=${this.narrow}
          .pageTitle=${title}
        ></ha-page-tools>
        <ha-dropdown
          ?hidden=${this._searchOpen && this.narrow}
          ?inert=${locked}
          @wa-select=${this._handleMenuAction}
        >
          <ha-icon-button
            slot="trigger"
            .label=${this._t("ui.common.menu")}
            .path=${mdiDotsVertical}
          ></ha-icon-button>

          <ha-dropdown-item value="check-updates">
            ${this._t("ui.panel.config.updates.check_updates")}
            <ha-svg-icon slot="icon" .path=${mdiRefresh}></ha-svg-icon>
          </ha-dropdown-item>

          <ha-dropdown-item value="restart">
            ${this._t("ui.panel.config.system_dashboard.restart_homeassistant")}
            <ha-svg-icon slot="icon" .path=${mdiPower}></ha-svg-icon>
          </ha-dropdown-item>
        </ha-dropdown>
      </header>
      ${locked ? html`<ha-page-lock-banner></ha-page-lock-banner>` : nothing}
      <div
        class="content ha-scrollbar"
        ?inert=${locked}
        @scroll=${this._saveScrollPos}
      >
        <section class="hero rise">
          <h1>${title}</h1>
        </section>
        ${
          attention
            ? html`<section
                class="attention rise"
                style=${styleMap({ "--i": "1" })}
              >
                ${keyed(
                  attention,
                  html`<span
                    class=${popped ? "numeral pop" : "numeral"}
                    aria-hidden="true"
                    >${attention}</span
                  >`
                )}
                <div class="attention-body">
                  <strong
                    >${this._t("ui.panel.config.dashboard.attention", {
                      count: attention,
                    })}</strong
                  >
                  <div class="attention-links">
                    ${
                      canInstallUpdates.length
                        ? html`<a href="/config/updates?historyBack=1">
                            <ha-svg-icon .path=${mdiUpdate}></ha-svg-icon>
                            <span class="link-text">
                              <span
                                >${this._t(
                                  "ui.panel.config.dashboard.updates_ready",
                                  { count: totalUpdates }
                                )}</span
                              >
                              <small
                                >${this._updateNames(canInstallUpdates)}</small
                              >
                            </span>
                            <span class="link-action"
                              >${this._t(
                                "ui.panel.config.dashboard.review_updates"
                              )}</span
                            >
                          </a>`
                        : nothing
                    }
                    ${
                      repairsIssues.length
                        ? html`<a href="/config/repairs?historyBack=1">
                            <ha-svg-icon .path=${mdiWrench}></ha-svg-icon>
                            <span class="link-text">
                              <span
                                >${this._t(
                                  "ui.panel.config.dashboard.repairs_waiting",
                                  { count: totalRepairIssues }
                                )}</span
                              >
                              <small
                                >${this._issueTitle(repairsIssues[0])}</small
                              >
                            </span>
                            <span class="link-action"
                              >${this._t(
                                "ui.panel.config.dashboard.fix_repairs"
                              )}</span
                            >
                          </a>`
                        : nothing
                    }
                  </div>
                </div>
              </section>`
            : nothing
        }
        <ha-config-navigation
          grid
          .hass=${this.hass}
          .counts=${this._counts(
            this.hass.devices,
            this.hass.states,
            this.hass.areas,
            this.hass.floors,
            this.hass.panels,
            this.hass.config,
            this._integrations,
            this._backups
          )}
          .narrow=${this.narrow}
          .filter=${this._filter}
          @config-navigation-matches=${this._matchesChanged}
          .summaries=${this._summaries(
            this.hass.devices,
            this.hass.states,
            this.hass.areas,
            this.hass.floors,
            this.hass.panels,
            this.hass.config,
            this._integrations,
            this.hass.localize,
            this._lang.mode
          )}
          .pages=${this._pages(
            this.hass.auth.external?.config.hasSettingsScreen,
            this.hass.userData?.apps_info_dismissed,
            isComponentLoaded(this.hass.config, "hassio")
          )}
        ></ha-config-navigation>
        <ha-tip>${this._tip}</ha-tip>
      </div>
      ${
        this.narrow
          ? nothing
          : html`<ha-page-footer .locked=${locked}></ha-page-footer>`
      }
    `;
  }

  private _saveScrollPos(ev: HASSDomTargetEvent<HTMLDivElement>): void {
    this._savedScrollPos = ev.target.scrollTop;
  }

  private _openSearch(ev: Event): void {
    ev.stopPropagation();
    this._searchOpen = true;
  }

  /** Gives the bar back. The page stays where it is and the words stay. */
  private _closeSearch(ev: Event): void {
    ev.stopPropagation();
    this._searchOpen = false;
  }

  private _matchesChanged(
    ev: HASSDomEvent<HASSDomEvents["config-navigation-matches"]>
  ): void {
    ev.stopPropagation();
    this._matches = ev.detail;
  }

  private _filterChanged(ev: CustomEvent<{ value: string }>): void {
    this._filter = ev.detail.value ?? "";
  }

  protected override updated(changedProps: PropertyValues<this>): void {
    super.updated(changedProps);

    // Remembered after the draw, so the next change of the count can pop.
    this._lastAttention = this._attentionCount();

    if (!this._tip && changedProps.has("hass")) {
      this._tip = randomTip(
        this._openShortcutDialog,
        this._openHelpArticles,
        this.hass,
        this.narrow
      );
    }
  }

  private _openHelpArticles(ev: Event) {
    ev.preventDefault();

    navigate("/config/help");
  }

  private _openShortcutDialog(ev: Event) {
    ev.preventDefault();

    showShortcutsDialog(this);
  }

  private _filterUpdateEntitiesParameterized = memoizeOne(
    (
      entities: HomeAssistant["states"],
      entityRegistry: HomeAssistant["entities"],
      formatEntityName: HomeAssistant["formatEntityName"]
    ): DashboardSummary<"updates", UpdateEntity> => {
      const updates = filterUpdateEntitiesParameterized(
        entities,
        formatEntityName,
        false,
        false
      ).filter((entity) => !entityRegistry[entity.entity_id]?.hidden);

      return {
        updates: updates.slice(0, updates.length === 3 ? updates.length : 2),
        total: updates.length,
      };
    }
  );

  private async _handleMenuAction(ev: HaDropdownSelectEvent) {
    const action = ev.detail.item.value;
    switch (action) {
      case "check-updates":
        checkForEntityUpdates(this, this.hass);
        break;
      case "restart":
        showRestartDialog(this);
        break;
    }
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      haStyleScrollbar,
      settingsMotionStyles,
      css`
        :host {
          display: flex;
          flex-direction: column;
          height: 100vh;
          height: 100dvh;
          box-sizing: border-box;
          padding-top: var(--safe-area-inset-top, 0px);
          background: var(--primary-background-color);
        }

        header {
          flex: none;
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
          padding: var(--ha-space-4) var(--ha-space-8) 0;
          padding-inline-end: calc(
            var(--ha-space-8) + var(--safe-area-inset-right, 0px)
          );
          color: var(--sidebar-icon-color);
        }
        :host([narrow]) header {
          padding: var(--ha-space-2) var(--ha-space-2) 0;
        }
        .spacer {
          flex: 1;
        }
        [hidden] {
          display: none !important;
        }
        :host(:not([narrow])) ha-top-bar-search {
          margin-inline-end: var(--ha-space-2);
        }
        ha-page-footer,
        ha-page-lock-banner {
          flex: none;
        }

        .content {
          flex: 1;
          min-height: 0;
          overflow: auto;
          box-sizing: border-box;
          padding: var(--ha-space-3) var(--ha-space-8) var(--ha-space-6);
          padding-right: calc(
            var(--ha-space-8) + var(--safe-area-inset-right, 0px)
          );
        }
        :host([narrow]) .content {
          padding: var(--ha-space-2) var(--ha-space-3)
            calc(var(--ha-space-6) + var(--safe-area-inset-bottom, 0px));
        }

        .hero {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-5);
          margin-bottom: var(--ha-space-6);
        }
        /* The shared heading style keeps one line with an ellipsis; the big
           title wraps instead, so no word is ever cut. */
        .hero h1 {
          margin: 0;
          max-width: 100%;
          white-space: normal;
          overflow: visible;
          text-overflow: clip;
          overflow-wrap: anywhere;
          font-family: var(--ha-font-family-heading, inherit);
          font-size: clamp(40px, 7vw, 72px);
          font-weight: 800;
          font-stretch: 125%;
          letter-spacing: var(--ha-reading-letter-spacing, -0.03em);
          line-height: 1;
          color: var(--primary-text-color);
          unicode-bidi: plaintext;
        }

        .attention {
          display: flex;
          align-items: center;
          gap: var(--ha-space-5);
          margin-bottom: var(--ha-space-6);
          padding: var(--ha-space-5) var(--ha-space-6);
          border-radius: 32px;
          color: var(--primary-text-color);
          background: color-mix(
            in srgb,
            var(--warning-color) 38%,
            var(--primary-background-color)
          );
        }
        .numeral {
          flex: none;
          display: inline-block;
          font-size: 76px;
          font-weight: 800;
          font-stretch: 125%;
          line-height: 1;
          letter-spacing: var(--ha-reading-letter-spacing, -0.03em);
          font-variant-numeric: tabular-nums;
        }
        .attention-body {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
        }
        .attention-body > strong {
          font-size: var(--ha-font-size-xl);
          font-weight: var(--ha-font-weight-medium);
          unicode-bidi: plaintext;
        }
        .attention-links {
          display: flex;
          flex-wrap: wrap;
          min-width: 0;
          gap: var(--ha-space-2);
        }
        .attention-links a {
          flex: 1 1 240px;
          min-width: 0;
          display: flex;
          align-items: center;
          gap: var(--ha-space-3);
          min-height: 56px;
          box-sizing: border-box;
          padding: var(--ha-space-2) var(--ha-space-4);
          border-radius: 28px;
          color: var(--primary-text-color);
          text-decoration: none;
          background: color-mix(
            in srgb,
            var(--card-background-color) 60%,
            transparent
          );
        }
        .attention-links a:focus-visible {
          outline: 3px solid var(--primary-color);
          outline-offset: 2px;
        }
        .link-text {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          unicode-bidi: plaintext;
        }
        .link-text > * {
          min-width: 0;
          max-width: 100%;
        }
        .link-text small {
          display: -webkit-box;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
          overflow: hidden;
          overflow-wrap: anywhere;
          color: var(--secondary-text-color);
        }
        .link-action {
          flex: none;
          padding: var(--ha-space-2) var(--ha-space-4);
          border-radius: var(--ha-border-radius-pill);
          font-weight: var(--ha-font-weight-medium);
          background: var(--primary-color);
          color: var(--text-primary-color, #fff);
        }
        @media (max-width: 460px) {
          .attention {
            flex-direction: column;
            align-items: flex-start;
            padding: var(--ha-space-4);
          }
          .attention-body {
            align-self: stretch;
            width: 100%;
          }
          .attention-links {
            width: 100%;
          }
          .attention-links a {
            flex-basis: 100%;
            min-width: 0;
          }
        }
        /* Phone: a compact title, a 48 px search and a smaller attention
           block, so the first rows are on screen. */
        :host([narrow]) .hero {
          gap: var(--ha-space-3);
          margin-bottom: var(--ha-space-3);
        }
        :host([narrow]) .hero h1 {
          font-size: 22px;
          font-weight: 700;
          font-stretch: 100%;
          letter-spacing: var(--ha-reading-letter-spacing, -0.01em);
          line-height: 1.2;
        }
        :host([narrow]) .attention {
          gap: var(--ha-space-3);
          margin-bottom: var(--ha-space-3);
          padding: var(--ha-space-3) var(--ha-space-4);
          border-radius: 24px;
        }
        :host([narrow]) .numeral {
          font-size: 28px;
        }
        :host([narrow]) .attention-body {
          gap: var(--ha-space-2);
        }
        :host([narrow]) .attention-body > strong {
          font-size: 16px;
        }
        :host([narrow]) .attention-links a {
          min-height: 48px;
          padding: var(--ha-space-1) var(--ha-space-3);
          border-radius: 24px;
        }

        ha-tip {
          margin-top: var(--ha-space-6);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-dashboard": HaConfigDashboard;
  }
}

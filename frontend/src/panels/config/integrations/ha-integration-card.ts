import type { ContextType } from "@lit/context";
import { mdiFileCodeOutline, mdiPackageVariant, mdiWeb } from "@mdi/js";
import type { CSSResultGroup, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { classMap } from "lit/directives/class-map";
import memoizeOne from "memoize-one";
import { consume } from "../../../common/decorators/consume";
import { consumeLocalize } from "../../../common/decorators/consume-context-entry";
import { transform } from "../../../common/decorators/transform";
import type { LocalizeFunc } from "../../../common/translations/localize";
import "../../../components/ha-card";
import "../../../components/ha-ripple";
import "../../../components/ha-spinner";
import "../../../components/ha-svg-icon";
import "../../../components/ha-tooltip";
import "../../../components/item/ha-row-item";
import type { ConfigEntry } from "../../../data/config_entries";
import { ERROR_STATES } from "../../../data/config_entries";
import {
  brandsAccessTokenContext,
  configContext,
  devicesContext,
  uiContext,
} from "../../../data/context";
import type { DeviceRegistryEntry } from "../../../data/device/device_registry";
import type { EntityRegistryEntry } from "../../../data/entity/entity_registry";
import type {
  IntegrationLogInfo,
  IntegrationManifest,
} from "../../../data/integration";
import { domainToName, LogSeverity } from "../../../data/integration";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistantConfig, HomeAssistantUI } from "../../../types";
import { brandsUrl } from "../../../util/brands-url";
import type { ConfigEntryExtended } from "./ha-config-integrations";
import type {
  IntegrationCardStatusLevel,
  IntegrationCardSummary,
} from "./integration-card-summary";
import {
  CARD_STATE_LEVEL,
  computeIntegrationCardState,
  computeIntegrationCardSummary,
} from "./integration-card-summary";

import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";
import "../../../components/entity/ha-more-details-facts";
import { listFacts } from "../../../data/entity-details";

interface IntegrationCardStatus {
  level: IntegrationCardStatusLevel;
  message: string;
}

interface IntegrationCardIcon {
  id: string;
  path: string;
  label: string;
  className?: string;
}

@customElement("ha-integration-card")
export class HaIntegrationCard extends LitElement {
  @property() public domain!: string;

  @property({ attribute: false }) public items!: ConfigEntryExtended[];

  @property({ attribute: false }) public manifest?: IntegrationManifest;

  @property({ attribute: false })
  public entityRegistryEntries!: EntityRegistryEntry[];

  @property({ attribute: false }) public logInfo?: IntegrationLogInfo;

  @property({ attribute: false }) public domainEntities: string[] = [];

  @state()
  @consumeLocalize()
  private _localize!: LocalizeFunc;

  // Draws again when the language mode changes.
  private _lang = new LanguageModeController(this);

  // The strings in the chosen language mode, where they have Cantonese.
  private get _modeLocalize(): LocalizeFunc {
    return this._lang.cachedLocalizer(this._localize);
  }

  @state()
  @consume({ context: devicesContext, subscribe: true })
  private _devices!: ContextType<typeof devicesContext>;

  @state()
  @consume({ context: uiContext, subscribe: true })
  @transform<HomeAssistantUI, boolean | undefined>({
    transformer: ({ themes }) => themes?.darkMode,
  })
  private _darkMode?: boolean;

  @state()
  @consume({ context: configContext, subscribe: true })
  @transform<HomeAssistantConfig, string>({
    transformer: ({ auth }) => auth.data.hassUrl,
  })
  private _hassUrl!: string;

  @state()
  @consume({ context: brandsAccessTokenContext, subscribe: true })
  // @ts-ignore re-render trigger only, its value is never read
  private _brandsAccessToken?: string;

  // There is no hover on touch devices, so a tap on a tooltip anchor shows
  // the tooltip instead of following the card link.
  private _lastPointerType?: string;

  protected render(): TemplateResult {
    const entryState = computeIntegrationCardState(this.items);
    const isError = ERROR_STATES.includes(entryState);
    const debugLoggingEnabled = this.logInfo?.level === LogSeverity.DEBUG;

    const status = this._computeStatus(entryState, debugLoggingEnabled);

    // The entry list names a domain before the manifests arrive, so an
    // integration without a translated title is named by its bare domain
    // there. Prefer the manifest's name over that.
    const localizedName = this.items[0].localized_domain_name;
    const domainName =
      localizedName && localizedName !== this.domain
        ? localizedName
        : domainToName(this._modeLocalize, this.domain, this.manifest);

    return html`
      <ha-card
        outlined
        class=${classMap({
          "state-not-loaded": entryState === "not_loaded",
          "all-not-loaded": this.items.every(
            (entry) => entry.state === "not_loaded"
          ),
          "state-failed-unload": entryState === "failed_unload",
          "state-error": isError,
          "debug-logging": debugLoggingEnabled,
        })}
      >
        <a
          href=${`/config/integrations/integration/${this.domain}`}
          class="ripple-anchor"
        >
          <ha-ripple></ha-ripple>
          <ha-row-item>
            <img
              slot="start"
              alt=""
              src=${brandsUrl(
                {
                  domain: this.domain,
                  type: "icon",
                  darkOptimized: this._darkMode,
                },
                this._hassUrl
              )}
              crossorigin="anonymous"
              referrerpolicy="no-referrer"
              @error=${this._onImageError}
              @load=${this._onImageLoad}
            />
            <span
              slot="headline"
              class="name"
              role="heading"
              aria-level="3"
              title=${domainName}
              >${domainName}</span
            >
            ${this._renderSupportingText()}
          </ha-row-item>
          ${this._renderPill(status)}
        </a>
        <ha-more-details-facts
          class="facts"
          .facts=${listFacts([
            ["domain", this.domain],
            ["config_entries", this.items.map((entry) => entry.entry_id)],
            ["entry_state", entryState],
            ["source", [...new Set(this.items.map((entry) => entry.source))]],
          ])}
        ></ha-more-details-facts>
      </ha-card>
    `;
  }

  private _computeStatus(
    entryState: ConfigEntry["state"],
    debugLoggingEnabled: boolean
  ): IntegrationCardStatus | undefined {
    const level = CARD_STATE_LEVEL[entryState];
    if (level) {
      return {
        level,
        message: this._modeLocalize(
          `ui.panel.config.integrations.config_entry.state.${entryState}`
        ),
      };
    }
    if (debugLoggingEnabled) {
      return {
        level: "warning",
        message: this._modeLocalize(
          "ui.panel.config.integrations.config_entry.debug_logging_enabled"
        ),
      };
    }
    return undefined;
  }

  private _computeSupportingText(summary?: IntegrationCardSummary): string {
    if (!summary) {
      return this._modeLocalize(
        "ui.panel.config.integrations.config_entry.no_devices_or_entities"
      );
    }
    if (!summary.attention) {
      return this._modeLocalize(
        `ui.panel.config.integrations.config_entry.${summary.unit}`,
        { count: summary.count }
      );
    }
    const attentionState = summary.attentionState ?? "other";
    if (summary.attention >= summary.count) {
      return this._modeLocalize(
        "ui.panel.config.integrations.config_entry.attention.all",
        { count: summary.count, state: attentionState }
      );
    }
    return this._modeLocalize(
      "ui.panel.config.integrations.config_entry.attention.some",
      {
        count: summary.count,
        attention: summary.attention,
        state: attentionState,
      }
    );
  }

  private _renderPill(status?: IntegrationCardStatus): TemplateResult {
    const level = status?.level ?? "ok";
    return html`<span class="pill pill-${level}">
      ${
        status?.level === "progress"
          ? html`<ha-spinner size="tiny" aria-hidden="true"></ha-spinner>`
          : nothing
      }
      ${
        status
          ? status.message
          : this._modeLocalize(
              "ui.panel.config.integrations.config_entry.working"
            )
      }
    </span>`;
  }

  private _renderSupportingText(): TemplateResult {
    const devices = this._getDevices(this.items, this._devices);
    const summary = computeIntegrationCardSummary(
      this.items,
      devices,
      devices.length
        ? 0
        : this._getEntityCount(
            this.items,
            this.entityRegistryEntries,
            this.domainEntities
          )
    );

    const text = this._computeSupportingText(summary);

    return html`<span slot="supporting-text" class="supporting-text">
      <span class="text">${text}</span>
      ${this._renderIcons()}
    </span>`;
  }

  private _renderIcons(): TemplateResult | typeof nothing {
    const manifest = this.manifest;
    if (!manifest) {
      return nothing;
    }

    const icons: IntegrationCardIcon[] = [];

    if (!manifest.is_built_in) {
      icons.push({
        id: "icon-custom",
        path: mdiPackageVariant,
        label: this._modeLocalize(
          manifest.overwrites_built_in
            ? "ui.panel.config.integrations.config_entry.custom_overwrites_core"
            : "ui.panel.config.integrations.config_entry.custom_integration"
        ),
        className: manifest.overwrites_built_in ? "overwrites" : "custom",
      });
    }
    if (manifest.iot_class?.startsWith("cloud_")) {
      icons.push({
        id: "icon-cloud",
        path: mdiWeb,
        label: this._modeLocalize(
          "ui.panel.config.integrations.config_entry.depends_on_cloud"
        ),
      });
    }
    if (
      !manifest.config_flow &&
      !this.items.every((itm) => itm.source === "system")
    ) {
      icons.push({
        id: "icon-yaml",
        path: mdiFileCodeOutline,
        label: this._modeLocalize(
          "ui.panel.config.integrations.config_entry.no_config_flow"
        ),
      });
    }

    if (!icons.length) {
      return nothing;
    }

    return html`
      <span class="icons">
        ${icons.map(
          ({ id, path, label, className }) => html`
            <span
              id=${id}
              class="icon ${className ?? ""}"
              role="img"
              aria-label=${label}
              @pointerdown=${this._handleTooltipPointerDown}
              @click=${this._handleTooltipClick}
            >
              <ha-svg-icon .path=${path}></ha-svg-icon>
            </span>
            <ha-tooltip for=${id} trigger="hover focus click"
              >${label}</ha-tooltip
            >
          `
        )}
      </span>
    `;
  }

  private _handleTooltipPointerDown(ev: PointerEvent) {
    this._lastPointerType = ev.pointerType;
  }

  private _handleTooltipClick(ev: MouseEvent) {
    if (this._lastPointerType !== "touch") {
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
  }

  private _onImageLoad(ev: Event) {
    (ev.target as HTMLImageElement).style.visibility = "initial";
  }

  private _onImageError(ev: Event) {
    (ev.target as HTMLImageElement).style.visibility = "hidden";
  }

  private _getEntityCount = memoizeOne(
    (
      configEntry: ConfigEntryExtended[],
      entityRegistryEntries: EntityRegistryEntry[],
      domainEntities: string[]
    ): number => {
      if (!entityRegistryEntries) {
        return domainEntities.length;
      }

      const entryIds = configEntry
        .map((entry) => entry.entry_id)
        .filter(Boolean);

      if (!entryIds.length) {
        return domainEntities.length;
      }

      const entityRegEntities = entityRegistryEntries.filter(
        (entity) =>
          entity.config_entry_id && entryIds.includes(entity.config_entry_id)
      );

      if (entityRegEntities.length === domainEntities.length) {
        return domainEntities.length;
      }

      const entityIds = new Set<string>(
        entityRegEntities.map((reg) => reg.entity_id)
      );

      for (const entity of domainEntities) {
        entityIds.add(entity);
      }

      return entityIds.size;
    }
  );

  private _getDevices = memoizeOne(
    (
      configEntry: ConfigEntryExtended[],
      deviceRegistryEntries: ContextType<typeof devicesContext>
    ): DeviceRegistryEntry[] => {
      if (!deviceRegistryEntries) {
        return [];
      }
      const entryIds = configEntry.map((entry) => entry.entry_id);
      return Object.values(deviceRegistryEntries).filter((device) =>
        device.config_entries.some((entryId) => entryIds.includes(entryId))
      );
    }
  );

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        .facts {
          padding: 0 var(--ha-space-4) var(--ha-space-3);
          cursor: auto;
        }
        ha-card {
          display: flex;
          flex-direction: column;
          height: 100%;
          overflow: hidden;
          cursor: pointer;
          --state-color: var(--divider-color, #e0e0e0);
        }
        ha-card:hover {
          background-color: var(--ha-color-fill-neutral-quiet-resting);
        }
        .ripple-anchor {
          display: flex;
          flex-direction: column;
          flex: 1;
          position: relative;
          outline: none;
          /* ha-ripple adds a hover overlay that conflicts with ha-card:hover background change;
             neutralize it so hover matches the apps card (background-color only) */
          --ha-ripple-hover-color: transparent;
        }
        .ripple-anchor:focus-visible:before {
          position: absolute;
          display: block;
          content: "";
          inset: 0;
          background-color: var(--secondary-text-color);
          opacity: 0.08;
        }
        ha-card:has(.ripple-anchor:focus-visible) {
          outline: var(--ha-border-width-md) solid var(--primary-color);
          outline-offset: 2px;
        }
        ha-row-item {
          --ha-row-item-padding-block: var(--ha-space-4);
          --ha-row-item-padding-inline: var(--ha-space-4);
          --ha-row-item-gap: var(--ha-space-4);
        }
        ha-row-item::part(headline) {
          font-size: var(--ha-font-size-l);
        }
        ha-row-item::part(supporting-text) {
          overflow: visible;
        }
        .name {
          display: -webkit-box;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
          line-clamp: 2;
          overflow: hidden;
          overflow-wrap: anywhere;
          white-space: normal;
        }
        /* The brand icon sits on a soft rounded tile, as on the board. */
        img {
          box-sizing: border-box;
          width: 48px;
          height: 48px;
          padding: var(--ha-space-2);
          border-radius: var(--ha-border-radius-xl);
          background: var(--ha-color-surface-tone-2, rgba(0, 0, 0, 0.05));
          object-fit: contain;
        }
        .pill::before {
          content: "";
          flex: none;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: currentColor;
        }
        .pill:has(ha-spinner)::before {
          display: none;
        }
        .supporting-text {
          display: flex;
          align-items: center;
          gap: var(--ha-space-1);
          min-height: calc(
            var(--ha-font-size-s) * var(--ha-line-height-normal)
          );
        }
        .supporting-text .text,
        .status .text {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .pill {
          display: inline-flex;
          align-items: center;
          gap: var(--ha-space-1);
          align-self: flex-start;
          margin: 0 var(--ha-space-4) var(--ha-space-4);
          padding: 2px var(--ha-space-2);
          border-radius: var(--ha-border-radius-pill, 999px);
          font-size: var(--ha-font-size-s);
          font-weight: var(--ha-font-weight-medium);
          line-height: var(--ha-line-height-normal);
          background: var(--ha-color-fill-success-quiet-resting, #d7f5dc);
          color: var(--ha-color-on-success-normal, #0d5c1f);
        }
        .pill ha-spinner {
          --mdc-icon-size: 14px;
          --track-width: 2px;
        }
        .pill-error {
          background: var(--ha-color-fill-danger-quiet-resting, #fde3e1);
          color: var(--ha-color-on-danger-normal, #8c1d18);
        }
        .pill-warning {
          background: var(--ha-color-fill-warning-quiet-resting, #fdecc8);
          color: var(--ha-color-on-warning-normal, #7a4a00);
        }
        .pill-progress {
          background: var(--ha-color-fill-neutral-quiet-resting);
          color: var(--secondary-text-color);
        }
        .icons {
          display: flex;
          flex-shrink: 0;
          margin-inline-start: auto;
          margin-inline-end: calc(var(--ha-space-1) * -1);
        }
        .icon {
          display: flex;
          padding: var(--ha-space-1);
          /* 24px touch target around the 16px icon */
          margin-block: calc(var(--ha-space-1) * -1);
          color: var(--label-badge-grey);
          --mdc-icon-size: 16px;
        }
        .icon.custom {
          color: var(--warning-color);
        }
        .icon.overwrites {
          color: var(--error-color);
        }
        .debug-logging {
          --state-color: var(--warning-color);
          --ha-card-border-color: var(--state-color);
        }
        .state-error {
          --state-color: var(--error-color);
          --ha-card-border-color: var(--state-color);
        }
        .state-failed-unload {
          --state-color: var(--warning-color);
          --ha-card-border-color: var(--state-color);
        }
        .state-not-loaded {
          --state-color: var(--warning-color);
          --ha-card-border-color: var(--state-color);
        }
        .all-not-loaded {
          opacity: 0.8;
        }
        :host(.highlight) ha-card {
          --state-color: var(--primary-color);
          --ha-card-border-color: var(--state-color);
        }
        a {
          text-decoration: none;
          color: var(--primary-text-color);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-integration-card": HaIntegrationCard;
  }
}

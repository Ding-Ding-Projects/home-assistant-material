import {
  mdiAlertCircleOutline,
  mdiCheck,
  mdiCloseCircleOutline,
  mdiRemote,
} from "@mdi/js";
import type { CSSResultGroup, TemplateResult } from "lit";
import { LitElement, css, html } from "lit";
import { customElement, property } from "lit/decorators";
import "../../../../../components/ha-card";
import "../../../../../components/ha-icon-next";
import "../../../../../components/ha-svg-icon";
import "../../../../../components/item/ha-list-item-button";
import "../../../../../components/list/ha-list-nav";
import type { InfraredDevice } from "../../../../../data/infrared";
import "../../../../../layouts/hass-subpage";
import "../ha-protocol-stat-tiles";
import { haStyle } from "../../../../../resources/styles";
import type { HomeAssistant, Route } from "../../../../../types";

@customElement("infrared-config-dashboard")
export class InfraredConfigDashboard extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public route!: Route;

  @property({ type: Boolean }) public narrow = false;

  @property({ attribute: "is-wide", type: Boolean }) public isWide = false;

  @property({ attribute: false }) public devices: InfraredDevice[] = [];

  protected render(): TemplateResult {
    const devices = this.devices;
    const deviceCount = devices.length;
    const onlineCount = devices.filter((d) => d.online).length;

    const status =
      deviceCount === 0
        ? "offline"
        : onlineCount === deviceCount
          ? "online"
          : "warning";
    const statusIcon =
      status === "offline"
        ? mdiCloseCircleOutline
        : status === "warning"
          ? mdiAlertCircleOutline
          : mdiCheck;

    return html`
      <hass-subpage
        .hass=${this.hass}
        .narrow=${this.narrow}
        .header=${this.hass.localize("ui.panel.config.infrared.title")}
        back-path="/config/connectivity"
      >
        <div class="container">
          <div class="page-heading">
            <h1>${this.hass.localize("ui.panel.config.infrared.title")}</h1>
            <p>${this.hass.localize("ui.panel.config.infrared.summary")}</p>
          </div>
          <ha-protocol-stat-tiles
            .tiles=${[
              {
                label: this.hass.localize(
                  "ui.panel.config.infrared.tile_transmitters"
                ),
                value: deviceCount,
                icon: mdiRemote,
                tone: "warning",
              },
              {
                label: this.hass.localize(
                  "ui.panel.config.infrared.tile_online"
                ),
                value: onlineCount,
                icon: mdiCheck,
                tone: "success",
              },
            ]}
          ></ha-protocol-stat-tiles>
          <ha-card class="content network-status">
            <div class="card-content">
              <div class="heading">
                <div class="icon ${status}">
                  <ha-svg-icon .path=${statusIcon}></ha-svg-icon>
                </div>
                <div class="details">
                  ${this.hass.localize(
                    `ui.panel.config.infrared.status_${status}`
                  )}<br />
                  <small>
                    ${this.hass.localize(
                      "ui.panel.config.infrared.devices_online_summary",
                      { online: onlineCount, total: deviceCount }
                    )}
                  </small>
                </div>
                <ha-svg-icon class="logo" .path=${mdiRemote}></ha-svg-icon>
              </div>
            </div>
          </ha-card>

          <ha-card class="network-card">
            <div class="card-header">
              ${this.hass.localize("ui.panel.config.infrared.my_devices")}
            </div>
            <div class="card-content network-card-content">
              <ha-list-nav
                .ariaLabel=${this.hass.localize(
                  "ui.panel.config.infrared.my_devices"
                )}
              >
                <ha-list-item-button href="/config/infrared/devices">
                  <ha-svg-icon slot="start" .path=${mdiRemote}></ha-svg-icon>
                  <div slot="headline">
                    ${this.hass.localize(
                      "ui.panel.config.infrared.devices_count",
                      { count: deviceCount }
                    )}
                  </div>
                  <ha-icon-next slot="end"></ha-icon-next>
                </ha-list-item-button>
              </ha-list-nav>
            </div>
          </ha-card>
        </div>
      </hass-subpage>
    `;
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        .container {
          padding: var(--ha-space-2) var(--ha-content-gutter) var(--ha-space-4);
        }

        ha-card,
        ha-protocol-stat-tiles {
          margin: 0px auto var(--ha-space-4);
          max-width: var(--ha-content-width-narrow);
        }

        .page-heading {
          max-width: 600px;
          margin: var(--ha-space-4) auto 0;
        }

        .page-heading h1 {
          margin: 0;
          font-family: var(--ha-font-family-heading, inherit);
          font-size: var(--ha-font-size-4xl);
          font-weight: var(--ha-font-weight-medium);
          line-height: var(--ha-line-height-condensed);
          color: var(--primary-text-color);
        }

        .page-heading p {
          margin: var(--ha-space-1) 0 0;
          font-size: var(--ha-font-size-l);
          line-height: var(--ha-line-height-normal);
          color: var(--secondary-text-color);
        }

        .content {
          margin-top: var(--ha-space-4);
        }

        .network-card {
          overflow: hidden;
        }

        .network-card .card-content {
          padding: 0;
        }

        .network-card .card-header {
          padding-bottom: var(--ha-space-2);
        }

        .network-status div.heading {
          display: flex;
          align-items: center;
          column-gap: var(--ha-space-4);
        }

        .network-status div.heading .logo {
          height: 40px;
          width: 40px;
          margin-inline-start: auto;
          color: var(--secondary-text-color);
        }

        .network-status div.heading .icon {
          position: relative;
          border-radius: var(--ha-border-radius-2xl);
          width: var(--ha-space-10);
          height: var(--ha-space-10);
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          flex-shrink: 0;
          --icon-color: var(--primary-color);
        }

        .network-status div.heading .icon.online {
          --icon-color: var(--success-color);
        }

        .network-status div.heading .icon.warning {
          --icon-color: var(--warning-color);
        }

        .network-status div.heading .icon.offline {
          --icon-color: var(--error-color);
        }

        .network-status div.heading .icon::before {
          display: block;
          content: "";
          position: absolute;
          inset: 0;
          background-color: var(--icon-color, var(--primary-color));
          opacity: 0.2;
        }

        .network-status div.heading .icon ha-svg-icon {
          color: var(--icon-color, var(--primary-color));
          width: var(--ha-space-6);
          height: var(--ha-space-6);
        }

        .network-status div.heading .details {
          font-size: var(--ha-font-size-xl);
          font-weight: var(--ha-font-weight-normal);
          line-height: var(--ha-line-height-condensed);
          color: var(--primary-text-color);
        }

        .network-status small {
          font-size: var(--ha-font-size-m);
          font-weight: var(--ha-font-weight-normal);
          line-height: var(--ha-line-height-condensed);
          letter-spacing: var(--ha-reading-letter-spacing, 0.25px);
          color: var(--secondary-text-color);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "infrared-config-dashboard": InfraredConfigDashboard;
  }
}

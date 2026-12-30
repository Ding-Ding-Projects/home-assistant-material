import "./ha-security-list";
import { mdiDelete } from "@mdi/js";
import type { CSSResultGroup, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property } from "lit/decorators";
import "@home-assistant/components/card";
import memoizeOne from "memoize-one";
import { relativeTime } from "../../common/datetime/relative_time";
import { fireEvent } from "../../common/dom/fire_event";
import type { HASSDomCurrentTargetEvent } from "../../common/dom/fire_event";
import "../../components/ha-button";
import "../../components/ha-icon-button";
import type { HaIconButton } from "../../components/ha-icon-button";

import type { RefreshToken } from "../../data/refresh_token";
import {
  showAlertDialog,
  showConfirmationDialog,
} from "../../dialogs/generic/show-dialog-box";
import { haStyle } from "../../resources/styles";
import type { HomeAssistant } from "../../types";
import { showLongLivedAccessTokenDialog } from "./show-long-lived-access-token-dialog";

@customElement("ha-long-lived-access-tokens-card")
class HaLongLivedTokens extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public refreshTokens?: RefreshToken[];

  private _accessTokens = memoizeOne(
    (refreshTokens?: RefreshToken[]): RefreshToken[] =>
      (refreshTokens ?? [])
        .filter((token) => token.type === "long_lived_access_token")
        .reverse()
  );

  protected render(): TemplateResult {
    const accessTokens = this._accessTokens(this.refreshTokens);

    return html`
      <hac-card>
        <h2 slot="header" class="header">
          ${this.hass.localize(
            "ui.panel.profile.long_lived_access_tokens.header"
          )}
        </h2>
        ${this.hass.localize(
          "ui.panel.profile.long_lived_access_tokens.description"
        )}
        ${
          !accessTokens.length
            ? html`<p>
                ${this.hass.localize(
                  "ui.panel.profile.long_lived_access_tokens.empty_state"
                )}
              </p>`
            : html`<ha-security-list
                kind="long_lived_access_token"
                .hass=${this.hass}
                .records=${accessTokens}
                .recordName=${this._recordName}
                .renderRow=${this._renderRow}
              ></ha-security-list>`
        }
        <ha-button slot="footer" @click=${this._createToken}>
          ${this.hass.localize(
            "ui.panel.profile.long_lived_access_tokens.create"
          )}
        </ha-button>
      </hac-card>
    `;
  }

  private _recordName = (token: RefreshToken) =>
    token.client_name || token.created_at;

  private _renderRow = (token: RefreshToken, busy: boolean) =>
    html`<div class="row">
      <div>
        <strong>${this._recordName(token)}</strong>
        <div class="meta">
          ${this.hass.localize(
            "ui.panel.profile.long_lived_access_tokens.created",
            {
              date: relativeTime(new Date(token.created_at), this.hass.locale),
            }
          )}
        </div>
        ${
          this._hasBeenUsed(token)
            ? html`<div class="meta">
                ${this.hass.localize(
                  "ui.panel.profile.long_lived_access_tokens.last_used",
                  {
                    date: relativeTime(
                      new Date(token.last_used_at),
                      this.hass.locale
                    ),
                    location: token.last_used_ip,
                  }
                )}
              </div>`
            : nothing
        }
      </div>
      <ha-icon-button
        .token=${token}
        .disabled=${busy || token.is_current}
        .label=${this.hass.localize("ui.common.delete")}
        .path=${mdiDelete}
        @click=${this._deleteToken}
      ></ha-icon-button>
    </div>`;

  // Creating a token sets last_used_at without an IP, so only a set IP means it was used
  private _hasBeenUsed(
    token: RefreshToken
  ): token is RefreshToken & { last_used_at: string; last_used_ip: string } {
    return Boolean(token.last_used_at && token.last_used_ip);
  }

  private _createToken(): void {
    const accessTokens = this._accessTokens(this.refreshTokens);

    showLongLivedAccessTokenDialog(this, {
      createdCallback: () => fireEvent(this, "hass-refresh-tokens"),
      existingNames: accessTokens
        .map((token) => token.client_name)
        .filter((name): name is string => Boolean(name)),
    });
  }

  private _deleteToken = async (
    ev: HASSDomCurrentTargetEvent<HaIconButton & { token: RefreshToken }>
  ): Promise<void> => {
    const token = ev.currentTarget.token;
    if (
      !(await showConfirmationDialog(this, {
        title: this.hass.localize(
          "ui.panel.profile.long_lived_access_tokens.confirm_delete_title"
        ),
        text: this.hass.localize(
          "ui.panel.profile.long_lived_access_tokens.confirm_delete_text",
          { name: token.client_name }
        ),
        confirmText: this.hass.localize("ui.common.delete"),
        destructive: true,
      }))
    ) {
      return;
    }
    try {
      await this.hass.callWS({
        type: "auth/delete_refresh_token",
        refresh_token_id: token.id,
      });
      fireEvent(this, "hass-refresh-tokens");
    } catch (err: any) {
      await showAlertDialog(this, {
        title: this.hass.localize(
          "ui.panel.profile.long_lived_access_tokens.delete_failed"
        ),
        text: err.message,
      });
    }
  };

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        hac-card::part(footer) {
          justify-content: flex-end;
        }
        .header {
          margin: 0;
          padding: var(--ha-space-5) var(--ha-space-4) var(--ha-space-4);
          color: var(--ha-card-header-color, var(--primary-text-color));
          font-family: var(--ha-card-header-font-family, inherit);
          font-size: var(--ha-card-header-font-size, var(--ha-font-size-2xl));
          font-weight: var(--ha-font-weight-normal);
          line-height: var(--ha-line-height-condensed);
          letter-spacing: var(--ha-reading-letter-spacing, -0.012em);
          /* haStyle truncates h2 to one line, long titles should wrap */
          white-space: normal;
          overflow: visible;
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-long-lived-access-tokens-card": HaLongLivedTokens;
  }
}

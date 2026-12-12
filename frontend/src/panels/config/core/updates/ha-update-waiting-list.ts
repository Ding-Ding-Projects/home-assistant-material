import { mdiClockOutline, mdiClose } from "@mdi/js";
import type { TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import "../../../../components/ha-alert";
import "../../../../components/ha-button";
import "../../../../components/ha-icon-button";
import "../../../../components/ha-spinner";
import "../../../../components/ha-svg-icon";
import type {
  WaitingEntry,
  WaitingListInfo,
} from "../../../../data/update-waiting-list";
import {
  clearWaitingList,
  removeFromWaitingList,
  waitingLine,
} from "../../../../data/update-waiting-list";
import type { HomeAssistant } from "../../../../types";

/** The title of the waiting list card, as a translation key and values. */
export const waitingListTitle = (
  info: WaitingListInfo
): { key: string; values: Record<string, string | number> } => {
  const count = info.entries.length;
  const starting = info.entries.find((entry) => entry.state === "starting");
  if (starting) {
    return { key: "title_starting", values: { name: starting.name } };
  }
  if (info.blocker?.kind === "backup") {
    return { key: "title_backup", values: { count } };
  }
  if (info.blocker?.kind === "update") {
    return {
      key: "title_update",
      values: { count, name: info.blocker.name ?? "" },
    };
  }
  return { key: "title_soon", values: { count } };
};

/**
 * The updates that wait for a backup or another update, in the order they
 * start. Home Assistant keeps the list; this card only shows it and lets an
 * administrator take updates off it.
 */
@customElement("ha-update-waiting-list")
export class HaUpdateWaitingList extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public info?: WaitingListInfo;

  @state() private _error?: string;

  private _t(key: string, values?: Record<string, string | number>): string {
    return this.hass.localize(`ui.update_waiting.${key}` as any, values);
  }

  protected render(): TemplateResult | typeof nothing {
    const info = this.info;
    if (!info?.entries.length) {
      return nothing;
    }
    const title = waitingListTitle(info);
    const removable = info.entries.some((entry) => entry.state !== "starting");
    return html`
      <section class="card" aria-labelledby="waiting-title">
        <div class="head">
          <span class="lead">
            <ha-svg-icon .path=${mdiClockOutline}></ha-svg-icon>
          </span>
          <div class="text">
            <h2 id="waiting-title">${this._t(title.key, title.values)}</h2>
            <span class="sub">${this._t("intro")}</span>
          </div>
        </div>
        <ol>
          ${info.entries.map((entry, index) =>
            this._renderEntry(entry, info, index + 1)
          )}
        </ol>
        ${
          this._error
            ? html`<ha-alert alert-type="error">${this._error}</ha-alert>`
            : nothing
        }
        ${
          removable
            ? html`<div class="actions">
                <ha-button appearance="plain" size="s" @click=${this._clear}>
                  ${this._t("clear")}
                </ha-button>
              </div>`
            : nothing
        }
      </section>
    `;
  }

  private _renderEntry(
    entry: WaitingEntry,
    info: WaitingListInfo,
    position: number
  ): TemplateResult {
    const line = waitingLine(entry, info, position);
    return html`<li class=${entry.state}>
      <span class="n">
        ${
          entry.state === "starting"
            ? html`<ha-spinner size="tiny"></ha-spinner>`
            : position
        }
      </span>
      <div class="text">
        <span class="name">${entry.name}</span>
        <span class="sub" role="status"
          >${this._t(`line.${line.key}`, line.values)}</span
        >
        ${
          entry.error && (entry.state === "failed" || entry.next_try)
            ? html`<span class="error">${entry.error}</span>`
            : nothing
        }
      </div>
      ${
        entry.state === "starting"
          ? nothing
          : html`<ha-icon-button
              .path=${mdiClose}
              .label=${this._t("remove", { name: entry.name })}
              .entityId=${entry.entity_id}
              @click=${this._remove}
            ></ha-icon-button>`
      }
    </li>`;
  }

  private async _remove(ev: Event): Promise<void> {
    const entityId = (ev.currentTarget as any).entityId as string;
    this._error = undefined;
    try {
      await removeFromWaitingList(this.hass.connection, entityId);
    } catch (err: any) {
      this._error = err?.message ?? String(err);
    }
  }

  private async _clear(): Promise<void> {
    this._error = undefined;
    try {
      await clearWaitingList(this.hass.connection);
    } catch (err: any) {
      this._error = err?.message ?? String(err);
    }
  }

  static styles = css`
    .card {
      border-radius: var(--ha-border-radius-3xl, 28px);
      background: var(--ha-card-background, var(--card-background-color));
      box-shadow: 0 0 0 2px
        color-mix(in srgb, var(--primary-color) 60%, transparent);
      padding: var(--ha-space-4);
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-3);
    }
    .head {
      display: flex;
      align-items: flex-start;
      gap: var(--ha-space-3);
    }
    .lead {
      width: 40px;
      height: 40px;
      border-radius: 20px;
      display: grid;
      place-items: center;
      flex: none;
      background: color-mix(in srgb, var(--warning-color) 25%, transparent);
      color: var(--warning-color);
    }
    .text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      flex: 1;
    }
    h2 {
      margin: 0;
      font-size: var(--ha-font-size-l, 16px);
      font-weight: var(--ha-font-weight-medium, 500);
    }
    .sub {
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s, 13px);
    }
    .error {
      font-family: var(--ha-font-family-code, monospace);
      font-size: 12px;
      color: var(--error-color);
      overflow-wrap: anywhere;
    }
    ol {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-2);
    }
    li {
      display: flex;
      align-items: center;
      gap: var(--ha-space-3);
      padding: var(--ha-space-2) var(--ha-space-1) var(--ha-space-2)
        var(--ha-space-3);
      border-radius: 18px;
      background: var(--secondary-background-color);
    }
    .n {
      width: 24px;
      height: 24px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      flex: none;
      font-size: 12px;
      font-weight: 700;
      background: var(--divider-color);
    }
    li.starting .n {
      background: var(--primary-color);
      color: var(--text-primary-color);
    }
    li.failed .n {
      background: var(--error-color);
      color: var(--text-primary-color);
    }
    .name {
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-update-waiting-list": HaUpdateWaitingList;
  }
}

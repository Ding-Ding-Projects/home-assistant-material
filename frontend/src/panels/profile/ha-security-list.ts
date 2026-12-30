import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators";
import { repeat } from "lit/directives/repeat";
import { fireEvent } from "../../common/dom/fire_event";
import { LanguageModeController } from "../../common/language-mode/language-mode-controller";
import { regexQuery } from "../../common/regex/filter";
import "../../components/input/ha-input-search";
import type { RefreshToken } from "../../data/refresh_token";
import { showConfirmationDialog } from "../../dialogs/generic/show-dialog-box";
import type { HomeAssistant } from "../../types";
import {
  filterRecords,
  revokeRecords,
  targetsFor,
  type Scope,
  type SecurityListKind,
} from "./security-list";

@customElement("ha-security-list")
export class HaSecurityList extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) public records: RefreshToken[] = [];
  @property() public kind!: SecurityListKind;
  @property({ attribute: false }) public recordName!: (
    record: RefreshToken
  ) => string;
  @property({ attribute: false }) public renderRow!: (
    record: RefreshToken,
    busy: boolean
  ) => TemplateResult;
  @state() private _query = "";
  @state() private _selected = new Set<string>();
  @state() private _busy = false;
  @state() private _result?: { done: number; failed: number };
  private _lang = new LanguageModeController(this);
  private _owner?: string;

  private _text(key: string, values?: Record<string, number>) {
    return this._lang.text(
      this.hass.localize,
      `ui.panel.profile.security_list.${key}`,
      values
    );
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>) {
    if (this._owner !== this.hass.user?.id || changed.has("kind")) {
      this._owner = this.hass.user?.id;
      this._reset("");
    }
    if (changed.has("records")) {
      this._selected = new Set(
        this._visible()
          .filter((r) => !r.is_current && this._selected.has(r.id))
          .map((r) => r.id)
      );
    }
  }

  private _reset(value: string) {
    this._query = value;
    this._selected = new Set();
    this._result = undefined;
  }

  private _visible() {
    return filterRecords(this.records, this._query, this.recordName);
  }

  private _action(scope: Scope) {
    return this._text(
      `${this.kind === "normal" ? "logout" : "revoke"}_${scope}`
    );
  }

  private async _run(scope: Scope) {
    if (this._busy || regexQuery(this._query)?.error) return;
    const hass = this.hass;
    const targets = targetsFor(
      scope === "selected" ? this._visible() : this.records,
      this.kind,
      scope,
      this._selected
    );
    const logout =
      scope === "all" &&
      this.kind === "normal" &&
      this.records.some((r) => r.is_current);
    const count = targets.length + Number(logout);
    if (!count) return;
    this._busy = true;
    try {
      const confirmed = await showConfirmationDialog(this, {
        title: this._action(scope),
        text: html` <p>
            ${this._text(this.kind === "normal" ? "sessions" : "scripts", { count })}
          </p>
          ${scope !== "selected" ? html`<p>${this._text("unfiltered")}</p>` : nothing}
          ${logout ? html`<strong>${this._text("this_device")}</strong>` : nothing}
          <ul style="max-height:30vh;overflow:auto;overflow-wrap:anywhere">
            ${targets.map((r) => html`<li>${this.recordName(r)} ${r.last_used_ip || ""}</li>`)}
          </ul>`,
        confirmText: this._action(scope),
        destructive: true,
      });
      if (
        !confirmed ||
        !this.isConnected ||
        hass.connection !== this.hass.connection ||
        hass.user?.id !== this.hass.user?.id
      ) {
        return;
      }
      const failed = await revokeRecords(targets, (id) =>
        hass.callWS({ type: "auth/delete_refresh_token", refresh_token_id: id })
      );
      if (
        hass.connection !== this.hass.connection ||
        hass.user?.id !== this.hass.user?.id
      ) {
        return;
      }
      if (scope !== "selected") this._query = "";
      this._selected = failed;
      this._result = {
        done: targets.length - failed.size,
        failed: failed.size,
      };
      if (logout && !failed.size) {
        fireEvent(this, "hass-logout");
      } else {
        fireEvent(this, "hass-refresh-tokens");
      }
    } finally {
      this._busy = false;
    }
  }

  private _search(ev: Event) {
    this._reset((ev.currentTarget as HTMLInputElement).value);
  }

  private _clear() {
    this._selected = new Set();
  }

  private _selectResults(ev: Event) {
    this._selected = new Set(
      (ev.currentTarget as HTMLInputElement).checked
        ? this._visible()
            .filter((r) => !r.is_current)
            .map((r) => r.id)
        : []
    );
  }

  private _toggle(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const next = new Set(this._selected);
    if (input.checked) next.add(input.value);
    else next.delete(input.value);
    this._selected = next;
  }

  private _activate(ev: Event) {
    return this._run((ev.currentTarget as HTMLButtonElement).value as Scope);
  }

  protected render() {
    const sessions = this.kind === "normal";
    const label = this._text(sessions ? "search_sessions" : "search_scripts");
    const visible = this._visible();
    const eligible = visible.filter((r) => !r.is_current);
    const selected = eligible.filter((r) => this._selected.has(r.id)).length;
    const error = regexQuery(this._query)?.error;
    const disabled = this._busy || !!error || !visible.length;
    const others = this.records.filter((r) => !r.is_current).length;
    const action = (scope: Scope, count: number) =>
      html` <button
        type="button"
        class="danger"
        ?disabled=${disabled || !count}
        .value=${scope}
        @click=${this._activate}
      >
        ${this._action(scope)} (${count})
      </button>`;
    return html` <ha-input-search
        appearance="outlined"
        .label=${label}
        .value=${this._query}
        .disabled=${this._busy}
        @input=${this._search}
      ></ha-input-search>
      ${error ? html`<p role="alert">${this._lang.text(this.hass.localize, `ui.regex.filter_error.${error}`)}</p>` : nothing}
      <div class="bar">
        <label
          ><input
            type="checkbox"
            .disabled=${disabled || !eligible.length}
            .checked=${!!selected && selected === eligible.length}
            .indeterminate=${!!selected && selected < eligible.length}
            @change=${this._selectResults}
          />${this._text("select")}</label
        >
        <span role="status"
          >${this._text("count", { shown: visible.length, total: this.records.length, selected })}</span
        >
        ${
          selected
            ? html`<button ?disabled=${disabled} @click=${this._clear}>
                  ${this._text("clear")}
                </button>
                ${action("selected", selected)}`
            : nothing
        }
      </div>
      ${!error && !visible.length ? html`<p>${this._text("empty")}</p>` : nothing}
      <ul aria-label=${label} aria-busy=${this._busy ? "true" : "false"}>
        ${repeat(
          visible,
          (r) => r.id,
          (r) =>
            html` <li class=${this._selected.has(r.id) ? "selected" : ""}>
              <label
                ><input
                  type="checkbox"
                  aria-label=${this.recordName(r)}
                  .disabled=${this._busy || r.is_current}
                  .checked=${this._selected.has(r.id)}
                  .value=${r.id}
                  @change=${this._toggle}
              /></label>
              ${this.renderRow(r, this._busy)}
            </li>`
        )}
      </ul>
      <div role="status">
        ${this._busy ? this._text("busy") : this._result ? this._text(this._result.failed ? "partial" : "done", this._result) : nothing}
      </div>
      <div class="bar actions">
        ${sessions ? action("others", others) : nothing}
        ${action("all", sessions ? this.records.length : others)}
      </div>`;
  }

  static styles = css`
    :host {
      display: block;
      margin-top: 16px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    ha-input-search {
      display: block;
      width: 100%;
      min-width: 0;
    }
    .bar,
    label {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 48px;
    }
    .bar {
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 8px;
    }
    span {
      font-size: 0.88em;
      color: var(--secondary-text-color);
    }
    ul {
      list-style: none;
      padding: 0;
      margin: 0;
      max-height: min(22rem, 50vh);
      overflow: auto;
      scrollbar-gutter: stable;
      border-block: 1px solid var(--divider-color);
    }
    ul:empty {
      display: none;
    }
    li {
      display: grid;
      grid-template-columns: 48px minmax(0, 1fr);
      align-items: center;
      padding-block: 6px;
    }
    li + li {
      border-top: 1px solid var(--divider-color);
    }
    .selected {
      background: color-mix(in srgb, var(--primary-color) 10%, transparent);
    }
    label {
      cursor: pointer;
      justify-content: center;
    }
    input {
      width: 19px;
      height: 19px;
      accent-color: var(--primary-color);
    }
    button {
      background: none;
      color: var(--primary-color);
      font: inherit;
      font-weight: 500;
      min-height: 48px;
      padding: 4px 8px;
      border: none;
      border-radius: 16px;
      cursor: pointer;
      overflow-wrap: anywhere;
      max-width: 100%;
    }
    button:hover:enabled {
      background: color-mix(in srgb, currentColor 9%, transparent);
    }
    .danger,
    [role="alert"] {
      color: var(--error-color);
    }
    button:disabled {
      color: var(--disabled-text-color);
      cursor: default;
    }
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 4px;
    }
    .meta {
      color: var(--secondary-text-color);
      font-size: 0.88em;
      line-height: 1.5;
    }
    .current-session {
      display: inline-block;
      color: var(--primary-text-color);
      padding: 2px 10px;
      border-radius: 16px;
      background: color-mix(in srgb, var(--success-color) 24%, transparent);
    }
    ha-svg-icon.device {
      vertical-align: middle;
      margin-inline-end: 6px;
      --mdc-icon-size: 18px;
    }
  `;
}

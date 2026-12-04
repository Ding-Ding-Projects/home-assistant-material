import { LitElement, css, html } from "lit";
import { customElement, property } from "lit/decorators";
import { array, assert, literal, object, string } from "superstruct";
import { fireEvent, type HASSDomEvent } from "../../../../../common/dom/fire_event";
import "../../../../../components/ha-alert";
import "../../../../../components/item/ha-list-item-option";
import "../../../../../components/list/ha-list-selectable";
import { normalizeRoles } from "../../../../../data/presentation-roles";
import type { HomeAssistant } from "../../../../../types";
import type { RoleCondition } from "../../../common/validate-condition";

const roleConditionStruct = object({
  condition: literal("role"),
  roles: array(string()),
});

@customElement("ha-card-condition-role")
export class HaCardConditionRole extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public condition!: RoleCondition;

  @property({ type: Boolean }) public disabled = false;

  public static get defaultConfig(): RoleCondition {
    return { condition: "role", roles: [] };
  }

  protected static validateUIConfig(condition: RoleCondition) {
    return assert(condition, roleConditionStruct);
  }

  protected render() {
    const roles = normalizeRoles(this.hass.systemData?.presentation_roles);
    const selected = this.condition.roles ?? [];

    return html`
      <ha-alert alert-type="info">
        ${this.hass.localize(
          "ui.panel.lovelace.editor.condition-editor.condition.role.helper"
        )}
      </ha-alert>
      ${
        roles.length
          ? html`
              <ha-list-selectable
                multi
                controlled
                @ha-list-item-selected=${this._handleSelection}
                @ha-list-item-deselected=${this._handleSelection}
              >
                ${roles.map(
                  (role) => html`
                    <ha-list-item-option
                      appearance="checkbox"
                      selection-position="end"
                      .selected=${selected.includes(role.id)}
                      ?disabled=${this.disabled}
                    >
                      <span slot="headline">${role.name}</span>
                    </ha-list-item-option>
                  `
                )}
              </ha-list-selectable>
            `
          : html`<p>
              ${this.hass.localize(
                "ui.panel.lovelace.editor.condition-editor.condition.role.no_roles"
              )}
            </p>`
      }
    `;
  }

  private _handleSelection(ev: HASSDomEvent<number>) {
    const role =
      normalizeRoles(this.hass.systemData?.presentation_roles)[ev.detail];
    if (this.disabled || !role) {
      return;
    }

    const selected = this.condition.roles ?? [];
    const selecting = ev.type === "ha-list-item-selected";
    if (selecting === selected.includes(role.id)) {
      return;
    }

    const roles = selecting
      ? [...selected, role.id]
      : selected.filter((id) => id !== role.id);
    const condition: RoleCondition = { ...this.condition, roles };
    fireEvent(this, "value-changed", { value: condition });
  }

  static styles = css`
    :host {
      display: block;
    }
    p {
      color: var(--secondary-text-color);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-card-condition-role": HaCardConditionRole;
  }
}

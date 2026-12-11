import { html } from "lit";
import type { TemplateResult } from "lit";
import "../../components/setting-info/ha-setting-info";
import type { LocalizeKeys } from "../../common/translations/localize";
import type { HomeAssistant } from "../../types";

export type ProfileSettingKey =
  | "language"
  | "time_zone"
  | "number_format"
  | "time_format"
  | "date_format"
  | "first_weekday";

/**
 * The information button for a setting on the profile's Localization page:
 * what it does, its default, where it takes effect and what holds it.
 */
export const profileSettingInfo = (
  hass: HomeAssistant,
  key: ProfileSettingKey
): TemplateResult => {
  const text = (part: string) =>
    hass.localize(`ui.panel.profile.${key}.info.${part}` as LocalizeKeys);
  return html`<ha-setting-info
    .hass=${hass}
    .label=${hass.localize(`ui.panel.profile.${key}.header` as LocalizeKeys)}
    .description=${text("description")}
    .defaultText=${text("default")}
    .reach=${text("reach")}
    .holding=${text("holding")}
  ></ha-setting-info>`;
};

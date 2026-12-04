import {
  mdiCommentProcessingOutline,
  mdiDevices,
  mdiPin,
  mdiPinOutline,
} from "@mdi/js";
import type { HassEntity } from "home-assistant-js-websocket";
import Fuse from "fuse.js";
import type { CSSResultGroup, PropertyValues } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { styleMap } from "lit/directives/style-map";
import memoizeOne from "memoize-one";
import { consume } from "../../common/decorators/consume";
import {
  isTypeAheadActive,
  startTypeAhead,
  stopTypeAhead,
  takeTypeAhead,
} from "../../common/type-ahead";
import type { NavigationFilterOptions } from "../../common/config/filter_navigation_pages";
import { isComponentLoaded } from "../../common/config/is_component_loaded";
import { stopPropagation } from "../../common/dom/stop_propagation";
import { canToggleState } from "../../common/entity/can_toggle_state";
import type { PersonalPreferences } from "../../common/preferences/personal-preferences";
import {
  getPersonalPreferences,
  savePersonalPreferences,
  preferenceHolder,
  subscribePersonalPreferences,
} from "../../common/preferences/personal-preferences";
import { fireEvent } from "../../common/dom/fire_event";
import { ctrlOrCmdLabel } from "../../common/keyboard/ctrl-or-cmd";
import { LanguageModeController } from "../../common/language-mode/language-mode-controller";
import { mainWindow } from "../../common/dom/get_main_window";
import { isOwnEvent } from "../../common/dom/is-own-event";
import { navigate } from "../../common/navigate";
import { caseInsensitiveStringCompare } from "../../common/string/compare";
import "../../components/entity/ha-entity-quick-controls";
import "../../components/entity/ha-entity-quick-row-actions";
import "../../components/entity/state-badge";
import "../../components/ha-adaptive-dialog";
import "../../components/ha-app-icon";
import "../../components/ha-combo-box-item";
import "../../components/ha-domain-icon";
import "../../components/ha-icon";
import "../../components/ha-icon-button";
import "../../components/ha-picker-combo-box";
import type {
  HaPickerComboBox,
  PickerComboBoxIndexSelectedDetail,
  PickerComboBoxItem,
} from "../../components/ha-picker-combo-box";
import "../../components/ha-spinner";
import "../../components/ha-svg-icon";
import "../../components/ha-switch";
import "../../components/ha-tip";
import { areaComboBoxKeys, getAreas } from "../../data/area/area_picker";
import { getConfigEntries, type ConfigEntry } from "../../data/config_entries";
import {
  deviceComboBoxKeys,
  getDevices,
  type DevicePickerItem,
} from "../../data/device/device_picker";
import {
  entityComboBoxKeys,
  getEntities,
  type EntityComboBoxItem,
} from "../../data/entity/entity_picker";
import { isRiskyEntity } from "../../data/quick-control";
import {
  fetchHassioAddonsInfo,
  type HassioAddonInfo,
} from "../../data/hassio/addon";
import {
  commandComboBoxKeys,
  generateActionCommands,
  generateNavigationCommands,
  navigateComboBoxKeys,
  type ActionCommandComboBoxItem,
  type NavigationComboBoxItem,
} from "../../data/quick_bar";
import { pickFilesToAdd } from "../../common/file-drop/add-media";
import type { RelatedIdSets } from "../../common/search/related-context";
import { sortRelatedFirst } from "../../common/search/related-context";
import { relatedContext } from "../../data/context";
import {
  multiTermSortedSearch,
  type FuseWeightedKey,
} from "../../resources/fuseMultiTerm";
import { buttonLinkStyle } from "../../resources/styles";
import type { HomeAssistant } from "../../types";
import { isIosApp } from "../../util/is_ios";
import { showToast } from "../../util/toast";
import { showConfirmationDialog } from "../generic/show-dialog-box";
import "../restart/automation-restart-status";
import { showShortcutsDialog } from "../shortcuts/show-shortcuts-dialog";
import { showVoiceCommandDialog } from "../voice-command-dialog/show-ha-voice-command-dialog";
import {
  effectiveQuickBarMode,
  type QuickBarParams,
  type QuickBarSection,
} from "./show-dialog-quick-bar";
import {
  generateSettingItems,
  settingComboBoxKeys,
  settingKeys,
  type SettingComboBoxItem,
} from "./quick-bar-settings";
import {
  createNavigationState,
  generatePlaceItems,
  isNavigableEntry,
  isWrappingMove,
  moveActiveIndex,
  navigationAfterQuery,
  navigationWithIndex,
  NO_ACTIVE_INDEX,
  optionPosition,
  spaceTogglesRow,
  type MoveDirection,
  type PlaceComboBoxItem,
} from "./quick-bar-navigation";

import {
  isPinned,
  leadingResults,
  quickBarResultKey,
  readQuickBarMemory,
  recordRecent,
  subscribeQuickBarMemory,
  togglePinned,
  writeQuickBarMemory,
  type QuickBarMemory,
} from "./quick-bar-memory";

const SEPARATOR = "________";

interface AssistComboBoxItem extends PickerComboBoxItem {
  action: "assist";
  assistPrompt: string;
}

type QuickBarComboBoxItem =
  | NavigationComboBoxItem
  | ActionCommandComboBoxItem
  | EntityComboBoxItem
  | DevicePickerItem
  | AssistComboBoxItem
  | SettingComboBoxItem
  | PlaceComboBoxItem;

// The part of the shared picker list the keyboard handling reads and drives.
interface ActiveRowList extends HTMLElement {
  getActiveItemIndex(): number;
  setActiveItemIndex(index: number, focusItem?: boolean): void;
}

@customElement("ha-quick-bar")
export class QuickBar extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state()
  @consume({ context: relatedContext, subscribe: true })
  private _relatedIdSets?: RelatedIdSets;

  private _lang = new LanguageModeController(this);

  /** A string from the quick bar block, in the chosen language mode. */
  private _t = (key: string, values?: Record<string, string | number>) =>
    this._lang.text(this.hass.localize, key, values);

  /**
   * The same hass object with a localize that follows the language mode for
   * the quick bar block only. Every other key is left as it was.
   */
  private _modeHass = memoizeOne(
    (hass: HomeAssistant, _mode: string): HomeAssistant => ({
      ...hass,
      localize: ((key: string, values?: Record<string, string | number>) =>
        key.startsWith("ui.dialogs.quick-bar.")
          ? this._lang.text(hass.localize, key, values)
          : (hass.localize as any)(key, values)) as HomeAssistant["localize"],
    })
  );

  @state() private _open = false;

  @state() private _loading = true;

  @state() private _showHint = false;

  @state() private _selectedSection?: QuickBarSection;

  @state() private _opened = false;

  @query("ha-picker-combo-box") private _comboBox?: HaPickerComboBox;

  // Focuses the search field and hands it everything typed so far.
  private async _focusSearch() {
    const combo = this._comboBox;
    if (!combo) {
      return;
    }
    combo.focus();
    if (!isTypeAheadActive()) {
      return;
    }
    await combo.updateComplete;
    // Keys keep being collected until this point, then the field takes over.
    const typed = takeTypeAhead();
    if (typed) {
      await combo.setSearch(typed);
    }
  }

  private get _showEntityId() {
    return this.hass.userData?.showEntityIdPicker;
  }

  private _configEntryLookup: Record<string, ConfigEntry> = {};

  private _addons?: HassioAddonInfo[];

  private _navigationFilterOptions: NavigationFilterOptions = {};

  private _translationsLoaded = false;

  private _itemSelected = false;

  // The page the quick bar was opened on.
  private _openedPath?: string;

  // Command that is being run after it was picked, shown with a spinner.
  @state() private _runningCommandId?: string;

  // Bumped when the preferences change, so rows showing them draw again.
  @state() private _prefsVersion = 0;

  private _unsubPrefs?: () => void;

  // Pinned and recent results of this person, and the listener that keeps
  // them current while the quick bar is open.
  @state() private _memory: QuickBarMemory = readQuickBarMemory();

  private _unsubMemory?: () => void;

  // The rows as the list shows them, and which one is active. The list marks
  // its active row with a background only, so the quick bar also draws a ring
  // and says the row aloud.
  private _lastItems: (string | QuickBarComboBoxItem)[] = [];

  private _nav = createNavigationState();

  @state() private _activeId?: string;

  @state() private _status = "";

  // #region lifecycle
  public async showDialog(params: QuickBarParams) {
    if (!this._translationsLoaded) {
      this._fetchTranslations();
      this._translationsLoaded = true;
    }
    this._initialize();
    this._selectedSection = effectiveQuickBarMode(this.hass.user, params.mode);
    this._showHint = params.showHint ?? false;
    // Text typed before the search field can take focus is collected, so no
    // character is lost while the dialog opens. A caller may have started
    // collecting already; this adds to it.
    startTypeAhead(params.search ?? "");

    this._unsubPrefs?.();
    this._unsubPrefs = subscribePersonalPreferences(() => {
      this._prefsVersion++;
    });

    this._memory = readQuickBarMemory();
    this._unsubMemory?.();
    this._unsubMemory = subscribeQuickBarMemory((memory) => {
      this._memory = memory;
    });

    this._openedPath = mainWindow.location.pathname;
    mainWindow.removeEventListener("location-changed", this._locationChanged);
    mainWindow.addEventListener("location-changed", this._locationChanged);

    this._open = true;
  }

  private async _fetchTranslations() {
    await this.hass.loadBackendTranslation("title");
  }

  private async _initialize() {
    try {
      const configEntries = await getConfigEntries(this.hass);
      this._configEntryLookup = Object.fromEntries(
        configEntries.map((entry) => [entry.entry_id, entry])
      );
      // Derive Bluetooth config entries status for navigation filtering
      this._navigationFilterOptions = {
        hasBluetoothConfigEntries: configEntries.some(
          (entry) => entry.domain === "bluetooth"
        ),
      };
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Error fetching config entries for quick bar", err);
    }

    if (
      this.hass.user?.is_admin &&
      isComponentLoaded(this.hass.config, "hassio")
    ) {
      try {
        const hassioAddonsInfo = await fetchHassioAddonsInfo(this.hass);
        this._addons = hassioAddonsInfo.addons;
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("Error fetching hassio addons for quick bar", err);
      }
    }

    this._loading = false;
  }

  protected updated(changedProps: PropertyValues) {
    if (changedProps.has("_loading") && !this._loading && this._opened) {
      requestAnimationFrame(() => {
        this._focusSearch();
      });
    }
  }

  // Below, the quick bar reacts only to its own dialog's show and close
  // events (isOwnEvent), never to the same events bubbling up from an
  // overlay opened inside a row (a slider's tooltip, the colour picker, the
  // details sheet).

  // Leaving the page (a result that opens an editor, "Keep as a script")
  // closes the quick bar, so it never stays open over the new page.
  private _locationChanged = () => {
    if (this._open && mainWindow.location.pathname !== this._openedPath) {
      this.closeDialog();
    }
  };

  private _dialogOpened = async (ev: Event) => {
    if (!isOwnEvent(ev)) {
      return;
    }
    this._opened = true;
    requestAnimationFrame(() => {
      if (this.hass && isIosApp(this.hass.auth.external)) {
        this.hass.auth.external!.fireMessage({
          type: "focus_element",
          payload: {
            element_id: "combo-box",
          },
        });
        const typed = takeTypeAhead();
        if (typed) {
          this._comboBox?.setSearch(typed);
        }
        return;
      }
      this._focusSearch();
    });
  };

  // be sure to reload ha-picker-combo-box when adaptive-dialog mode changes
  private _showTriggered = (ev: Event) => {
    if (!isOwnEvent(ev)) {
      return;
    }
    this._opened = false;
  };

  public closeDialog() {
    this._open = false;
    return true;
  }

  private _dialogClosed = (ev: Event) => {
    if (!isOwnEvent(ev)) {
      return;
    }
    mainWindow.removeEventListener("location-changed", this._locationChanged);
    stopTypeAhead();
    this._selectedSection = undefined;
    this._opened = false;
    this._open = false;
    this._itemSelected = false;
    this._runningCommandId = undefined;
    this._activeId = undefined;
    this._status = "";
    this._nav = createNavigationState();
    this._lastItems = [];
    this._unsubPrefs?.();
    this._unsubPrefs = undefined;
    this._unsubMemory?.();
    this._unsubMemory = undefined;
    fireEvent(this, "dialog-closed", { dialog: this.localName });
  };

  // #endregion lifecycle

  // #region render

  protected render() {
    if (!this._open && !this._opened) {
      return nothing;
    }

    const sections = [
      {
        id: "navigate",
        label: this._t("ui.dialogs.quick-bar.navigate_title"),
      },
      ...(this.hass.user?.is_admin
        ? [
            "separator" as const,
            {
              id: "command",
              label: this._t("ui.dialogs.quick-bar.commands_title"),
            },
          ]
        : []),
      "separator" as const,
      {
        id: "setting",
        label: this._t("ui.dialogs.quick-bar.settings_title"),
      },
      {
        id: "entity",
        label: this.hass.localize("ui.components.target-picker.type.entities"),
      },
      ...(this.hass.user?.is_admin
        ? [
            {
              id: "device",
              label: this.hass.localize(
                "ui.components.target-picker.type.devices"
              ),
            },
            {
              id: "area",
              label: this.hass.localize(
                "ui.components.target-picker.type.areas"
              ),
            },
          ]
        : []),
    ];

    return html`
      <ha-adaptive-dialog
        without-header
        flexcontent
        own-search
        .accessibleLabel=${this._t("ui.dialogs.quick-bar.title")}
        .open=${this._open}
        hideActions
        @wa-show=${this._showTriggered}
        @wa-after-show=${this._dialogOpened}
        @closed=${this._dialogClosed}
        @keydown=${this._keydownCapture}
      >
        ${
          !this._loading && this._opened
            ? html`<ha-picker-combo-box
                id="combo-box"
                @index-selected=${this._handleItemSelected}
                @input=${this._scheduleActiveSync}
                @focusout=${this._scheduleActiveSync}
                .notFoundLabel=${this._t("ui.dialogs.quick-bar.nothing_found")}
                .label=${this._t("ui.dialogs.quick-bar.title")}
                .getItems=${this._getItems}
                .isSearchResult=${this._isSearchResult}
                .rowRenderer=${this._getRowRenderer(
                  this._runningCommandId,
                  this.hass.states,
                  this._prefsVersion,
                  this._activeId,
                  this._memory
                )}
                mode="dialog"
                .sections=${sections}
                .selectedSection=${this._selectedSection}
                clearable
              ></ha-picker-combo-box>`
            : nothing
        }
        <div class="sr-only" role="status" aria-live="polite">
          ${this._status}
        </div>
        <div
          slot="footer"
          class="hints"
          aria-label=${this._t("ui.dialogs.quick-bar.hints_title")}
        >
          <span class="hint"
            ><kbd>↑</kbd><kbd>↓</kbd>${this._t(
              "ui.dialogs.quick-bar.hint_move"
            )}</span
          >
          <span class="hint"
            ><kbd>${this._t("ui.dialogs.quick-bar.key_enter")}</kbd
            >${this._t("ui.dialogs.quick-bar.hint_go")}</span
          >
          <span class="hint"
            ><kbd>${this._t("ui.dialogs.quick-bar.key_space")}</kbd
            >${this._t("ui.dialogs.quick-bar.hint_toggle")}</span
          >
          <span class="hint"
            ><kbd>${ctrlOrCmdLabel(this.hass.localize)}</kbd
            >+<kbd>${this._t("ui.dialogs.quick-bar.key_enter")}</kbd>${this._t("ui.dialogs.quick-bar.hint_new_tab")}</span
          >
          <span class="hint"
            ><kbd>Alt</kbd
            >+<kbd>P</kbd>${this._t("ui.dialogs.quick-bar.hint_pin")}</span
          >
          <span class="hint"
            ><kbd>${this._t("ui.dialogs.quick-bar.key_click")}</kbd
            >${this._t("ui.dialogs.quick-bar.hint_use_here")}</span
          >
        </div>
        ${
          this._showHint
            ? html`<ha-tip slot="footer"
                >${this.hass.localize("ui.tips.key_shortcut_quick_search", {
                  keyboard_shortcut: html`<button
                    class="link"
                    @click=${this._openShortcutDialog}
                  >
                    ${this.hass.localize("ui.tips.keyboard_shortcut")}
                  </button>`,
                  modifier: ctrlOrCmdLabel(this.hass.localize),
                })}</ha-tip
              >`
            : nothing
        }
      </ha-adaptive-dialog>
    `;
  }

  // The arguments after the first only make the renderer new, so the rows
  // draw again with the current state of the thing they control.
  private _getRowRenderer = memoizeOne(
    (
      runningCommandId?: string,
      _states?: HomeAssistant["states"],
      _prefsVersion?: number,
      activeId?: string,
      _memory?: QuickBarMemory
    ) =>
      (item: QuickBarComboBoxItem) =>
        this._renderRow(
          item,
          item?.id === runningCommandId,
          !!item && item.id === activeId
        )
  );

  // Only Enter and Space belong to the focused switch; every other key (arrows,
  // Escape, Tab) still reaches the list.
  private _switchKeydown(ev: KeyboardEvent) {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.stopPropagation();
    }
  }

  // True while School mode or a schedule holds this setting, so a change here
  // would only alter the stored choice behind it and show nothing.
  private _settingHeld(key: keyof PersonalPreferences): boolean {
    return preferenceHolder(key) !== undefined;
  }

  private _heldMessage(key: keyof PersonalPreferences): string {
    return this._t(
      preferenceHolder(key) === "schedule"
        ? "ui.dialogs.quick-bar.setting_held_schedule"
        : "ui.dialogs.quick-bar.setting_held"
    );
  }

  private _settingChanged(ev: Event) {
    const target = ev.currentTarget as HTMLInputElement & {
      settingKey: keyof PersonalPreferences;
    };
    if (this._settingHeld(target.settingKey)) {
      target.checked = !!getPersonalPreferences()[target.settingKey];
      return;
    }
    this._saveSetting({ [target.settingKey]: target.checked });
  }

  // Tells the person when the browser could not keep the choice.
  private _saveSetting(change: Partial<PersonalPreferences>) {
    const { saved } = savePersonalPreferences(change);
    if (!saved) {
      showToast(this, {
        message: this._t("ui.dialogs.quick-bar.setting_not_saved"),
      });
    }
  }

  // A pin on every result that can be found again. Only a click or the Alt+P
  // key changes the pin; Enter and Space on the row still use the result.
  private _renderPinButton(item: QuickBarComboBoxItem) {
    const key = quickBarResultKey(item);
    if (!key) {
      return nothing;
    }
    const pinned = isPinned(this._memory, key);
    const label = this._t(
      pinned ? "ui.dialogs.quick-bar.unpin" : "ui.dialogs.quick-bar.pin",
      { label: item.primary ?? "" }
    );
    return html`<ha-icon-button
      slot="end"
      class=${pinned ? "pin pinned" : "pin"}
      .path=${pinned ? mdiPin : mdiPinOutline}
      .label=${label}
      .title=${label}
      aria-pressed=${pinned ? "true" : "false"}
      .item=${item}
      @click=${this._pinClicked}
      @keydown=${this._switchKeydown}
    ></ha-icon-button>`;
  }

  private _pinClicked(ev: Event) {
    ev.stopPropagation();
    const { item } = ev.currentTarget as HTMLElement & {
      item: QuickBarComboBoxItem;
    };
    this._togglePin(item);
  }

  private _togglePin(item: QuickBarComboBoxItem) {
    const key = quickBarResultKey(item);
    if (!key) {
      return;
    }
    const next = togglePinned(this._memory, {
      key,
      title: item.primary ?? key,
    });
    if (!writeQuickBarMemory(next)) {
      showToast(this, {
        message: this._t("ui.dialogs.quick-bar.pin_not_saved"),
      });
      return;
    }
    this._memory = next;
    this._status = this._t(
      isPinned(next, key)
        ? "ui.dialogs.quick-bar.status_pinned"
        : "ui.dialogs.quick-bar.status_unpinned",
      { label: item.primary ?? "" }
    );
  }

  private _renderLiveControl(item: QuickBarComboBoxItem) {
    if ("settingId" in item) {
      const key = settingKeys[item.settingId];
      const checked = !!getPersonalPreferences()[key];
      const held = this._settingHeld(key);
      return html`<ha-switch
        slot="end"
        .checked=${checked}
        .disabled=${held}
        .settingKey=${key}
        title=${held ? this._heldMessage(key) : ""}
        aria-label=${held ? `${item.primary ?? ""}. ${this._heldMessage(key)}` : (item.primary ?? "")}
        @click=${stopPropagation}
        @keydown=${this._switchKeydown}
        @change=${this._settingChanged}
      ></ha-switch>`;
    }
    if ("stateObj" in item && item.stateObj) {
      // The same control the entity has everywhere it is listed: a switch,
      // a press button, a stepper, an option list or its value. The slider
      // and colour button sit under the name, where there is room.
      return html`<ha-entity-quick-controls
        slot="end"
        class="live"
        section="main"
        .hass=${this.hass}
        .entityId=${item.stateObj.entity_id}
      ></ha-entity-quick-controls>`;
    }
    return nothing;
  }

  private _renderRow(
    item: QuickBarComboBoxItem,
    running: boolean,
    active = false
  ) {
    if (!item) {
      return nothing;
    }

    const iconPath = item.icon_path || mdiDevices;
    const iconColor = "iconColor" in item ? item.iconColor : undefined;

    return html`
      <ha-combo-box-item
        style=${styleMap({
          "--mdc-icon-size": "24px",
          // The controls under the name start where the name starts.
          "--ha-combo-box-item-below-indent": "48px",
          backgroundColor: running
            ? "var(--ha-color-fill-primary-normal-resting)"
            : undefined,
          outline: active
            ? "2px solid var(--primary-color, Highlight)"
            : undefined,
          outlineOffset: active ? "-2px" : undefined,
          borderRadius: active ? "var(--ha-border-radius-md)" : undefined,
        })}
      >
        ${
          "stateObj" in item && item.stateObj
            ? html`
                <state-badge
                  slot="start"
                  .stateObj=${(item as EntityComboBoxItem).stateObj}
                ></state-badge>
              `
            : "domain" in item && item.domain
              ? html`
                  <ha-domain-icon
                    slot="start"
                    style="margin: var(--ha-space-1);"
                    .domain=${item.domain}
                    brand-fallback
                  ></ha-domain-icon>
                `
              : "app" in item && item.app
                ? html`
                    <ha-app-icon
                      slot="start"
                      .slug=${item.app.slug}
                      .hasIcon=${item.app.icon}
                      .alt=${item.primary ?? "Unknown"}
                      class=${iconColor ? "colored" : nothing}
                      style=${
                        iconColor
                          ? `--app-icon-background-color: ${iconColor}`
                          : nothing
                      }
                    >
                      ${
                        item.icon
                          ? html`<ha-icon .icon=${item.icon}></ha-icon>`
                          : html`<ha-svg-icon .path=${iconPath}></ha-svg-icon>`
                      }
                    </ha-app-icon>
                  `
                : "image" in item && item.image
                  ? html`
                      <img
                        slot="start"
                        alt=${item.primary ?? "Unknown"}
                        .src=${item.image}
                        style=${
                          "iconColor" in item && item.iconColor
                            ? `background-color: ${item.iconColor}; padding: 4px; border-radius: var(--ha-border-radius-circle); width: 24px; height: 24px`
                            : ""
                        }
                      />
                    `
                  : item.icon
                    ? html`<ha-icon
                        style="margin: var(--ha-space-1);"
                        slot="start"
                        .icon=${item.icon}
                      ></ha-icon>`
                    : "iconColor" in item && item.iconColor
                      ? html`
                          <div
                            slot="start"
                            style=${`padding: 4px; border-radius: var(--ha-border-radius-circle); background-color: ${item.iconColor};`}
                          >
                            <ha-svg-icon
                              style="color: var(--white-color); --mdc-icon-size: 24px;"
                              .path=${iconPath}
                            ></ha-svg-icon>
                          </div>
                        `
                      : html`
                          <ha-svg-icon
                            style="margin: var(--ha-space-1);"
                            slot="start"
                            .path=${iconPath}
                          ></ha-svg-icon>
                        `
        }
        <span slot="headline">${item.primary}</span>
        ${
          item.secondary
            ? html`<span slot="supporting-text">${item.secondary}</span>`
            : nothing
        }
        ${
          "stateObj" in item && !!this._showEntityId
            ? html`
                <span slot="supporting-text" class="code">
                  ${item.stateObj?.entity_id}
                </span>
              `
            : nothing
        }
        ${
          "domain_name" in item &&
          (!("stateObj" in item) || !this._showEntityId)
            ? html`
                <div
                  slot="trailing-supporting-text"
                  class=${"stateObj" in item ? "domain hide-narrow" : "domain"}
                  style="align-self: center;"
                >
                  ${(item as EntityComboBoxItem).domain_name}
                </div>
              `
            : nothing
        }
        ${
          "stateObj" in item && item.stateObj
            ? html`<div
                slot="below"
                class="quick-extra"
                style="display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; min-width: 0; white-space: normal; padding: 0 4px 4px"
              >
                <ha-entity-quick-controls
                  section="level"
                  style="flex: 1 1 200px; min-width: 0"
                  .hass=${this.hass}
                  .entityId=${item.stateObj.entity_id}
                ></ha-entity-quick-controls>
                <ha-entity-quick-row-actions
                  .hass=${this.hass}
                  .entityId=${item.stateObj.entity_id}
                ></ha-entity-quick-row-actions>
              </div>`
            : nothing
        }
        ${this._renderPinButton(item)}
        ${
          running
            ? html`<ha-spinner slot="end" size="small"></ha-spinner>`
            : this._renderLiveControl(item)
        }
      </ha-combo-box-item>
    `;
  }

  // #endregion render

  // #region data

  // "Ask Assist" is offered for any search, so it isn't a search result.
  private _isSearchResult = (item: PickerComboBoxItem) =>
    !("assistPrompt" in item);

  private _getItems = (searchString: string, section: string) => {
    this._selectedSection = section as QuickBarSection | undefined;
    const previous = this._nav;
    this._nav = navigationAfterQuery(previous, searchString);
    if (this._nav !== previous) {
      // Typing changes the rows, so the active row belongs to the old query.
      this._activeId = undefined;
    }
    this._lastItems = this._getItemsMemoized(
      this._configEntryLookup,
      this._relatedIdSets,
      searchString,
      this._selectedSection,
      this._lang.mode,
      this._memory
    );
    return this._lastItems;
  };

  private _getItemsMemoized = memoizeOne(
    (
      configEntryLookup: Record<string, ConfigEntry>,
      relatedIdSets: RelatedIdSets | undefined,
      filter?: string,
      section?: QuickBarSection,
      _mode?: string,
      memory: QuickBarMemory = { pinned: [], recent: [] }
    ) => {
      const items: (string | QuickBarComboBoxItem)[] = [];
      const prompt = filter?.trim();
      const assistItem =
        prompt &&
        (!section || section === "command") &&
        isComponentLoaded(this.hass.config, "conversation") &&
        !this.hass.auth.external?.config.hasAssist
          ? ({
              id: "ask-assist",
              action: "assist",
              primary: this._t("ui.dialogs.quick-bar.ask_assist", {
                query: prompt,
              }),
              icon_path: mdiCommentProcessingOutline,
              assistPrompt: prompt,
            } satisfies AssistComboBoxItem)
          : undefined;

      if (!section || section === "navigate") {
        let navigateItems = this._generateNavigationCommandsMemoized(
          this._modeHass(this.hass, this._lang.mode),
          this._addons,
          this._navigationFilterOptions
        ).sort(this._sortBySortingLabel);

        if (filter) {
          navigateItems = this._filterGroup(
            "navigate",
            navigateItems,
            filter
          ) as NavigationComboBoxItem[];
        }

        if (!section && navigateItems.length) {
          // show group title
          items.push(this._t("ui.dialogs.quick-bar.navigate_title"));
        }

        items.push(...navigateItems);
      }

      if (!section || section === "command") {
        let commandItems = this.hass.user?.is_admin
          ? this._generateActionCommandsMemoized(
              this._modeHass(this.hass, this._lang.mode)
            ).sort(this._sortBySortingLabel)
          : [];

        if (filter) {
          commandItems = this._filterGroup(
            "command",
            commandItems,
            filter
          ) as ActionCommandComboBoxItem[];
        }

        if (!section && (commandItems.length || assistItem)) {
          // show group title
          items.push(this._t("ui.dialogs.quick-bar.commands_title"));
        }

        items.push(...commandItems);
        if (assistItem) {
          items.push(assistItem);
        }
      }

      if (!section || section === "setting") {
        let settingItems = [
          ...generateSettingItems(this.hass),
          ...generatePlaceItems(
            (key) => this._t(key),
            !!this.hass.user?.is_admin
          ),
        ].sort(this._sortBySortingLabel) as PickerComboBoxItem[];

        if (filter) {
          settingItems = this._filterGroup("setting", settingItems, filter);
        }

        if (!section && settingItems.length) {
          items.push(this._t("ui.dialogs.quick-bar.settings_title"));
        }

        items.push(
          ...(settingItems as (SettingComboBoxItem | PlaceComboBoxItem)[])
        );
      }

      if (!section || section === "entity") {
        let entityItems = this._getEntitiesMemoized(this.hass);

        // Mark related items
        if (relatedIdSets?.entities.size) {
          entityItems = entityItems.map((item) => ({
            ...item,
            isRelated: relatedIdSets.entities.has(
              (item as EntityComboBoxItem).stateObj?.entity_id || ""
            ),
          }));
        }

        if (filter) {
          entityItems = sortRelatedFirst(
            this._filterGroup(
              "entity",
              entityItems,
              filter
            ) as EntityComboBoxItem[]
          );
        } else {
          entityItems = this._sortRelatedByLabel(entityItems);
        }

        if (!section && entityItems.length) {
          // show group title
          items.push(
            this.hass.localize("ui.components.target-picker.type.entities")
          );
        }

        items.push(...entityItems);
      }

      if (this.hass.user?.is_admin && (!section || section === "device")) {
        let deviceItems = this._getDevicesMemoized(
          this.hass,
          configEntryLookup
        );

        // Mark related items
        if (relatedIdSets?.devices.size) {
          deviceItems = deviceItems.map((item) => {
            const deviceId = item.id.split(SEPARATOR)[1];
            return {
              ...item,
              isRelated: relatedIdSets.devices.has(deviceId || ""),
            };
          });
        }

        if (filter) {
          deviceItems = sortRelatedFirst(
            this._filterGroup("device", deviceItems, filter)
          );
        } else {
          deviceItems = this._sortRelatedByLabel(deviceItems);
        }

        if (!section && deviceItems.length) {
          // show group title
          items.push(
            this.hass.localize("ui.components.target-picker.type.devices")
          );
        }

        items.push(...deviceItems);
      }

      if (this.hass.user?.is_admin && (!section || section === "area")) {
        let areaItems = this._getAreasMemoized(this.hass);

        // Mark related items
        if (relatedIdSets?.areas.size) {
          areaItems = areaItems.map((item) => {
            const areaId = item.id.split(SEPARATOR)[1];
            return {
              ...item,
              isRelated: relatedIdSets.areas.has(areaId || ""),
            };
          });
        }

        if (filter) {
          areaItems = sortRelatedFirst(
            this._filterGroup("area", areaItems, filter)
          );
        } else {
          areaItems = this._sortRelatedByLabel(areaItems);
        }

        if (!section && areaItems.length) {
          // show group title
          items.push(
            this.hass.localize("ui.components.target-picker.type.areas")
          );
        }

        items.push(...areaItems);
      }

      return this._withLeadingResults(items, memory, filter, section);
    }
  );

  // The empty search starts with the pinned results and then the recent ones.
  // A result that leads is taken out of its own group, so no row appears twice.
  private _withLeadingResults(
    items: (string | QuickBarComboBoxItem)[],
    memory: QuickBarMemory,
    filter?: string,
    section?: QuickBarSection
  ): (string | QuickBarComboBoxItem)[] {
    if (filter?.trim() || section) {
      return items;
    }
    const byKey = new Map<string, QuickBarComboBoxItem>();
    items.forEach((item) => {
      if (typeof item === "string") {
        return;
      }
      const key = quickBarResultKey(item);
      if (key && !byKey.has(key)) {
        byKey.set(key, item);
      }
    });
    const lead = leadingResults(memory, (key) => byKey.get(key));
    if (!lead.pinned.length && !lead.recent.length) {
      return items;
    }
    const promoted = new Set<QuickBarComboBoxItem>([
      ...lead.pinned,
      ...lead.recent,
    ]);
    const rest: (string | QuickBarComboBoxItem)[] = [];
    items.forEach((item, index) => {
      if (typeof item !== "string") {
        if (!promoted.has(item)) {
          rest.push(item);
        }
        return;
      }
      // Keep a group title only when a result of that group is left.
      const next = items.slice(index + 1).find((entry) => {
        return typeof entry === "string" || !promoted.has(entry);
      });
      if (next !== undefined && typeof next !== "string") {
        rest.push(item);
      }
    });
    return [
      ...(lead.pinned.length
        ? [this._t("ui.dialogs.quick-bar.pinned_title"), ...lead.pinned]
        : []),
      ...(lead.recent.length
        ? [this._t("ui.dialogs.quick-bar.recent_title"), ...lead.recent]
        : []),
      ...rest,
    ];
  }

  private _getEntitiesMemoized = memoizeOne((hass: HomeAssistant) =>
    getEntities({
      states: hass.states,
      entities: hass.entities,
      devices: hass.devices,
      areas: hass.areas,
      floors: hass.floors,
      localize: hass.localize,
      language: hass.language,
      translationMetadata: hass.translationMetadata,
      idPrefix: `entity${SEPARATOR}`,
    })
  );

  private _getDevicesMemoized = memoizeOne(
    (hass: HomeAssistant, configEntryLookup: Record<string, ConfigEntry>) =>
      getDevices({
        states: hass.states,
        areas: hass.areas,
        devices: hass.devices,
        entities: hass.entities,
        localize: hass.localize,
        language: hass.locale.language,
        translationMetadata: hass.translationMetadata,
        configEntryLookup,
        idPrefix: `device${SEPARATOR}`,
      })
  );

  private _getAreasMemoized = memoizeOne((hass: HomeAssistant) =>
    getAreas(
      hass.areas,
      hass.floors,
      hass.devices,
      hass.entities,
      hass.states,
      {
        idPrefix: `area${SEPARATOR}`,
      }
    )
  );

  private _generateNavigationCommandsMemoized = memoizeOne(
    (
      hass: HomeAssistant,
      apps: HassioAddonInfo[] | undefined,
      filterOptions: NavigationFilterOptions
    ) => generateNavigationCommands(hass, apps, filterOptions)
  );

  private _generateActionCommandsMemoized = memoizeOne(generateActionCommands);

  private _createFuseIndex = (
    states: PickerComboBoxItem[],
    keys: FuseWeightedKey[]
  ) => Fuse.createIndex(keys, states);

  private _fuseIndexes = {
    entity: memoizeOne((states: PickerComboBoxItem[]) =>
      this._createFuseIndex(states, entityComboBoxKeys)
    ),
    device: memoizeOne((states: PickerComboBoxItem[]) =>
      this._createFuseIndex(states, deviceComboBoxKeys)
    ),
    area: memoizeOne((states: PickerComboBoxItem[]) =>
      this._createFuseIndex(states, areaComboBoxKeys)
    ),
    command: memoizeOne((states: PickerComboBoxItem[]) =>
      this._createFuseIndex(states, commandComboBoxKeys)
    ),
    navigate: memoizeOne((states: PickerComboBoxItem[]) =>
      this._createFuseIndex(states, navigateComboBoxKeys)
    ),
    setting: memoizeOne((states: PickerComboBoxItem[]) =>
      this._createFuseIndex(states, settingComboBoxKeys)
    ),
  };

  private _filterGroup(
    type: QuickBarSection,
    items: PickerComboBoxItem[],
    searchTerm: string
  ) {
    const fuseIndex = this._fuseIndexes[type](items);

    return multiTermSortedSearch(
      items,
      searchTerm,
      (item: PickerComboBoxItem) => item.id,
      fuseIndex
    );
  }

  private _sortBySortingLabel = (
    entityA: PickerComboBoxItem,
    entityB: PickerComboBoxItem
  ) =>
    caseInsensitiveStringCompare(
      entityA.sorting_label!,
      entityB.sorting_label!,
      this.hass.locale.language
    );

  private _sortRelatedByLabel = (items: PickerComboBoxItem[]) =>
    [...items].sort((a, b) => {
      if (a.isRelated && !b.isRelated) return -1;
      if (!a.isRelated && b.isRelated) return 1;
      return this._sortBySortingLabel(a, b);
    });

  // #endregion data

  // #region interaction

  private _navigate(path: string, newTab = false) {
    if (newTab) {
      window.open(path, "_blank", "noreferrer");
    } else {
      navigate(path);
    }
  }

  private async _handleItemSelected(
    ev: CustomEvent<PickerComboBoxIndexSelectedDetail>
  ) {
    if (!this._itemSelected) {
      const { newTab } = ev.detail;
      const item = ev.detail.item as QuickBarComboBoxItem;

      this._itemSelected = true;

      if (item) {
        this._rememberUsed(item);
      }

      if (item && "assistPrompt" in item) {
        this.closeDialog();
        showVoiceCommandDialog(this, this.hass, {
          pipeline_id: "last_used",
          start_listening: false,
          prompt: item.assistPrompt,
          submit: true,
        });
        return;
      }

      // a place that already exists: the wording file card, the accessibility
      // tools or the language mode row
      if (item && "placeId" in item) {
        this.closeDialog();
        if (item.placeId === "accessibility_tools") {
          // The accessibility panel opens with Alt+A, which the main layout
          // listens for on the window. Wait for this dialog to close first.
          setTimeout(() => {
            window.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "a",
                code: "KeyA",
                altKey: true,
                bubbles: true,
                cancelable: true,
              })
            );
          }, 0);
          return;
        }
        if (item.path) {
          this._navigate(item.path, newTab);
        }
        return;
      }

      // personal setting selected: people who cannot open the settings panel
      // (no path on the item), and Ctrl or Cmd with Enter for everyone,
      // toggle the choice in place and keep the search open
      if (item && "settingId" in item && (!item.path || newTab)) {
        this._toggleSettingInPlace(item);
        this._itemSelected = false;
        return;
      }

      // entity selected
      if (item && "stateObj" in item) {
        this.closeDialog();
        fireEvent(this, "hass-more-info", {
          entityId: item.search_labels!.entityId,
        });
        return;
      }

      // device selected
      if (item && item.id.startsWith(`device${SEPARATOR}`)) {
        const path = `/config/devices/device/${item.id.split(SEPARATOR)[1]}`;
        this.closeDialog();
        this._navigate(path, newTab);
        return;
      }

      // area selected
      if (item && item.id.startsWith(`area${SEPARATOR}`)) {
        const path = `/config/areas/area/${item.id.split(SEPARATOR)[1]}`;
        this.closeDialog();
        this._navigate(path, newTab);
        return;
      }

      // command selected
      if (item && "action" in item) {
        const actionItem = item as ActionCommandComboBoxItem;
        if (actionItem.action === "add_media") {
          // The picker opens only from this key press or tap, so call it first.
          const picked = pickFilesToAdd();
          this.closeDialog();
          await picked;
          return;
        }
        if (actionItem.action === "restart" || actionItem.action === "stop") {
          const confirmed = await showConfirmationDialog(this, {
            title: this.hass.localize(
              `ui.dialogs.restart.${actionItem.action}.confirm_title`
            ),
            text: html`${this.hass.localize(
                `ui.dialogs.restart.${actionItem.action}.confirm_description`
              )}<br /><br /><automation-restart-status></automation-restart-status>`,
            confirmText: this.hass.localize(
              `ui.dialogs.restart.${actionItem.action}.confirm_action`
            ),
            destructive: true,
          });
          if (!confirmed) {
            return;
          }

          this.hass.callService(actionItem.domain!, actionItem.action);
          this.closeDialog();
          return;
        }

        this._runningCommandId = actionItem.id;

        await this.hass.callService(actionItem.domain!, actionItem.action);

        this.closeDialog();
        return;
      }

      // navigation selected
      if (item && "path" in item) {
        this.closeDialog();

        if (!item.path) {
          showShortcutsDialog(this);
          return;
        }

        const path = (item as NavigationComboBoxItem).path;
        this._navigate(path, newTab);
      }
    }
  }

  // The last ten results that were used lead the empty search next time.
  private _rememberUsed(item: QuickBarComboBoxItem) {
    const key = quickBarResultKey(item);
    if (!key) {
      return;
    }
    const next = recordRecent(readQuickBarMemory(), {
      key,
      title: item.primary ?? key,
    });
    writeQuickBarMemory(next);
  }

  private _toggleSettingInPlace(item: SettingComboBoxItem) {
    const key = settingKeys[item.settingId];
    if (this._settingHeld(key)) {
      showToast(this, {
        message: this._heldMessage(key),
      });
      return;
    }
    this._saveSetting({ [key]: !getPersonalPreferences()[key] });
  }

  private _openShortcutDialog(ev: Event): void {
    ev.preventDefault();
    showShortcutsDialog(this);
    this.closeDialog();
  }

  // #endregion interaction

  // #region keyboard

  private _getList(): ActiveRowList | undefined {
    return (
      this._comboBox?.shadowRoot?.querySelector<ActiveRowList>(".list") ??
      undefined
    );
  }

  // Runs before the picker list sees the key, because it listens on the dialog
  // in the capture phase. It only takes the keys the list does not handle: the
  // wrap at both ends, Space on a live switch, and Escape on an empty search.
  private _keydownCapture = {
    capture: true,
    handleEvent: (ev: KeyboardEvent) => this._handleKeydown(ev),
  };

  private _handleKeydown(ev: KeyboardEvent) {
    const combo = this._comboBox;
    const list = this._getList();
    if (!combo || !list || ev.defaultPrevented || ev.isComposing) {
      return;
    }
    const path = ev.composedPath();
    if (!path.includes(combo)) {
      return;
    }
    const current = list.getActiveItemIndex();

    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      const direction: MoveDirection =
        ev.key === "ArrowDown" ? "next" : "previous";
      if (isWrappingMove(this._lastItems, current, direction)) {
        ev.preventDefault();
        ev.stopPropagation();
        const target = moveActiveIndex(this._lastItems, current, direction);
        if (target !== NO_ACTIVE_INDEX) {
          list.setActiveItemIndex(target, true);
        }
      }
      this._scheduleActiveSync();
      return;
    }

    if (ev.key === " ") {
      const fromSearch = path.some(
        (el) => el instanceof HTMLElement && el.localName === "ha-input-search"
      );
      const item = this._lastItems[current];
      if (
        fromSearch &&
        typeof item !== "string" &&
        item &&
        spaceTogglesRow({
          query: this._nav.query,
          hasLiveControl: this._hasLiveControl(item),
          modifier: ev.ctrlKey || ev.metaKey,
        })
      ) {
        ev.preventDefault();
        ev.stopPropagation();
        this._toggleLive(item);
      }
      return;
    }

    if (ev.altKey && ev.code === "KeyP") {
      const entry = this._lastItems[current];
      if (entry && typeof entry !== "string" && isNavigableEntry(entry)) {
        ev.preventDefault();
        ev.stopPropagation();
        this._togglePin(entry);
      }
      return;
    }

    if (ev.key === "Escape") {
      if (this._nav.query === "") {
        ev.preventDefault();
        ev.stopPropagation();
        this.closeDialog();
      }
      return;
    }

    if (
      ev.key === "Home" ||
      ev.key === "End" ||
      ev.key === "PageUp" ||
      ev.key === "PageDown"
    ) {
      this._scheduleActiveSync();
    }
  }

  private _toggleableState(item: QuickBarComboBoxItem): HassEntity | undefined {
    if (!("stateObj" in item) || !item.stateObj) {
      return undefined;
    }
    const entityId = item.stateObj.entity_id;
    const stateObj: HassEntity = this.hass.states[entityId] ?? item.stateObj;
    // Things that secure the home ask first, so Space never switches them.
    return (stateObj.state === "on" || stateObj.state === "off") &&
      !isRiskyEntity(stateObj) &&
      canToggleState(this.hass.states, this.hass.services, stateObj)
      ? stateObj
      : undefined;
  }

  private _hasLiveControl(item: QuickBarComboBoxItem): boolean {
    return "settingId" in item || !!this._toggleableState(item);
  }

  // Space on the active row: the same change as its switch.
  private _toggleLive(item: QuickBarComboBoxItem) {
    if ("settingId" in item) {
      this._toggleSettingInPlace(item);
      const key = settingKeys[item.settingId];
      this._announceToggle(item.primary, !!getPersonalPreferences()[key]);
      return;
    }
    const stateObj = this._toggleableState(item);
    if (stateObj) {
      const turnOn = stateObj.state !== "on";
      this.hass.callService("homeassistant", turnOn ? "turn_on" : "turn_off", {
        entity_id: stateObj.entity_id,
      });
      this._announceToggle(item.primary, turnOn);
    }
  }

  private _announceToggle(label: string | undefined, on: boolean) {
    this._status = this._t(
      on
        ? "ui.dialogs.quick-bar.status_toggled_on"
        : "ui.dialogs.quick-bar.status_toggled_off",
      { label: label ?? "" }
    );
  }

  // The list moves its active row after the key, so read it a moment later.
  private _scheduleActiveSync = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => this._syncActive())
    );
  };

  private _syncActive() {
    const list = this._getList();
    if (!list || !this._open) {
      return;
    }
    const index = list.getActiveItemIndex();
    this._nav = navigationWithIndex(this._nav, index);
    const entry = this._lastItems[index];
    if (!isNavigableEntry(entry) || typeof entry === "string") {
      this._activeId = undefined;
      return;
    }
    if (entry.id === this._activeId) {
      return;
    }
    this._activeId = entry.id;
    const place = optionPosition(this._lastItems, index);
    if (place) {
      this._status = this._t("ui.dialogs.quick-bar.status_position", {
        label: entry.primary ?? "",
        position: place.position,
        total: place.total,
      });
    }
  }

  // #endregion keyboard

  // #region styles

  static get styles(): CSSResultGroup {
    return [
      buttonLinkStyle,
      css`
        :host {
          --dialog-surface-margin-top: var(--ha-space-10);
          --ha-dialog-min-height: min(
            620px,
            calc(100dvh - var(--ha-space-10) - var(--ha-space-10))
          );
          --ha-bottom-sheet-height: calc(
            100vh - max(var(--safe-area-inset-top), 48px)
          );
          --ha-bottom-sheet-height: calc(
            100dvh - max(var(--safe-area-inset-top), 48px)
          );
          --ha-bottom-sheet-max-height: calc(
            100vh - max(var(--safe-area-inset-top), 48px)
          );
          --ha-bottom-sheet-max-height: calc(
            100dvh - max(var(--safe-area-inset-top), 48px)
          );
          --dialog-content-padding: 0;
          --safe-area-inset-bottom: 0px;
          --ha-dialog-show-duration: var(--ha-animation-duration-instant);
        }

        .hints {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: var(--ha-space-2) var(--ha-space-4);
          padding: var(--ha-space-2) var(--ha-space-4);
          border-top: 1px solid var(--divider-color);
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s);
        }

        .hint {
          display: inline-flex;
          align-items: center;
          gap: var(--ha-space-1);
        }

        kbd {
          display: inline-block;
          min-width: var(--ha-space-5);
          padding: 0 var(--ha-space-1);
          border: 1px solid var(--divider-color);
          border-radius: var(--ha-border-radius-sm);
          font: inherit;
          text-align: center;
          color: var(--primary-text-color);
        }

        .sr-only {
          position: absolute;
          width: 1px;
          height: 1px;
          margin: -1px;
          padding: 0;
          overflow: hidden;
          clip: rect(0 0 0 0);
          white-space: nowrap;
          border: 0;
        }

        .live {
          display: inline-flex;
          align-items: center;
          gap: var(--ha-space-3);
        }

        .level {
          color: var(--secondary-text-color);
          white-space: nowrap;
        }

        /* The slider, colour button and the two row buttons on a line of
           their own under the name, as wide as the row. */
        .quick-extra {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          column-gap: var(--ha-space-2);
          min-width: 0;
          white-space: normal;
          /* Room for focus rings inside the row. */
          padding: 0 var(--ha-space-1) var(--ha-space-1);
        }

        @media all and (max-width: 450px), all and (max-height: 690px) {
          .hint:not(:first-child) {
            display: none;
          }
        }

        /* The hints name keys. A narrow touch screen with no keyboard or
           mouse cannot press them, so they stay out of its way; a phone or
           tablet with a keyboard or mouse still shows them. */
        @media (max-width: 450px) and (any-hover: none) and (any-pointer: coarse) {
          .hints {
            display: none;
          }
        }

        ha-tip {
          display: flex;
          justify-content: center;
          align-items: center;
          color: var(--secondary-text-color);
          gap: var(--ha-space-1);
        }

        ha-tip a {
          color: var(--primary-color);
        }

        @media all and (max-width: 450px), all and (max-height: 690px) {
          ha-tip {
            display: none;
          }
        }
      `,
    ];
  }

  // #endregion styles
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-quick-bar": QuickBar;
  }
}

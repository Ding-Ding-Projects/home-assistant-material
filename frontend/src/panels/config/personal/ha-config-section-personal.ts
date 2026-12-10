import type { CSSResultGroup, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import {
  customElement,
  property,
  query,
  queryAll,
  state,
} from "lit/decorators";
import { classMap } from "lit/directives/class-map";
import { styleMap } from "lit/directives/style-map";
import { mdiCheckCircle, mdiChevronRight, mdiDotsVertical } from "@mdi/js";
import type { UnsubscribeFunc } from "home-assistant-js-websocket";
import {
  searchCountText,
  searchWhereText,
} from "../../../components/ha-top-bar-search";
import { navigate } from "../../../common/navigate";
import {
  ACCESSIBILITY_STORAGE_KEY,
  getAccessibilitySettings,
  subscribeAccessibilitySettings,
} from "../../../common/accessibility/accessibility-tools";
import { getStorage } from "../../../common/decorators/storage";
import {
  CONFIRMATION_DRAMA_LEVELS,
  normalizeConfirmationDrama,
} from "../../../common/confirm/two-key-drama";
import {
  LIST_DENSITIES,
  LIST_DENSITY_VARIABLES,
  normalizeListDensity,
} from "../../../common/preferences/list-density";
import {
  normalizeSurfaceStyle,
  SURFACE_OPACITY,
  SURFACE_STYLES,
} from "../../../common/preferences/surface-style";
import { renderBilingual } from "../../../common/language-mode/bilingual-text";
import {
  fillPlaceholders,
  joinForMode,
  sameIgnoringPunctuation,
  stripFullStops,
  textParts,
  yueString,
} from "../../../common/language-mode/language-mode";
import {
  checkAll,
  createLockRecord,
  PIN_PATTERN,
} from "../../../common/locks/lock-credentials";
import {
  readLocks,
  withLock,
  withLockRecord,
  withUpdatedRecord,
  writeLocks,
} from "../../../common/locks/element-locks";
import {
  playfulParts,
  playfulText,
} from "../../../common/playful/playful-text";
import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";
import {
  listVoices,
  narrator,
  onVoicesChanged,
  speechAvailable,
} from "../../../common/narration/narrator";
import type { SpeechLanguage } from "../../../common/narration/narration";
import {
  narratorSilence,
  voicesFor,
} from "../../../common/narration/narration";
import type { HASSDomTargetEvent } from "../../../common/dom/fire_event";
import type {
  LanguageMode,
  NarratorSpeakIn,
  PersonalPreferences,
} from "../../../common/preferences/personal-preferences";
import {
  AWAY_GAP_MAX_HOURS,
  AWAY_GAP_MIN_HOURS,
  DEFAULT_PERSONAL_PREFERENCES,
  effectivePreferences,
  FUNNY_LEVEL_MAX,
  FUNNY_LEVEL_MIN,
  getPreferenceDefaults,
  followDefaultPreferences,
  getChosenPreferenceKeys,
  getPersonalPreferences,
  getStoredPreferences,
  initPersonalPreferences,
  LANGUAGE_MODES,
  NARRATOR_PITCH_MAX,
  NARRATOR_PITCH_MIN,
  NARRATOR_RATE_MAX,
  NARRATOR_RATE_MIN,
  NARRATOR_SPEAK_IN,
  PERSONAL_PREFERENCES_NOT_SAVED_EVENT,
  resetPersonalPreferences,
  SCHOOL_NAME_MAX,
  SCHOOL_RULES,
  schoolHeldFields,
  subscribePersonalPreferences,
  updatePersonalPreferences,
  VOLUME_MAX,
  VOLUME_MIN,
} from "../../../common/preferences/personal-preferences";
import {
  currentScheduleEvaluation,
  scheduleZoneNow,
} from "../../../common/preferences/preference-schedule-store";
import type { ScheduleEvaluation } from "../../../common/preferences/preference-schedule";
import {
  getSharedDefaults,
  subscribeSharedPreferenceDefaults,
  type SharedDefaultField,
} from "../../../common/preferences/shared-preference-defaults";
import { searchMatcher } from "../../../common/regex/filter";
import {
  playActionCue,
  silenceReason,
} from "../../../common/sound/action-sound";
import "../../../components/ha-button";
import "../../../components/ha-card";
import "../../../components/ha-dropdown";
import "../../../components/ha-dropdown-item";
import "../../../components/ha-icon-button";
import "../../../components/ha-checkbox";
import type { HaCheckbox } from "../../../components/ha-checkbox";
import "../../../components/ha-select";
import type {
  HaSelect,
  HaSelectSelectEvent,
} from "../../../components/ha-select";
import "../../../components/ha-slider";
import "../../../components/ha-svg-icon";
import "../../../components/ha-switch";
import "../../../components/ha-button-toggle-group";
import type { HaSlider } from "../../../components/ha-slider";
import type { HaSwitch } from "../../../components/ha-switch";
import "../../../components/input/ha-input";
import type { HaInput } from "../../../components/input/ha-input";
import "../../../components/instance-sync/ha-settings-sync-status";
import "../../../components/setting-info/ha-setting-info";
import "./ha-personal-schedules";
import "./ha-personal-shared-defaults";
import {
  showAlertDialog,
  showConfirmationDialog,
  showPromptDialog,
} from "../../../dialogs/generic/show-dialog-box";
import { showDarkCheckDialog } from "../../../dialogs/dark-check/show-dialog-dark-check";
import "../../../layouts/hass-subpage";
import type { HomeAssistant } from "../../../types";
import { dimSumSwitchOutcome } from "../../../common/dim-sum/dim-sum-switch";
import { pickCurrentGroup } from "./current-group";
import { showToast } from "../../../util/toast";
import { playTeleport } from "../../../common/dom/teleport-effect";

type GroupId = "language" | "modes" | "sound" | "attention" | "narrator";

/** The key School mode keeps its PIN under, in the shared lock store. */
const SCHOOL_LOCK_KEY = "school-mode";

/** The value of the "automatic" choice in a voice picker. */
const VOICE_AUTO = "__auto";

interface Row {
  id: string;
  group: GroupId;
  /** True while School mode holds this setting fixed. */
  held?: boolean;
  label: string;
  description: string;
  defaultText: string;
  /** Says what the setting reaches today; never claims more. */
  reach: string;
  /** True when something in the app reads the setting now. */
  active: boolean;
  /** The current value as words, for the reset-all listing. */
  valueText: string;
  control: TemplateResult;
  isDefault: boolean;
  reset: () => void;
}

/** The preference each row changes, for the rows that a schedule or the instance can reach. */
const ROW_FIELD: Record<
  string,
  SharedDefaultField | "narratorEnabled" | "focusSpotlight"
> = {
  language_mode: "languageMode",
  funny_english: "funnyEnglish",
  funny_cantonese: "funnyCantonese",
  dialog_emojis: "dialogEmojis",
  one_thing: "oneThingAtATime",
  sound_effects: "soundEffects",
  sound_volume: "soundVolume",
  low_stimulation: "lowStimulation",
  time_awareness: "timeAwareness",
  momentum: "momentum",
  focus_spotlight: "focusSpotlight",
  narrator_enabled: "narratorEnabled",
};

/**
 * Rows that show a tile at the top of the page although no schedule or
 * instance default reaches them, so they are not in `ROW_FIELD`.
 */
const OVERVIEW_ONLY_ROWS = new Set<string>([
  "confirmation_drama",
  "list_density",
  "surface_style",
]);

const GROUPS: GroupId[] = [
  "language",
  "modes",
  "sound",
  "attention",
  "narrator",
];

/** After this long without a voice list, say that there is none. */
const VOICE_WAIT_MS = 3000;

/**
 * Personal settings: the choices that belong to one person in this browser,
 * grouped by what they are for. Each control says what it does and what its
 * default is, has its own reset, and is saved at once.
 */
@customElement("ha-config-section-personal")
export class HaConfigSectionPersonal extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean }) public narrow = false;

  @state() private _filter = "";

  /** The search in the top bar is open. The page marks matches only then. */
  @state() private _searchOpen = false;

  /** Which of the matches is the current one. */
  @state() private _matchIndex = 0;

  /** Ids of the rows and cards that match the search, in page order. */
  private _matchIds: string[] = [];

  /** Where the matches are, as a line of words. */
  private _matchPlaces = "";

  @state() private _open = new Set<string>();

  /** The choices as stored, before School mode is laid over them. */
  @state() private _prefs: PersonalPreferences = getStoredPreferences();

  /** Long texts whose second language is shown on a narrow screen. */
  @state() private _shownYue = new Set<string>();

  @state() private _reduceMotion = getAccessibilitySettings().reduceMotion;

  @state() private _voices: SpeechSynthesisVoice[] = [];

  /** True once waiting for the voice list has gone on long enough. */
  @state() private _voicesWaited = false;

  /** True when the last "hear a sample" could not speak. */
  @state() private _sampleFailed = false;

  private _voiceTimer?: number;

  /** True while the message that the dim sum surprise stays on is showing. */
  @state() private _dimSumNote = false;

  private _dimSumTimer?: number;

  /** The group whose card is in view, marked in the group list. */
  @state() private _currentGroup?: string;

  @query("nav.groups") private _groupNav?: HTMLElement;

  @queryAll(".groups-list > [id^='group-']")
  private _groupCards!: NodeListOf<HTMLElement>;

  private _groupObserver?: IntersectionObserver;

  /** The cards the observer was last set up for, to skip needless resets. */
  private _observedKey = "";

  private _lang = new LanguageModeController(this);

  private _unsubs: UnsubscribeFunc[] = [];

  private _unsubShared?: Promise<UnsubscribeFunc>;

  /** What the schedules give right now, set before each render. */
  private _scheduleNow?: ScheduleEvaluation;

  public connectedCallback() {
    super.connectedCallback();
    initPersonalPreferences();
    if (this.hasUpdated) {
      this._subscribeShared();
    }
    this._prefs = getStoredPreferences();
    this._reduceMotion = getAccessibilitySettings().reduceMotion;
    this._unsubs = [
      subscribePersonalPreferences(() => {
        this._prefs = getStoredPreferences();
      }),
      subscribeAccessibilitySettings((settings) => {
        this._reduceMotion = settings.reduceMotion;
      }),
      onVoicesChanged(() => {
        this._voices = listVoices();
      }),
    ];
    this._voices = listVoices();
    this._voicesWaited = false;
    window.clearTimeout(this._voiceTimer);
    this._voiceTimer = window.setTimeout(() => {
      this._voicesWaited = true;
    }, VOICE_WAIT_MS);
    window.addEventListener("hashchange", this._hashChanged);
    window.addEventListener(
      PERSONAL_PREFERENCES_NOT_SAVED_EVENT,
      this._preferencesNotSaved
    );
  }

  // Tells the person when the browser could not keep a choice.
  private _preferencesNotSaved = () => {
    showToast(this, {
      message: this.hass.localize("ui.dialogs.quick-bar.setting_not_saved"),
    });
  };

  protected firstUpdated() {
    this._subscribeShared();
    this._goToHashRow();
  }

  protected updated() {
    this._observeGroups();
  }

  /**
   * Follows which group card is in view so the group list can mark it. It
   * does nothing while the list is not drawn (a search that hides every
   * group, or a width where the list is hidden by layout).
   */
  private _observeGroups() {
    const cards = this._groupNav ? Array.from(this._groupCards) : [];
    const key = cards.map((card) => card.id).join(",");
    if (key === this._observedKey) {
      return;
    }
    this._observedKey = key;
    this._groupObserver?.disconnect();
    this._groupObserver = undefined;
    if (!cards.length || typeof IntersectionObserver === "undefined") {
      if (this._currentGroup !== undefined) {
        this._currentGroup = undefined;
      }
      return;
    }
    const order = cards.map((card) => card.id.replace(/^group-/, ""));
    const visible = new Set<string>();
    this._groupObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id.replace(/^group-/, "");
          if (entry.isIntersecting) {
            visible.add(id);
          } else {
            visible.delete(id);
          }
        }
        // Keep the last mark when nothing is in the reading area, and start
        // with the first group so something is marked before any scroll.
        const current =
          pickCurrentGroup(order, visible) ?? this._currentGroup ?? order[0];
        if (current !== undefined && current !== this._currentGroup) {
          this._currentGroup = current;
        }
      },
      // The upper part of the page is the reading area; the top edge leaves
      // room for the pinned chip bar on a phone.
      { rootMargin: "-60px 0px -55% 0px" }
    );
    cards.forEach((card) => this._groupObserver!.observe(card));
  }

  /** Reads the defaults the instance supplies while this page is open. */
  private _subscribeShared() {
    if (this._unsubShared || !this.hass?.connection) {
      return;
    }
    this._unsubShared = subscribeSharedPreferenceDefaults(
      this.hass.connection
    ).catch(() => () => undefined);
  }

  private _hashChanged = () => {
    this._goToHashRow();
  };

  /**
   * Opens the row named in the address hash (the search of everything links
   * to `#<row id>`), scrolls it into view and moves focus to its label.
   */
  private async _goToHashRow() {
    const id = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    if (!id) {
      return;
    }
    if (!this._rows().some((row) => row.id === id)) {
      return;
    }
    // A filter that hides the row would hide the target too.
    this._filter = "";
    this._open = new Set([...this._open, id]);
    await this.updateComplete;
    const row = this.shadowRoot?.getElementById(id);
    if (!row) {
      return;
    }
    row.scrollIntoView({ behavior: "auto", block: "center" });
    playTeleport(row);
    (row.querySelector(".row-label") as HTMLElement | null)?.focus({
      preventScroll: true,
    });
  }

  public disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener("hashchange", this._hashChanged);
    window.removeEventListener(
      PERSONAL_PREFERENCES_NOT_SAVED_EVENT,
      this._preferencesNotSaved
    );
    window.clearTimeout(this._voiceTimer);
    window.clearTimeout(this._dimSumTimer);
    this._groupObserver?.disconnect();
    this._groupObserver = undefined;
    this._observedKey = "";
    this._unsubs.forEach((unsub) => unsub());
    this._unsubs = [];
    this._unsubShared?.then((unsub) => unsub());
    this._unsubShared = undefined;
  }

  /** Short text: both languages share a line, joined by a dot. */
  private _t(key: string, values?: Record<string, string | number>): string {
    return this._lang.text(
      this.hass.localize,
      `ui.panel.config.personal.${key}`,
      values
    );
  }

  /** Longer text: both languages, one under the other. */
  private _tl(key: string, values?: Record<string, string | number>): string {
    return this._lang.text(
      this.hass.localize,
      `ui.panel.config.personal.${key}`,
      values,
      "\n"
    );
  }

  /** Longer text as two language spans, one under the other. */
  private _bl(key: string): TemplateResult {
    const parts = textParts(
      this.hass.localize,
      `ui.panel.config.personal.${key}`
    );
    // On a narrow screen, a long text in both languages shows the second
    // language only after a tap, so the page does not turn into a wall.
    if (
      this.narrow &&
      this._lang.mode === "bilingual" &&
      parts.cantonese !== undefined &&
      parts.english.length > 60 &&
      !sameIgnoringPunctuation(parts.cantonese, parts.english)
    ) {
      const shown = this._shownYue.has(key);
      return html`${renderBilingual(parts, shown ? "bilingual" : "english", "\n")}
        <button
          type="button"
          class="yue-toggle"
          aria-expanded=${shown ? "true" : "false"}
          data-key=${key}
          @click=${this._toggleYue}
        >
          ${this.hass.localize(
            `ui.panel.config.personal.${shown ? "hide_cantonese" : "show_cantonese"}`
          )}
        </button>`;
    }
    return renderBilingual(parts, this._lang.mode, "\n");
  }

  private _toggleYue = (ev: Event) => {
    const key = (ev.currentTarget as HTMLElement).dataset.key as string;
    const next = new Set(this._shownYue);
    if (!next.delete(key)) {
      next.add(key);
    }
    this._shownYue = next;
  };

  /** The playfulness levels in use now, School mode included. */
  private _levels() {
    const eff = effectivePreferences(this._prefs);
    return { english: eff.funnyEnglish, cantonese: eff.funnyCantonese };
  }

  /** An optional message at the chosen levels, in the chosen language mode. */
  private _play(key: string, values?: Record<string, string | number>) {
    return playfulText(
      this.hass.localize,
      key,
      this._lang.mode,
      this._levels(),
      values,
      "\n"
    );
  }

  /** A text with the full stops removed from each language part. */
  private _tNoStops(key: string): string {
    const parts = textParts(
      this.hass.localize,
      `ui.panel.config.personal.${key}`
    );
    return joinForMode(
      {
        english: stripFullStops(parts.english),
        cantonese:
          parts.cantonese === undefined
            ? undefined
            : stripFullStops(parts.cantonese),
      },
      this._lang.mode
    );
  }

  /** The name of a stored voice, not its address. */
  private _voiceLabel(uri: string): string {
    if (!uri) {
      return this._t("voice_auto");
    }
    return (
      this._voices.find((voice) => voice.voiceURI === uri)?.name ??
      this._t("voice_auto")
    );
  }

  private _onOff(value: boolean): string {
    return this._t(value ? "on" : "off");
  }

  private _renderQuietHours(p: PersonalPreferences): TemplateResult {
    const label = this._t("quiet_hours.label");
    const dayLocale =
      this._lang.mode === "cantonese" ? "zh-HK" : this.hass.locale?.language;
    const dayName = (day: number) =>
      new Date(2024, 0, 7 + day).toLocaleDateString(dayLocale, {
        weekday: "short",
      });
    return html`<ha-switch
        .checked=${p.quietHours}
        aria-label=${label}
        @change=${this._quietSwitch}
      ></ha-switch>
      ${
        p.quietHours
          ? html`<div class="quiet">
              <ha-input
                class="quiet-time"
                appearance="outlined"
                type="time"
                .label=${this._t("quiet_hours.from")}
                .value=${p.quietFrom}
                data-key="quietFrom"
                @change=${this._quietTime}
              ></ha-input>
              <ha-input
                class="quiet-time"
                appearance="outlined"
                type="time"
                .label=${this._t("quiet_hours.to")}
                .value=${p.quietTo}
                data-key="quietTo"
                @change=${this._quietTime}
              ></ha-input>
              <div
                class="days"
                role="group"
                aria-label=${this._t("quiet_hours.days")}
              >
                ${[1, 2, 3, 4, 5, 6, 0].map(
                  (day) =>
                    html`<button
                      type="button"
                      class=${classMap({
                        day: true,
                        selected: p.quietDays.includes(day),
                      })}
                      aria-pressed=${p.quietDays.includes(day) ? "true" : "false"}
                      data-day=${day}
                      @click=${this._toggleQuietDay}
                    >
                      ${dayName(day)}
                    </button>`
                )}
              </div>
            </div>`
          : nothing
      }`;
  }

  private _quietSwitch = (ev: HASSDomTargetEvent<HaSwitch>) => {
    this._change({ quietHours: ev.target.checked });
  };

  private _quietTime = (ev: Event) => {
    const input = ev.target as HaInput;
    if (input.value) {
      this._change({ [input.dataset.key as string]: input.value });
    }
  };

  private _toggleQuietDay = (ev: Event) => {
    const day = Number((ev.currentTarget as HTMLElement).dataset.day);
    const days = this._prefs.quietDays;
    this._change({
      quietDays: days.includes(day)
        ? days.filter((item) => item !== day)
        : [...days, day],
    });
  };

  /** The rows to show: the dim sum switch is not present while School mode is on. */
  private _rows(): Row[] {
    return this._allRows().filter(
      (row) => !(row.id === "dim_sum" && this._prefs.schoolMode)
    );
  }

  private _allRows(): Row[] {
    const p = this._prefs;
    const d = getPreferenceDefaults();
    const held = schoolHeldFields(p);
    const chosen = new Set<string>(getChosenPreferenceKeys());
    const follows = (...keys: (keyof PersonalPreferences)[]) =>
      keys.every((key) => !chosen.has(key));
    const schoolName = p.schoolName;
    // The hints read what applies now, with School mode and schedules laid
    // over the choices, not the stored choice behind them.
    const effective = getPersonalPreferences();
    const silence = silenceReason(effective, scheduleZoneNow());
    const narrationSilence = narratorSilence(effective);
    const slider = (
      value: number,
      min: number,
      max: number,
      label: string,
      onChange: (ev: Event) => void,
      disabled = false
    ) =>
      html`<ha-slider
        labeled
        .min=${min}
        .max=${max}
        .step=${1}
        .value=${value}
        .disabled=${disabled}
        aria-label=${label}
        @change=${onChange}
      ></ha-slider>`;
    const toggle = (
      checked: boolean,
      label: string,
      onChange: (ev: HASSDomTargetEvent<HaSwitch>) => void,
      disabled = false
    ) =>
      html`<ha-switch
        .checked=${checked}
        .disabled=${disabled}
        aria-label=${label}
        @change=${onChange}
      ></ha-switch>`;

    return [
      {
        id: "language_mode",
        group: "language",
        label: this._t("language_mode.label"),
        description: this._tl("language_mode.description"),
        defaultText: this._t("language_mode.default"),
        reach: this._tl("language_mode.reach"),
        active: true,
        valueText: this._t(`language_mode.${p.languageMode}`),
        isDefault: follows("languageMode"),
        held: held.has("languageMode"),
        reset: () => this._follow(["languageMode"], "reset"),
        control: this._renderModeCards(p, held.has("languageMode")),
      },
      {
        id: "funny_english",
        group: "language",
        label: this._t("funny_english.label"),
        description: this._tl("funny_english.description"),
        defaultText: this._t("funny_english.default"),
        reach: this._tl("funny_english.reach"),
        active: true,
        valueText: String(p.funnyEnglish),
        isDefault: follows("funnyEnglish"),
        held: held.has("funnyEnglish"),
        reset: () => this._follow(["funnyEnglish"], "reset"),
        control: html`${slider(
            p.funnyEnglish,
            FUNNY_LEVEL_MIN,
            FUNNY_LEVEL_MAX,
            this._t("funny_english.label"),
            (ev) =>
              this._change({
                funnyEnglish: (ev.target as HaSlider).value ?? 5,
              }),
            held.has("funnyEnglish")
          )}<span class="value">${p.funnyEnglish}</span>`,
      },
      {
        id: "funny_cantonese",
        group: "language",
        label: this._t("funny_cantonese.label"),
        description: this._tl("funny_cantonese.description"),
        defaultText: this._t("funny_cantonese.default"),
        reach: this._tl("funny_cantonese.reach"),
        active: true,
        valueText: String(p.funnyCantonese),
        isDefault: follows("funnyCantonese"),
        held: held.has("funnyCantonese"),
        reset: () => this._follow(["funnyCantonese"], "reset"),
        control: html`${slider(
            p.funnyCantonese,
            FUNNY_LEVEL_MIN,
            FUNNY_LEVEL_MAX,
            this._t("funny_cantonese.label"),
            (ev) =>
              this._change({
                funnyCantonese: (ev.target as HaSlider).value ?? 5,
              }),
            held.has("funnyCantonese")
          )}<span class="value">${p.funnyCantonese}</span>`,
      },
      {
        id: "dialog_emojis",
        group: "language",
        label: this._t("dialog_emojis.label"),
        description: this._tl("dialog_emojis.description"),
        defaultText: this._t("dialog_emojis.default"),
        reach: this._tl("dialog_emojis.reach"),
        active: true,
        valueText: this._onOff(p.dialogEmojis),
        isDefault: follows("dialogEmojis"),
        held: held.has("dialogEmojis"),
        reset: () => this._follow(["dialogEmojis"]),
        control: html`${toggle(
            p.dialogEmojis,
            this._t("dialog_emojis.label"),
            (ev) => this._change({ dialogEmojis: ev.target.checked }),
            held.has("dialogEmojis")
          )}
          <p class="sample success" role="status">
            ${p.dialogEmojis ? "🎉 " : ""}${this._t("dialog_emojis.sample")}
          </p>`,
      },
      {
        id: "dim_sum",
        group: "language",
        label: this._t("dim_sum.label"),
        description: this._tl("dim_sum.description"),
        defaultText: this._t("dim_sum.default"),
        reach: this._tl("dim_sum.reach"),
        active: true,
        valueText: this._onOff(true),
        // There is nothing to choose and nothing to reset: it is always on.
        isDefault: true,
        reset: () => undefined,
        control: html`${toggle(
            true,
            this._t("dim_sum.label"),
            this._dimSumSwitch
          )}<span class="silent" role="status"
            >${this._dimSumNote ? this._play("ui.dim_sum.troll") : ""}</span
          >`,
      },
      {
        id: "one_thing",
        group: "modes",
        label: this._t("one_thing.label"),
        description: this._tl("one_thing.description"),
        defaultText: this._t("one_thing.default"),
        reach: this._tl("one_thing.reach"),
        active: true,
        valueText: this._onOff(p.oneThingAtATime),
        isDefault: follows("oneThingAtATime"),
        held: held.has("oneThingAtATime"),
        reset: () => this._follow(["oneThingAtATime"]),
        control: toggle(
          p.oneThingAtATime,
          this._t("one_thing.label"),
          (ev) => this._change({ oneThingAtATime: ev.target.checked }),
          held.has("oneThingAtATime")
        ),
      },
      {
        id: "school_mode",
        group: "modes",
        label: this._t("school_mode.label"),
        description: this._tl("school_mode.description"),
        defaultText: this._t("school_mode.default"),
        reach: this._tl("school_mode.reach"),
        active: true,
        valueText: this._onOff(p.schoolMode),
        // While the mode is on it can only be changed with the PIN.
        isDefault: p.schoolMode || follows("schoolName", "schoolRules"),
        reset: () => this._follow(["schoolName", "schoolRules"]),
        control: this._renderSchool(p, schoolName),
      },
      {
        id: "sound_effects",
        group: "sound",
        label: this._t("sound_effects.label"),
        description: this._tl("sound_effects.description"),
        defaultText: this._t("sound_effects.default"),
        reach: this._tl("sound_effects.reach"),
        active: true,
        valueText: this._onOff(p.soundEffects),
        isDefault: follows("soundEffects"),
        held: held.has("soundEffects"),
        reset: () => this._follow(["soundEffects"], "reset"),
        control: html`${toggle(
            p.soundEffects,
            this._t("sound_effects.label"),
            (ev) =>
              this._change(
                { soundEffects: ev.target.checked },
                ev.target.checked ? "toggle-on" : undefined
              ),
            held.has("soundEffects")
          )}
          <ha-button appearance="plain" size="small" @click=${this._playSample}
            >${this._t("sound_effects.try")}</ha-button
          >
          ${
            silence
              ? html`<span class="silent" role="status"
                  >${this._t(`sound_effects.silent.${silence}`)}</span
                >`
              : nothing
          }`,
      },
      {
        id: "quiet_hours",
        group: "sound",
        label: this._t("quiet_hours.label"),
        description: this._tl("quiet_hours.description"),
        defaultText: this._t("quiet_hours.default"),
        reach: this._tl("quiet_hours.reach"),
        active: true,
        valueText: p.quietHours
          ? this._t("quiet_hours.value", {
              from: p.quietFrom,
              to: p.quietTo,
            })
          : this._onOff(false),
        isDefault: follows("quietHours", "quietFrom", "quietTo", "quietDays"),
        reset: () =>
          this._follow(["quietHours", "quietFrom", "quietTo", "quietDays"]),
        control: this._renderQuietHours(p),
      },
      {
        id: "sound_volume",
        group: "sound",
        label: this._t("sound_volume.label"),
        description: this._tl("sound_volume.description"),
        defaultText: this._t("sound_volume.default"),
        reach: this._tl("sound_volume.reach"),
        active: true,
        valueText: String(p.soundVolume),
        isDefault: follows("soundVolume"),
        reset: () => this._follow(["soundVolume"], "reset"),
        control: slider(
          p.soundVolume,
          VOLUME_MIN,
          VOLUME_MAX,
          this._t("sound_volume.label"),
          (ev) =>
            this._change(
              { soundVolume: (ev.target as HaSlider).value ?? d.soundVolume },
              "sample"
            ),
          !p.soundEffects
        ),
      },
      {
        id: "reduce_motion",
        group: "attention",
        label: this._t("reduce_motion.label"),
        description: this._tl("reduce_motion.description"),
        defaultText: this._t("reduce_motion.default"),
        reach: this._tl("reduce_motion.reach"),
        active: true,
        valueText: this._onOff(this._reduceMotion),
        isDefault: !this._reduceMotion,
        reset: () => this._setReduceMotion(false),
        control: toggle(
          this._reduceMotion,
          this._t("reduce_motion.label"),
          (ev) => this._setReduceMotion(ev.target.checked)
        ),
      },
      {
        id: "confirmation_drama",
        group: "attention",
        label: this._t("confirmation_drama.label"),
        description: this._tl("confirmation_drama.description"),
        defaultText: this._t("confirmation_drama.default"),
        reach: this._tl("confirmation_drama.reach"),
        active: true,
        valueText: this._t(`confirmation_drama.${p.confirmationDrama}`),
        isDefault: follows("confirmationDrama"),
        reset: () => this._follow(["confirmationDrama"]),
        control: html`<ha-button-toggle-group
          .buttons=${CONFIRMATION_DRAMA_LEVELS.map((value) => ({
            value,
            label: this._t(`confirmation_drama.${value}`),
          }))}
          .active=${p.confirmationDrama}
          @value-changed=${this._dramaChanged}
        ></ha-button-toggle-group>`,
      },
      {
        id: "list_density",
        group: "attention",
        label: this._t("list_density.label"),
        description: this._tl("list_density.description"),
        defaultText: this._t("list_density.default"),
        reach: this._tl("list_density.reach"),
        active: true,
        valueText: this._t(`list_density.${p.listDensity}`),
        isDefault: follows("listDensity"),
        reset: () => this._follow(["listDensity"]),
        control: html`<div class="density">
          <ha-button-toggle-group
            .buttons=${LIST_DENSITIES.map((value) => ({
              value,
              label: this._t(`list_density.${value}`),
            }))}
            .active=${p.listDensity}
            @value-changed=${this._densityChanged}
          ></ha-button-toggle-group>
          <div
            class="density-preview"
            style=${styleMap(LIST_DENSITY_VARIABLES[p.listDensity])}
            aria-hidden="true"
          >
            ${[1, 2, 3].map(
              () =>
                html`<div class="density-row">
                  <span class="density-icon"></span>
                  <span class="density-text">
                    <span class="density-name"
                      >${this._t("list_density.preview_name")}</span
                    >
                    <span class="density-secondary"
                      >${this._t("list_density.preview_secondary")}</span
                    >
                  </span>
                </div>`
            )}
          </div>
        </div>`,
      },
      {
        id: "surface_style",
        group: "attention",
        label: this._t("surface_style.label"),
        description: this._tl("surface_style.description"),
        defaultText: this._t("surface_style.default"),
        reach: this._tl("surface_style.reach"),
        active: true,
        valueText: this._t(`surface_style.${p.surfaceStyle}`),
        isDefault: follows("surfaceStyle"),
        reset: () => this._follow(["surfaceStyle"]),
        control: html`<div class="density">
          <ha-button-toggle-group
            .buttons=${SURFACE_STYLES.map((value) => ({
              value,
              label: this._t(`surface_style.${value}`),
            }))}
            .active=${p.surfaceStyle}
            @value-changed=${this._surfaceChanged}
          ></ha-button-toggle-group>
          <div class="surface-preview" aria-hidden="true">
            <span class="surface-blob"></span>
            <span class="surface-blob second"></span>
            <div
              class="surface-card"
              style=${styleMap(this._surfacePreviewStyle(p.surfaceStyle))}
            >
              <span class="density-icon"></span>
              <span class="density-text">
                <span class="density-name"
                  >${this._t("list_density.preview_name")}</span
                >
                <span class="density-secondary"
                  >${this._t("list_density.preview_secondary")}</span
                >
              </span>
            </div>
          </div>
        </div>`,
      },
      {
        id: "low_stimulation",
        group: "attention",
        label: this._t("low_stimulation.label"),
        description: this._tl("low_stimulation.description"),
        defaultText: this._t("low_stimulation.default"),
        reach: this._tl("low_stimulation.reach"),
        active: true,
        valueText: this._onOff(p.lowStimulation),
        isDefault: follows("lowStimulation"),
        held: held.has("lowStimulation"),
        reset: () => this._follow(["lowStimulation"]),
        control: toggle(
          p.lowStimulation,
          this._t("low_stimulation.label"),
          (ev) => this._change({ lowStimulation: ev.target.checked }),
          held.has("lowStimulation")
        ),
      },
      {
        id: "focus_spotlight",
        group: "attention",
        label: this._t("focus_spotlight.label"),
        description: this._tl("focus_spotlight.description"),
        defaultText: this._t("focus_spotlight.default"),
        reach: this._tl("focus_spotlight.reach"),
        active: true,
        valueText: this._onOff(p.focusSpotlight),
        isDefault: follows("focusSpotlight"),
        reset: () => this._follow(["focusSpotlight"]),
        control: toggle(
          p.focusSpotlight,
          this._t("focus_spotlight.label"),
          (ev) => this._change({ focusSpotlight: ev.target.checked })
        ),
      },
      {
        id: "time_awareness",
        group: "attention",
        label: this._t("time_awareness.label"),
        description: this._tl("time_awareness.description"),
        defaultText: this._t("time_awareness.default"),
        reach: this._tl("time_awareness.reach"),
        active: true,
        valueText: this._onOff(p.timeAwareness),
        isDefault: follows("timeAwareness"),
        reset: () => this._follow(["timeAwareness"]),
        control: toggle(
          p.timeAwareness,
          this._t("time_awareness.label"),
          (ev) => this._change({ timeAwareness: ev.target.checked })
        ),
      },
      {
        id: "momentum",
        group: "attention",
        label: this._t("momentum.label"),
        description: this._tl("momentum.description"),
        defaultText: this._t("momentum.default"),
        reach: this._tl("momentum.reach"),
        active: true,
        valueText: this._onOff(p.momentum),
        isDefault: follows("momentum"),
        reset: () => this._follow(["momentum"]),
        control: toggle(p.momentum, this._t("momentum.label"), (ev) =>
          this._change({ momentum: ev.target.checked })
        ),
      },
      {
        id: "away_digest",
        group: "attention",
        label: this._t("away_digest.label"),
        description: this._tl("away_digest.description"),
        defaultText: this._t("away_digest.default"),
        reach: this._tl("away_digest.reach"),
        active: true,
        valueText: this._onOff(p.awayDigest),
        isDefault: follows("awayDigest"),
        reset: () => this._follow(["awayDigest"]),
        control: toggle(p.awayDigest, this._t("away_digest.label"), (ev) =>
          this._change({ awayDigest: ev.target.checked })
        ),
      },
      {
        id: "away_digest_gap",
        group: "attention",
        label: this._t("away_digest_gap.label"),
        description: this._tl("away_digest_gap.description"),
        defaultText: this._t("away_digest_gap.default"),
        reach: this._tl("away_digest_gap.reach"),
        active: p.awayDigest,
        valueText: this._t("away_digest_gap.value", {
          count: p.awayDigestGapHours,
        }),
        isDefault: follows("awayDigestGapHours"),
        reset: () => this._follow(["awayDigestGapHours"]),
        control: slider(
          p.awayDigestGapHours,
          AWAY_GAP_MIN_HOURS,
          AWAY_GAP_MAX_HOURS,
          this._t("away_digest_gap.label"),
          (ev) =>
            this._change({
              awayDigestGapHours:
                (ev.target as HaSlider).value ?? d.awayDigestGapHours,
            }),
          !p.awayDigest
        ),
      },
      {
        id: "narrator_enabled",
        group: "narrator",
        label: this._t("narrator_enabled.label"),
        description: this._tl("narrator_enabled.description"),
        defaultText: this._t("narrator_enabled.default"),
        reach: this._tl("narrator_enabled.reach"),
        active: speechAvailable(),
        valueText: this._onOff(p.narratorEnabled),
        isDefault: follows("narratorEnabled"),
        reset: () => this._follow(["narratorEnabled"]),
        control: html`${toggle(
          p.narratorEnabled,
          this._t("narrator_enabled.label"),
          (ev) => this._change({ narratorEnabled: ev.target.checked })
        )}
        ${
          speechAvailable()
            ? nothing
            : html`<span class="silent" role="status"
                >${this._t("narrator_enabled.unavailable")}</span
              >`
        }
        ${
          narrationSilence
            ? html`<span class="silent" role="status"
                >${this._t(`narrator_enabled.silent.${narrationSilence}`)}</span
              >`
            : nothing
        }`,
      },
      {
        id: "narrator_speak_in",
        group: "narrator",
        label: this._t("narrator_speak_in.label"),
        description: this._tl("narrator_speak_in.description"),
        defaultText: this._t("narrator_speak_in.default"),
        reach: this._tl("narrator_speak_in.reach"),
        active: true,
        valueText: this._t(`narrator_speak_in.${p.narratorSpeakIn}`),
        isDefault: follows("narratorSpeakIn"),
        reset: () => this._follow(["narratorSpeakIn"]),
        control: html`<ha-button-toggle-group
          .buttons=${NARRATOR_SPEAK_IN.map((value) => ({
            value,
            label: this._t(`narrator_speak_in.${value}`),
          }))}
          .active=${p.narratorSpeakIn}
          @value-changed=${this._speakInChanged}
        ></ha-button-toggle-group>`,
      },
      {
        id: "narrator_voice_english",
        group: "narrator",
        label: this._t("narrator_voice_english.label"),
        description: this._tl("narrator_voice_english.description"),
        defaultText: this._t("narrator_voice_english.default"),
        reach: this._tl("narrator_voice_english.reach"),
        active: true,
        valueText: this._voiceLabel(p.narratorVoiceEnglish),
        isDefault: follows("narratorVoiceEnglish"),
        reset: () => this._follow(["narratorVoiceEnglish"]),
        control: this._renderVoicePicker("en", p.narratorVoiceEnglish),
      },
      {
        id: "narrator_voice_cantonese",
        group: "narrator",
        label: this._t("narrator_voice_cantonese.label"),
        description: this._tl("narrator_voice_cantonese.description"),
        defaultText: this._t("narrator_voice_cantonese.default"),
        reach: this._tl("narrator_voice_cantonese.reach"),
        active: true,
        valueText: this._voiceLabel(p.narratorVoiceCantonese),
        isDefault: follows("narratorVoiceCantonese"),
        reset: () => this._follow(["narratorVoiceCantonese"]),
        control: this._renderVoicePicker("yue", p.narratorVoiceCantonese),
      },
      {
        id: "narrator_rate",
        group: "narrator",
        label: this._t("narrator_rate.label"),
        description: this._tl("narrator_rate.description"),
        defaultText: this._t("narrator_rate.default"),
        reach: this._tl("narrator_rate.reach"),
        active: true,
        valueText: `${p.narratorRate}x`,
        isDefault: follows("narratorRate"),
        reset: () => this._follow(["narratorRate"]),
        control: html`<ha-slider
            labeled
            .min=${NARRATOR_RATE_MIN}
            .max=${NARRATOR_RATE_MAX}
            .step=${0.1}
            .value=${p.narratorRate}
            aria-label=${this._t("narrator_rate.label")}
            @change=${this._rateChanged}
          ></ha-slider
          ><span class="value">${p.narratorRate}x</span>`,
      },
      {
        id: "narrator_pitch",
        group: "narrator",
        label: this._t("narrator_pitch.label"),
        description: this._tl("narrator_pitch.description"),
        defaultText: this._t("narrator_pitch.default"),
        reach: this._tl("narrator_pitch.reach"),
        active: true,
        valueText: String(p.narratorPitch),
        isDefault: follows("narratorPitch"),
        reset: () => this._follow(["narratorPitch"]),
        control: html`<ha-slider
            labeled
            .min=${NARRATOR_PITCH_MIN}
            .max=${NARRATOR_PITCH_MAX}
            .step=${0.1}
            .value=${p.narratorPitch}
            aria-label=${this._t("narrator_pitch.label")}
            @change=${this._pitchChanged}
          ></ha-slider
          ><span class="value">${p.narratorPitch}</span>`,
      },
      {
        id: "narrator_sample",
        group: "narrator",
        label: this._t("narrator_sample.label"),
        description: this._tl("narrator_sample.description"),
        defaultText: this._t("narrator_sample.default"),
        reach: this._tl("narrator_sample.reach"),
        active: speechAvailable(),
        valueText: this._t("narrator_sample.label"),
        isDefault: true,
        reset: () => undefined,
        control: html`<ha-button
            appearance="plain"
            size="small"
            .disabled=${!speechAvailable()}
            @click=${this._hearSample}
            >${this._t("narrator_sample.label")}</ha-button
          >
          ${
            this._sampleFailed
              ? html`<span class="silent" role="status"
                  >${this._t("narrator_sample.failed")}</span
                >`
              : nothing
          }`,
      },
    ];
  }

  private _motionText(key: string): string {
    return this.hass.localize(`ui.panel.config.motion_editor.${key}` as any);
  }

  private _openMotion() {
    navigate("/config/personal-motion");
  }

  /** The pages for the sidebar and for links, each a link to its own page. */
  private _linkRows(matches: (...values: string[]) => boolean) {
    const text = (block: string, key: string) =>
      this.hass.localize(`${block}.${key}` as any) as string;
    return [
      {
        page: "sidebar_defaults",
        block: "ui.panel.config.sidebar_defaults",
        path: "/config/personal-sidebar",
      },
      {
        page: "links_quick_bar",
        block: "ui.panel.config.links_quick_bar",
        path: "/config/personal-links",
      },
      {
        page: "dark_check",
        block: "ui.dark_check",
        path: undefined as string | undefined,
      },
    ]
      .map((row) => ({
        ...row,
        title: text(row.block, "link_title"),
        note: text(row.block, "link_note"),
      }))
      .filter((row) => matches(row.title, row.note));
  }

  private _openLinkRow(ev: Event) {
    const { path } = (ev.currentTarget as HTMLElement).dataset;
    if (path) {
      navigate(path);
    } else {
      showDarkCheckDialog(this);
    }
  }

  private _renderLinkRows(matches: (...values: string[]) => boolean) {
    return this._linkRows(matches).map(
      (row) =>
        html`<div
          id=${`group-${row.page}`}
          class=${this._hit(`group-${row.page}`)}
        >
          <button
            type="button"
            class="motion-link"
            data-path=${row.path ?? ""}
            @click=${this._openLinkRow}
          >
            <span class="text">
              <span class="title">${row.title}</span>
              <span class="note">${row.note}</span>
            </span>
            <ha-svg-icon .path=${mdiChevronRight}></ha-svg-icon>
          </button>
        </div>`
    );
  }

  protected willUpdate() {
    this._scheduleNow = currentScheduleEvaluation(
      schoolHeldFields(this._prefs)
    );
    this._findMatches();
  }

  /**
   * Lists what the search matches. The page is not filtered: the person stays
   * where they are, and the matches are marked and stepped through.
   */
  private _findMatches(): void {
    if (!this._searchOpen || this._filter.trim() === "") {
      this._matchIds = [];
      this._matchPlaces = "";
      return;
    }
    const matches = searchMatcher(this._filter);
    const all = this._rows();
    const ids: string[] = [];
    const counts = new Map<string, number>();
    const add = (id: string, place: string) => {
      ids.push(id);
      counts.set(place, (counts.get(place) ?? 0) + 1);
    };
    GROUPS.forEach((group) =>
      all
        .filter(
          (row) =>
            row.group === group &&
            // Only text the row shows: the help popover text is not read, so a
            // row is never reported for a word the person cannot see on it.
            matches(row.label, row.description)
        )
        .forEach((row) => add(row.id, this._t(`group.${group}.title`)))
    );
    if (matches(this._t("schedules.title"), this._t("schedules.note"))) {
      add("group-schedules", this._t("schedules.title"));
    }
    if (
      this.hass.user?.is_admin &&
      matches(this._t("shared.title"), this._t("shared.note"))
    ) {
      add("group-shared", this._t("shared.title"));
    }
    if (
      matches(this._motionText("link_title"), this._motionText("link_note"))
    ) {
      add("group-motion", this._motionText("link_title"));
    }
    this._linkRows(matches).forEach((row) =>
      add(`group-${row.page}`, row.title)
    );
    this._matchIds = ids;
    this._matchPlaces = [...counts]
      .map(([place, count]) => `${place} ${count}`)
      .join(" · ");
  }

  /** The class of a row or card that the search marks. */
  private _hit(id: string): string {
    if (!this._matchIds.includes(id)) {
      return "";
    }
    return this._matchIds[this._matchIndex] === id
      ? "search-hit search-current"
      : "search-hit";
  }

  private async _searchInput(ev: CustomEvent<{ value: string }>) {
    this._filter = ev.detail.value;
    this._matchIndex = 0;
    this._findMatches();
    // Go to the match nearest to where the person is reading.
    const middle = window.innerHeight / 2;
    let best = 0;
    let bestDistance = Infinity;
    this._matchIds.forEach((id, index) => {
      const rect = this.shadowRoot?.getElementById(id)?.getBoundingClientRect();
      if (rect) {
        const distance = Math.abs(rect.top + rect.height / 2 - middle);
        if (distance < bestDistance) {
          best = index;
          bestDistance = distance;
        }
      }
    });
    this._matchIndex = best;
    await this._showCurrentMatch();
  }

  private _searchStep(ev: CustomEvent<{ direction: 1 | -1 }>): void {
    const total = this._matchIds.length;
    if (!total) {
      return;
    }
    this._matchIndex = (this._matchIndex + ev.detail.direction + total) % total;
    this._showCurrentMatch();
  }

  private async _showCurrentMatch(): Promise<void> {
    await this.updateComplete;
    const id = this._matchIds[this._matchIndex];
    if (!id) {
      return;
    }
    this.shadowRoot?.getElementById(id)?.scrollIntoView({
      behavior: this._scrollBehavior(),
      block: "center",
    });
  }

  private _searchOpened(): void {
    this._searchOpen = true;
  }

  private _searchClosed(): void {
    // The words stay; the marks go.
    this._searchOpen = false;
  }

  protected render(): TemplateResult {
    const matches = () => true;
    const rows = this._rows();
    const total = this._matchIds.length;
    const groups = GROUPS.filter((group) =>
      rows.some((row) => row.group === group)
    );
    const showSchedules = true;
    const showShared = !!this.hass.user?.is_admin;
    const showMotion = true;
    return html`
      <hass-subpage
        back-path="/config"
        .hass=${this.hass}
        .narrow=${this.narrow}
        .header=${this._t("caption")}
        searchable
        search-steps
        .searchLabel=${this._t("search")}
        .searchValue=${this._filter}
        .searchSamples=${rows.map((row) => row.label)}
        .searchTotal=${total}
        .searchCountText=${
          total
            ? searchCountText(this.hass.localize, {
                current: this._matchIndex + 1,
                total,
              })
            : undefined
        }
        .searchWhere=${searchWhereText(this.hass.localize, this._matchPlaces)}
        @top-bar-search-open=${this._searchOpened}
        @top-bar-search-close=${this._searchClosed}
        @top-bar-search-input=${this._searchInput}
        @top-bar-search-step=${this._searchStep}
      >
        <ha-dropdown slot="toolbar-icon" @wa-select=${this._handleMenu}>
          <ha-icon-button
            slot="trigger"
            .label=${this._t("more")}
            .path=${mdiDotsVertical}
          ></ha-icon-button>
          <ha-dropdown-item value="reset_all"
            >${this._t("reset_all")}</ha-dropdown-item
          >
        </ha-dropdown>
        <div class=${classMap({ content: true, narrow: this.narrow })}>
          <p class="intro">${this._bl("intro")}</p>
          <ha-settings-sync-status
            .localize=${this.hass.localize}
          ></ha-settings-sync-status>
          ${this._renderOverview(rows)}
          <div class="layout">
            <div class="pin">
              ${
                groups.length || showSchedules || showShared
                  ? html`<nav
                      class="groups"
                      aria-label=${this._t("groups_label")}
                    >
                      ${groups.map(
                        (group) =>
                          html`<button
                            type="button"
                            class="group-link"
                            data-group=${group}
                            aria-current=${
                              this._currentGroup === group ? "true" : nothing
                            }
                            @click=${this._scrollToGroup}
                          >
                            ${this._t(
                              `group.${group}.${this.narrow ? "chip" : "title"}`
                            )}
                          </button>`
                      )}
                      ${
                        showSchedules
                          ? html`<button
                              type="button"
                              class="group-link"
                              data-group="schedules"
                              aria-current=${
                                this._currentGroup === "schedules"
                                  ? "true"
                                  : nothing
                              }
                              @click=${this._scrollToGroup}
                            >
                              ${this._t("schedules.title")}
                            </button>`
                          : nothing
                      }
                      ${
                        showShared
                          ? html`<button
                              type="button"
                              class="group-link"
                              data-group="shared"
                              aria-current=${
                                this._currentGroup === "shared"
                                  ? "true"
                                  : nothing
                              }
                              @click=${this._scrollToGroup}
                            >
                              ${this._t("shared.title")}
                            </button>`
                          : nothing
                      }
                    </nav>`
                  : nothing
              }
              ${this._renderPreview()}
            </div>
            <div class="groups-list">
              ${
                rows.length ||
                showSchedules ||
                showShared ||
                showMotion ||
                this._linkRows(matches).length
                  ? html`${GROUPS.map((group) => this._renderGroup(group, rows))}
                    ${
                      showSchedules
                        ? html`<div
                            id="group-schedules"
                            class=${this._hit("group-schedules")}
                          >
                            <ha-personal-schedules
                              .hass=${this.hass}
                              .narrow=${this.narrow}
                              .prefs=${this._prefs}
                            ></ha-personal-schedules>
                          </div>`
                        : nothing
                    }
                    ${
                      showShared
                        ? html`<div
                            id="group-shared"
                            class=${this._hit("group-shared")}
                          >
                            <ha-personal-shared-defaults
                              .hass=${this.hass}
                            ></ha-personal-shared-defaults>
                          </div>`
                        : nothing
                    }
                    ${
                      showMotion
                        ? html`<div
                            id="group-motion"
                            class=${this._hit("group-motion")}
                          >
                            <button
                              type="button"
                              class="motion-link"
                              @click=${this._openMotion}
                            >
                              <span class="text">
                                <span class="title"
                                  >${this._motionText("link_title")}</span
                                >
                                <span class="note"
                                  >${this._motionText("link_note")}</span
                                >
                              </span>
                              <ha-svg-icon
                                .path=${mdiChevronRight}
                              ></ha-svg-icon>
                            </button>
                          </div>`
                        : nothing
                    }
                    ${this._renderLinkRows(matches)}`
                  : nothing
              }
            </div>
          </div>
        </div>
      </hass-subpage>
    `;
  }

  /** The main settings with their current value; each opens its row. */
  private _renderOverview(rows: Row[]): TemplateResult | symbol {
    const shown = rows.filter(
      (row) => row.id in ROW_FIELD || OVERVIEW_ONLY_ROWS.has(row.id)
    );
    if (!shown.length) {
      return nothing;
    }
    return html`
      <nav class="overview" aria-label=${this._t("overview_label")}>
        ${shown.map(
          (row) => html`
            <button
              type="button"
              class="overview-item"
              data-row=${row.id}
              aria-label=${this._t("overview_open", { name: row.label })}
              @click=${this._goToRow}
            >
              <span class="overview-label">${row.label}</span>
              <span class="overview-value">${row.valueText}</span>
              <ha-svg-icon
                class="overview-chevron"
                .path=${mdiChevronRight}
              ></ha-svg-icon>
            </button>
          `
        )}
      </nav>
    `;
  }

  private _goToRow = (ev: Event) => {
    const id = (ev.currentTarget as HTMLElement).dataset.row as string;
    const target = this.shadowRoot?.getElementById(id);
    target?.scrollIntoView({
      behavior: this._scrollBehavior(),
      block: "center",
    });
    target?.querySelector<HTMLElement>(".row-label, button, input")?.focus();
  };

  private _renderGroup(group: GroupId, rows: Row[]): TemplateResult | symbol {
    const inGroup = rows.filter((row) => row.group === group);
    if (!inGroup.length) {
      return nothing;
    }
    return html`
      <ha-card
        id=${`group-${group}`}
        .header=${this._t(`group.${group}.title`)}
      >
        <div class="card-content">
          <p class="group-note">${this._bl(`group.${group}.note`)}</p>
          ${
            group === "language"
              ? html`<p class="group-note">${this._bl("playfulness_note")}</p>`
              : nothing
          }
          <div class=${`rows rows-${group}`}>
            ${inGroup.map((row) => this._renderRow(row))}
          </div>
          ${
            group === "modes"
              ? html`<div class="info" role="note">
                  <p>${this._bl("no_praise")}</p>
                  <p>${this._bl("honest_note")}</p>
                </div>`
              : nothing
          }
        </div>
      </ha-card>
    `;
  }

  /** A value of a setting as words. */
  private _fieldValueText(field: string, value: unknown): string {
    if (field === "languageMode") {
      return this._t(`language_mode.${value}`);
    }
    return typeof value === "boolean" ? this._onOff(value) : String(value);
  }

  /** The default the instance supplies for this row, if it gives one. */
  private _sharedDefault(
    row: Row
  ): { field: string; value: unknown } | undefined {
    const field = ROW_FIELD[row.id];
    const shared = getSharedDefaults() as Record<string, unknown>;
    return field && shared[field] !== undefined
      ? { field, value: shared[field] }
      : undefined;
  }

  /** True while a setting has no choice of its own and follows the shared default. */
  private _followsShared(row: Row): boolean {
    const shared = this._sharedDefault(row);
    return (
      !!shared &&
      JSON.stringify(this._prefs[shared.field as keyof PersonalPreferences]) ===
        JSON.stringify(shared.value)
    );
  }

  /** What a schedule sets for this row right now, if one does. */
  private _scheduledValue(row: Row): unknown {
    const field = ROW_FIELD[row.id];
    return field
      ? (this._scheduleNow?.overlay as Record<string, unknown> | undefined)?.[
          field
        ]
      : undefined;
  }

  /** The default as words: the shared default where there is one. */
  private _defaultTextOf(row: Row): string {
    const shared = this._sharedDefault(row);
    return shared
      ? this._t("shared_default", {
          value: this._fieldValueText(shared.field, shared.value),
        })
      : row.defaultText;
  }

  /** What holds the value right now, for the information panel. */
  private _holdingText(row: Row): string {
    const lines: string[] = [];
    if (row.held) {
      lines.push(this._t("school_mode.held", { name: this._prefs.schoolName }));
    }
    const scheduled = this._scheduledValue(row);
    if (scheduled !== undefined) {
      lines.push(
        this._t("schedules.holding_scheduled", {
          value: this._fieldValueText(ROW_FIELD[row.id], scheduled),
        })
      );
    }
    if (this._followsShared(row)) {
      lines.push(this._t("shared_using"));
    }
    return lines.join("\n");
  }

  /** Says where Reset goes back to: the shared default where there is one. */
  private _resetText(row: Row): string {
    return this._t(this._sharedDefault(row) ? "reset_shared" : "reset");
  }

  private _infoLabels() {
    return {
      // The info button fills in {name} itself, so the placeholder is passed through unchanged.
      button: this._t("info.button", { name: "{name}" }),
      close: this._t("info.close"),
      what: this._t("info.what"),
      defaultValue: this._t("info.default"),
      reach: this._t("info.reach"),
      holding: this._t("info.holding"),
      holdingNothing: this._t("info.holding_nothing"),
      openHelp: this._t("info.open_help"),
    };
  }

  private _renderRow(row: Row): TemplateResult {
    const open = this._open.has(row.id);
    const scheduled = this._scheduledValue(row);
    const field = ROW_FIELD[row.id];
    return html`
      <div class=${`row ${this._hit(row.id)}`} id=${row.id}>
        <div class="row-main">
          <div class="row-title">
            <button
              type="button"
              class="row-label"
              aria-expanded=${open ? "true" : "false"}
              aria-controls=${`${row.id}-details`}
              aria-label=${this._t("row_details", { name: row.label })}
              data-row=${row.id}
              @click=${this._toggleRow}
            >
              ${row.label}
            </button>
            <ha-setting-info
              .hass=${this.hass}
              .label=${row.label}
              .description=${this._tl(`${row.id}.description`)}
              .defaultText=${this._defaultTextOf(row)}
              .reach=${this._tl(`${row.id}.reach`)}
              .holding=${this._holdingText(row)}
              .labels=${this._infoLabels()}
            ></ha-setting-info>
          </div>
          <div class="row-control">${row.control}</div>
        </div>
        <span class="row-description">
          ${this._bl(`${row.id}.description`)}
        </span>
        ${
          row.held
            ? html`<span class="silent" role="status"
                >${this._t("school_mode.held", {
                  name: this._prefs.schoolName,
                })}</span
              >`
            : nothing
        }
        ${
          scheduled !== undefined
            ? html`<span class="silent" role="status"
                >${this._t("schedules.row_scheduled", {
                  value: this._fieldValueText(field, scheduled),
                  own: this._fieldValueText(
                    field,
                    this._prefs[field as keyof PersonalPreferences]
                  ),
                })}</span
              >`
            : nothing
        }
        ${
          this._followsShared(row)
            ? html`<span class="silent" role="status"
                >${this._t("shared_using")}</span
              >`
            : nothing
        }
        ${
          open
            ? html`<div class="row-details" id=${`${row.id}-details`}>
                <span class=${classMap({ reach: true, inactive: !row.active })}
                  >${this._bl(`${row.id}.reach`)}</span
                >
                <span class="row-default"
                  >${this._t("default_prefix")}
                  ${this._defaultTextOf(row)}</span
                >
                <ha-button
                  class="row-reset"
                  appearance="plain"
                  size="small"
                  .disabled=${row.isDefault}
                  aria-label=${`${this._resetText(row)}: ${row.label}`}
                  @click=${row.reset}
                  >${this._resetText(row)}</ha-button
                >
              </div>`
            : nothing
        }
      </div>
    `;
  }

  private _renderPreview(): TemplateResult {
    const eff = effectivePreferences(this._prefs);
    const mode = this._lang.mode;
    const loc = this.hass.localize;
    const base = "ui.panel.config.personal.preview.dialog";
    const statusKey = "ui.panel.config.personal.preview.status";
    const modeName = textParts(
      loc,
      `ui.panel.config.personal.language_mode.${mode}`
    );
    const levels = { english: eff.funnyEnglish, cantonese: eff.funnyCantonese };
    const statusValues = {
      english: levels.english,
      cantonese: levels.cantonese,
    };
    const statusYue = yueString(statusKey);
    const status = {
      english: loc(statusKey, { ...statusValues, mode: modeName.english }),
      cantonese:
        statusYue === undefined
          ? undefined
          : fillPlaceholders(statusYue, {
              ...statusValues,
              mode: modeName.cantonese ?? modeName.english,
            }),
    };
    const bodyParts = playfulParts(
      loc,
      "ui.personal_prefs.playful.restart_demo.body",
      levels
    );
    return html`
      <ha-card class="preview-card" .header=${this._t("preview.title")}>
        <div class="card-content">
          <span class="preview-only">${this._t("preview_only")}</span>
          <p class="group-note preview-status" role="status">
            ${renderBilingual(status, mode, " · ")}
          </p>
          <div class="sample-dialog">
            ${
              eff.dialogEmojis
                ? html`<span class="sample-emoji" aria-hidden="true">😴</span>`
                : nothing
            }
            <p class="sample-title">
              ${renderBilingual(textParts(loc, `${base}.title`), mode, "\n")}
            </p>
            <p class="sample-body">${renderBilingual(bodyParts, mode, "\n")}</p>
            <div class="sample-actions" aria-hidden="true">
              <span class="sample-button text"
                >${this._t("preview.dialog.not_now")}</span
              >
              <span class="sample-button filled"
                >${this._t("preview.dialog.restart")}</span
              >
            </div>
          </div>
          <p class="group-note">${this._bl("preview.dialog.caption")}</p>
          <p class="group-note">${this._t("preview.note")}</p>
        </div>
      </ha-card>
    `;
  }

  /** Language mode as three cards, each with a short line under its name. */
  private _renderModeCards(
    p: PersonalPreferences,
    held: boolean
  ): TemplateResult {
    const loc = this.hass.localize;
    // The Cantonese card is always named in Cantonese. The other two follow
    // the language mode, so they read in Cantonese when Cantonese is chosen.
    const title = (mode: LanguageMode) =>
      mode === "cantonese"
        ? loc("ui.panel.config.personal.language_mode.cantonese_native")
        : renderBilingual(
            textParts(
              loc,
              mode === "english"
                ? "ui.panel.config.personal.language_mode.english"
                : "ui.panel.config.personal.language_mode.bilingual"
            ),
            this._lang.mode,
            " · "
          );
    return html`<div
        class="mode-cards"
        role="group"
        aria-label=${this._t("language_mode.label")}
      >
        ${LANGUAGE_MODES.map((mode) => {
          const selected = p.languageMode === mode;
          return html`<button
            type="button"
            class=${classMap({ "mode-card": true, selected })}
            aria-pressed=${selected ? "true" : "false"}
            ?disabled=${held}
            data-mode=${mode}
            @click=${this._modeCardClicked}
          >
            <span
              class="mode-card-title"
              lang=${mode === "cantonese" ? "yue-Hant-HK" : "en"}
              >${title(mode)}</span
            >
            <span class="mode-card-sub"
              >${this._t(`language_mode.sub.${mode}`)}</span
            >
            ${
              selected
                ? html`<ha-svg-icon
                    class="mode-card-check"
                    .path=${mdiCheckCircle}
                  ></ha-svg-icon>`
                : nothing
            }
          </button>`;
        })}
      </div>
      <div
        class="sample"
        role="status"
        aria-label=${this._t("language_mode.sample_label")}
      >
        <p>${this._tl("language_mode.sample")}</p>
        <p>${this._tl("language_mode.sample_playful")}</p>
      </div>`;
  }

  private _modeCardClicked = (ev: Event) => {
    const mode = (ev.currentTarget as HTMLElement).dataset.mode as LanguageMode;
    if (mode !== this._prefs.languageMode) {
      this._change({ languageMode: mode });
    }
  };

  /** The School mode switch, its name and the rules it applies. */
  private _renderSchool(p: PersonalPreferences, name: string): TemplateResult {
    return html`<ha-switch
        .checked=${p.schoolMode}
        aria-label=${this._t("school_mode.label")}
        @change=${this._schoolSwitch}
      ></ha-switch>
      <span class="silent" role="status"
        >${this._t(p.schoolMode ? "school_mode.status_on" : "school_mode.status_off")}</span
      >
      <div class="school">
        <ha-input
          class="school-name"
          appearance="outlined"
          type="text"
          .label=${this._t("school_mode.name_label")}
          .maxlength=${SCHOOL_NAME_MAX}
          .value=${name}
          .disabled=${p.schoolMode}
          @change=${this._schoolName}
        ></ha-input>
        <fieldset class="school-rules" ?disabled=${p.schoolMode}>
          <legend>${this._t("school_mode.rules_title")}</legend>
          ${SCHOOL_RULES.map(
            (rule) =>
              html`<ha-checkbox
                class="rule"
                .checked=${p.schoolRules.includes(rule)}
                .disabled=${p.schoolMode}
                data-rule=${rule}
                @change=${this._schoolRule}
                >${this._t(`school_mode.rules.${rule}`)}</ha-checkbox
              >`
          )}
        </fieldset>
        ${
          p.schoolMode
            ? html`<span class="silent"
                >${this._t("school_mode.locked_note")}</span
              >`
            : nothing
        }
      </div>`;
  }

  private _schoolName = (ev: Event) => {
    const input = ev.target as HaInput;
    this._change({ schoolName: input.value ?? "" });
    // Show what was kept when the typed name was empty.
    input.value = this._prefs.schoolName;
  };

  private _schoolRule = (ev: Event) => {
    const input = ev.target as HaCheckbox;
    const rule = input.dataset.rule as (typeof SCHOOL_RULES)[number];
    const rules = this._prefs.schoolRules;
    this._change({
      schoolRules: input.checked
        ? [...rules, rule]
        : rules.filter((item) => item !== rule),
    });
  };

  private _schoolSwitch = async (ev: HASSDomTargetEvent<HaSwitch>) => {
    const toggle = ev.target;
    const turningOn = toggle.checked;
    // The mode changes only once its PIN step is done, so the switch keeps
    // showing what is stored while the PIN is asked for.
    toggle.checked = this._prefs.schoolMode;
    if (turningOn) {
      await this._schoolTurnOn();
    } else {
      await this._schoolTurnOff();
    }
    // A cancelled or refused change puts the switch back to what is stored.
    toggle.checked = this._prefs.schoolMode;
  };

  private async _schoolTurnOn() {
    const name = this._prefs.schoolName;
    const pin = await showPromptDialog(this, {
      title: this._t("school_mode.pin_set_title", { name }),
      text: this._t("school_mode.pin_set_text"),
      inputLabel: this._t("school_mode.pin_label"),
      inputType: "password",
      confirmText: this._t("on"),
      emoji: "🎒",
    });
    if (pin === null) {
      return;
    }
    if (!PIN_PATTERN.test(pin)) {
      await showAlertDialog(this, {
        title: this._t("school_mode.label"),
        text: this._t("school_mode.pin_invalid", { name }),
      });
      return;
    }
    try {
      const record = await createLockRecord(
        {
          key: SCHOOL_LOCK_KEY,
          label: name,
          policy: "pin",
          duration: { kind: "session" },
          pin,
          onStart: false,
        },
        Date.now()
      );
      writeLocks(withLockRecord(readLocks(), record));
      if (!readLocks().records?.[SCHOOL_LOCK_KEY]) {
        throw new Error("not kept");
      }
    } catch (_err) {
      await showAlertDialog(this, {
        title: this._t("school_mode.label"),
        text: this._t("school_mode.pin_not_saved", { name }),
      });
      return;
    }
    this._change({ schoolMode: true });
    showToast(this, { message: this._t("school_mode.on_done", { name }) });
  }

  private async _schoolTurnOff() {
    const name = this._prefs.schoolName;
    if (readLocks().records?.[SCHOOL_LOCK_KEY]) {
      const pin = await showPromptDialog(this, {
        title: this._t("school_mode.pin_off_title", { name }),
        text: this._t("school_mode.pin_off_text"),
        inputLabel: this._t("school_mode.pin_label"),
        inputType: "password",
        confirmText: this._t("off"),
        emoji: "🎒",
      });
      if (pin === null) {
        return;
      }
      // The store is read again after the prompt, so attempt counts and waits
      // recorded meanwhile (for example in another tab) are the ones checked.
      const record = readLocks().records?.[SCHOOL_LOCK_KEY];
      if (record) {
        const result = await checkAll(record, { pin }, Date.now());
        // A wrong try is counted on the freshest store, so the next ones wait.
        writeLocks(withUpdatedRecord(readLocks(), result.record));
        if (result.outcome === "wait") {
          await showAlertDialog(this, {
            title: this._t("school_mode.label"),
            text: this._t("school_mode.pin_wait", {
              seconds: Math.ceil(result.waitMs / 1000),
            }),
          });
          return;
        }
        if (result.outcome === "wrong") {
          await showAlertDialog(this, {
            title: this._t("school_mode.label"),
            text: this._t("school_mode.pin_wrong", { name }),
          });
          return;
        }
      }
    }
    writeLocks(withLock(readLocks(), SCHOOL_LOCK_KEY, false));
    this._change({ schoolMode: false });
    showToast(this, { message: this._t("school_mode.off_done", { name }) });
  }

  private _renderVoicePicker(language: SpeechLanguage, chosen: string) {
    const voices = voicesFor(this._voices, language);
    const label = this._t(
      language === "yue"
        ? "narrator_voice_cantonese.label"
        : "narrator_voice_english.label"
    );
    if (!voices.length) {
      return html`<span class="silent" role="status"
        >${this._t(
          this._voices.length || this._voicesWaited
            ? "voice_none"
            : "voice_loading"
        )}</span
      >`;
    }
    const picked = voices.find((voice) => voice.voiceURI === chosen);
    const using = picked ?? voices[0];
    return html`<ha-select
        class="voice"
        aria-label=${label}
        data-language=${language}
        .value=${picked ? picked.voiceURI : VOICE_AUTO}
        .options=${[
          { value: VOICE_AUTO, label: this._t("voice_auto") },
          ...voices.map((voice) => ({
            value: voice.voiceURI,
            label: `${voice.name} (${voice.lang})`,
          })),
        ]}
        @selected=${this._voiceChanged}
      ></ha-select>
      <span class="silent"
        >${this._t("voice_using", { name: `${using.name} (${using.lang})` })}</span
      >`;
  }

  private _voiceChanged = (ev: HaSelectSelectEvent<string>) => {
    ev.stopPropagation();
    const select = ev.currentTarget as HaSelect;
    const value =
      ev.detail.value === VOICE_AUTO ? "" : String(ev.detail.value ?? "");
    this._change(
      select.dataset.language === "yue"
        ? { narratorVoiceCantonese: value }
        : { narratorVoiceEnglish: value }
    );
  };

  private _speakInChanged = (ev: CustomEvent<{ value: string }>) => {
    this._change({ narratorSpeakIn: ev.detail.value as NarratorSpeakIn });
  };

  private _dramaChanged = (ev: CustomEvent<{ value: string }>) => {
    this._change({
      confirmationDrama: normalizeConfirmationDrama(ev.detail.value),
    });
  };

  private _densityChanged = (ev: CustomEvent<{ value: string }>) => {
    this._change({ listDensity: normalizeListDensity(ev.detail.value) });
  };

  private _surfaceChanged = (ev: CustomEvent<{ value: string }>) => {
    this._change({ surfaceStyle: normalizeSurfaceStyle(ev.detail.value) });
  };

  /** The preview card drawn the way the chosen style draws every card. */
  private _surfacePreviewStyle(style: string): Record<string, string> {
    const choice = normalizeSurfaceStyle(style);
    if (choice === "solid") {
      return {
        background: "var(--card-background-color)",
        "backdrop-filter": "none",
      };
    }
    const blur = choice === "glass" ? "blur(14px)" : "blur(22px)";
    return {
      background: `color-mix(in srgb, var(--card-background-color) ${SURFACE_OPACITY[choice]}%, transparent)`,
      "backdrop-filter": `${blur} saturate(170%)`,
    };
  }

  private _rateChanged = (ev: Event) => {
    this._change({
      narratorRate:
        (ev.target as HaSlider).value ??
        DEFAULT_PERSONAL_PREFERENCES.narratorRate,
    });
  };

  private _pitchChanged = (ev: Event) => {
    this._change({
      narratorPitch:
        (ev.target as HaSlider).value ??
        DEFAULT_PERSONAL_PREFERENCES.narratorPitch,
    });
  };

  private _hearSample = () => {
    // Both language parts go in; the narrator keeps the ones that match the
    // "speak in" choice, so English display with Cantonese speech still works.
    const parts = textParts(
      this.hass.localize,
      "ui.panel.config.personal.narrator_sample.text"
    );
    const text = [parts.english, parts.cantonese].filter(Boolean).join("\n");
    this._sampleFailed = !narrator.sample(text);
  };

  private _toggleRow = (ev: Event) => {
    const id = (ev.currentTarget as HTMLElement).dataset.row as string;
    const open = new Set(this._open);
    if (!open.delete(id)) {
      // One thing at a time: opening a row closes the others.
      if (effectivePreferences(this._prefs).oneThingAtATime) {
        open.clear();
      }
      open.add(id);
    }
    this._open = open;
  };

  private _scrollToGroup = (ev: Event) => {
    const group = (ev.currentTarget as HTMLElement).dataset.group;
    this.shadowRoot
      ?.getElementById(`group-${group}`)
      ?.scrollIntoView({ behavior: this._scrollBehavior(), block: "start" });
  };

  /** Smooth scrolling, unless the person or the device asks for less motion. */
  private _scrollBehavior(): ScrollBehavior {
    return this._reduceMotion ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
  }

  private _handleMenu = (ev: CustomEvent<{ item: { value: string } }>) => {
    if (ev.detail.item.value === "reset_all") {
      this._confirmResetAll();
    }
  };

  private async _confirmResetAll() {
    const changing = this._rows().filter((row) => !row.isDefault);
    if (!changing.length) {
      await showAlertDialog(this, {
        title: this._t("reset_all_title"),
        text: this._play("ui.personal_prefs.playful.personal_reset_none"),
        emoji: "👍",
      });
      return;
    }
    const confirmed = await showConfirmationDialog(this, {
      title: this._t("reset_all_title"),
      text: html`<p>${this._t("reset_all_text")}</p>
        <ul>
          ${changing.map(
            (row) =>
              html`<li>
                ${this._t("reset_all_line", {
                  name: row.label,
                  current: row.valueText,
                  default: this._sharedDefault(row)
                    ? this._defaultTextOf(row)
                    : this._tNoStops(`${row.id}.default`),
                })}
              </li>`
          )}
        </ul>`,
      confirmText: this._t("reset_all"),
      destructive: true,
      emoji: "🔄",
    });
    if (confirmed) {
      this._resetAll();
    }
  }

  private _change(
    change: Partial<PersonalPreferences>,
    cue?: "toggle-on" | "reset" | "sample"
  ) {
    this._prefs = updatePersonalPreferences(change);
    if (cue) {
      playActionCue(cue);
    }
  }

  // Going back to following the default is the only way a choice is dropped.
  private _follow(keys: (keyof PersonalPreferences)[], cue?: "reset") {
    this._prefs = followDefaultPreferences(keys);
    if (cue) {
      playActionCue(cue);
    }
  }

  /** The surprise cannot be turned off: the switch slides back on. Nothing is stored. */
  private _dimSumSwitch = (ev: HASSDomTargetEvent<HaSwitch>) => {
    const outcome = dimSumSwitchOutcome(ev.target.checked);
    if (!outcome.showNote) {
      return;
    }
    const target = ev.target;
    const springBack = () => {
      target.checked = outcome.checked;
    };
    if (this._reduceMotion) {
      springBack();
    } else {
      window.setTimeout(springBack, 250);
    }
    this._dimSumNote = true;
    playActionCue("refused");
    window.clearTimeout(this._dimSumTimer);
    this._dimSumTimer = window.setTimeout(() => {
      this._dimSumNote = false;
    }, 6000);
  };

  private _playSample = () => {
    playActionCue("sample");
  };

  /** Reduce motion belongs to the accessibility tools; this writes the same choice. */
  private _setReduceMotion(value: boolean) {
    const storage = getStorage();
    storage.setValue(ACCESSIBILITY_STORAGE_KEY, {
      ...getAccessibilitySettings(),
      reduceMotion: value,
    });
    this._reduceMotion = value;
  }

  private _resetAll = () => {
    const school = this._prefs;
    this._prefs = resetPersonalPreferences();
    if (school.schoolMode) {
      // School mode is turned off only with its PIN, never by a reset.
      this._prefs = updatePersonalPreferences({
        schoolMode: true,
        schoolName: school.schoolName,
        schoolRules: school.schoolRules,
      });
    }
    this._setReduceMotion(false);
    playActionCue("reset");
    showToast(this, {
      message: this._play("ui.personal_prefs.playful.personal_reset_done"),
    });
  };

  static styles: CSSResultGroup = css`
    .content {
      padding: var(--ha-space-4) var(--ha-space-4) var(--ha-space-8);
      max-width: 1100px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-4);
      box-sizing: border-box;
      /* The columns below answer to the width of the page itself, which is
         narrower than the window while the sidebar is docked. */
      container: personal-page / inline-size;
    }
    .intro,
    .group-note,
    .empty,
    .count {
      margin: 0;
      color: var(--secondary-text-color);
    }
    .density {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-3);
      min-width: 0;
    }
    .search-hit {
      border-radius: var(--ha-border-radius-lg);
      box-shadow: inset 0 0 0 2px var(--ha-color-fill-primary-quiet-resting);
    }
    .search-current {
      box-shadow: inset 0 0 0 2px var(--primary-color);
      background: var(--ha-color-fill-primary-quiet-resting);
    }
    .surface-preview {
      position: relative;
      overflow: hidden;
      display: grid;
      place-items: center;
      min-height: 140px;
      padding: var(--ha-space-4);
      border-radius: var(--ha-border-radius-xl);
      background: var(--primary-background-color);
    }
    .surface-blob {
      position: absolute;
      width: 140px;
      height: 140px;
      border-radius: 50%;
      inset-inline-start: 12%;
      top: -20px;
      background: var(--primary-color);
      filter: blur(24px);
      opacity: 0.8;
    }
    .surface-blob.second {
      inset-inline-start: auto;
      inset-inline-end: 14%;
      top: 50px;
      background: var(--accent-color);
    }
    .surface-card {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--ha-space-3);
      width: min(320px, 100%);
      box-sizing: border-box;
      padding: var(--ha-space-3) var(--ha-space-4);
      border-radius: var(--ha-border-radius-2xl, 24px);
      border: 1px solid
        color-mix(in srgb, var(--primary-text-color) 10%, transparent);
      transition:
        background var(--ha-animation-duration-normal, 250ms) ease,
        backdrop-filter var(--ha-animation-duration-normal, 250ms) ease;
    }
    @media (prefers-reduced-motion: reduce) {
      .surface-card {
        transition: none;
      }
    }
    .density-preview {
      display: flex;
      flex-direction: column;
      gap: var(--ha-list-row-gap, 6px);
      padding: var(--ha-space-2);
      border-radius: var(--ha-border-radius-xl);
      background: var(--primary-background-color);
    }
    .density-row {
      display: flex;
      align-items: center;
      gap: var(--ha-space-3);
      box-sizing: border-box;
      min-height: var(--ha-list-row-min, 52px);
      padding: 0 var(--ha-space-3);
      border-radius: var(--ha-list-row-radius, 16px);
      background: var(--card-background-color);
    }
    .density-icon {
      flex: none;
      width: var(--ha-list-row-icon-tile, 34px);
      height: var(--ha-list-row-icon-tile, 34px);
      border-radius: var(--ha-border-radius-lg);
      background: color-mix(
        in srgb,
        var(--primary-color) 18%,
        var(--card-background-color)
      );
    }
    .density-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .density-name {
      font-size: var(--ha-list-row-title-size, 14px);
      font-weight: var(--ha-list-row-title-weight, 600);
    }
    .density-secondary {
      font-size: var(--ha-font-size-s);
      color: var(--secondary-text-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .overview {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: var(--ha-space-3);
    }
    .overview-item {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas: "label chevron" "value chevron";
      align-items: center;
      gap: var(--ha-space-1) var(--ha-space-2);
      min-height: 64px;
      padding: var(--ha-space-3) var(--ha-space-4);
      border: 1px solid var(--ha-color-outline, var(--divider-color));
      border-radius: var(--ha-border-radius-xl, 20px);
      background: var(--card-background-color);
      box-shadow: var(--ha-shadow-card, none);
      color: var(--primary-text-color);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .overview-item:hover {
      background: var(
        --ha-color-surface-tone-2,
        var(--secondary-background-color)
      );
    }
    .overview-item:focus-visible {
      outline: 2px solid var(--primary-color);
    }
    .overview-label {
      grid-area: label;
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
      line-height: var(--ha-line-height-normal);
      overflow-wrap: anywhere;
    }
    .overview-value {
      grid-area: value;
      font-weight: var(--ha-font-weight-semibold, 600);
      font-size: var(--ha-font-size-l);
      overflow-wrap: anywhere;
    }
    .overview-chevron {
      grid-area: chevron;
      color: var(--secondary-text-color);
    }
    .narrow .overview {
      grid-template-columns: 1fr;
      gap: 0;
      border-radius: var(--ha-border-radius-xl, 20px);
      overflow: hidden;
      border: 1px solid var(--ha-color-outline, var(--divider-color));
      background: var(--card-background-color);
    }
    .narrow .overview-item {
      border: 0;
      border-radius: 0;
      box-shadow: none;
      border-top: 1px solid var(--divider-color);
      min-height: 56px;
    }
    .narrow .overview-item:first-child {
      border-top: 0;
    }
    .layout {
      display: grid;
      grid-template-columns: 200px minmax(0, 1fr) 320px;
      grid-template-areas: "nav list side";
      gap: var(--ha-space-4);
      align-items: start;
    }
    .pin {
      display: contents;
    }
    .groups {
      grid-area: nav;
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-1);
      position: sticky;
      top: var(--ha-space-4);
      /* On a short window the lower part stays reachable by scrolling. */
      max-height: calc(100dvh - 2 * var(--ha-space-4));
      overflow-y: auto;
    }
    .motion-link {
      display: flex;
      align-items: center;
      gap: var(--ha-space-3);
      width: 100%;
      padding: var(--ha-space-4) var(--ha-space-5);
      border: none;
      border-radius: var(--ha-border-radius-4xl);
      background: var(--card-background-color);
      color: var(--primary-text-color);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .motion-link:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
    .motion-link .text {
      flex: 1;
      display: flex;
      flex-direction: column;
    }
    .motion-link .title {
      font-weight: var(--ha-font-weight-semibold, 600);
    }
    .motion-link .note {
      color: var(--secondary-text-color);
    }
    .groups-list {
      grid-area: list;
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-4);
      min-width: 0;
    }
    .preview-card {
      grid-area: side;
      position: sticky;
      top: var(--ha-space-4);
      max-height: calc(100dvh - 2 * var(--ha-space-4));
      overflow-y: auto;
    }
    .group-link {
      border: 0;
      background: none;
      font: inherit;
      color: var(--primary-text-color);
      text-align: start;
      min-height: 44px;
      padding: 0 var(--ha-space-3);
      border-radius: 24px;
      cursor: pointer;
    }
    .group-link:hover {
      background: var(--secondary-background-color);
    }
    .group-link[aria-current="true"] {
      background: color-mix(
        in srgb,
        var(--primary-color) 16%,
        var(--card-background-color)
      );
      font-weight: var(--ha-font-weight-medium);
    }
    .group-link:focus-visible {
      outline: 2px solid var(--primary-color);
    }
    .narrow .layout {
      display: flex;
      flex-direction: column;
      /* Stretch, not start: with start the chip row took the width of all
         its chips, made the page wider than the screen and let the whole
         page be dragged sideways. */
      align-items: stretch;
      min-width: 0;
    }
    .narrow .layout > *,
    .narrow .pin > * {
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
    }
    /* On a narrow screen only the group chips stay pinned. The preview scrolls
       away with the page: pinned, it covered most of a phone screen and hid
       the settings under it. */
    .narrow .groups {
      position: sticky;
      top: 0;
      z-index: 1;
      max-height: none;
      padding: var(--ha-space-2) 0;
      background: var(--primary-background-color);
      flex-direction: row;
      overflow-x: auto;
      gap: var(--ha-space-2);
    }
    .narrow .group-link {
      flex: none;
      min-height: 44px;
      border: 1px solid var(--divider-color);
      border-radius: 12px;
      white-space: nowrap;
    }
    .narrow .preview-card {
      position: static;
      max-height: none;
      overflow: visible;
    }
    .row {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-1);
      padding: var(--ha-space-3) 0;
      border-top: 1px solid var(--divider-color);
    }
    /* Focus modes sit side by side as cards, each with its own state. */
    .rows-modes {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
      gap: var(--ha-space-3);
      padding-top: var(--ha-space-3);
    }
    .rows-modes > .row {
      border: 1px solid var(--ha-color-outline, var(--divider-color));
      border-radius: 20px;
      padding: var(--ha-space-4);
      background: var(--ha-color-surface-tone-1, var(--card-background-color));
      min-width: 0;
    }
    .row-main {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--ha-space-2) var(--ha-space-4);
    }
    .row-title {
      display: flex;
      align-items: center;
      flex: 1 1 140px;
      min-width: 0;
    }
    .row-label {
      border: 0;
      background: none;
      font: inherit;
      padding: 0;
      min-height: 44px;
      text-align: start;
      cursor: pointer;
      font-weight: var(--ha-font-weight-medium);
      color: var(--primary-text-color);
      flex: 1 1 140px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .row-label:focus-visible {
      outline: 2px solid var(--primary-color);
    }
    .row-description,
    .row-default,
    .reach {
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
      overflow-wrap: anywhere;
    }
    .row-details {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--ha-space-1);
    }
    .reach.inactive {
      color: var(--warning-color);
    }
    .group-tag {
      display: inline-block;
      padding: 0 var(--ha-space-2);
      border-radius: 12px;
      background: var(--secondary-background-color);
      font-size: var(--ha-font-size-xs, 12px);
    }
    .row-control {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ha-space-2);
      min-width: 0;
    }
    .row-control ha-slider {
      min-width: 160px;
      flex: 1 1 160px;
      /* Keeps the value label clear of the thumb at the maximum */
      padding-inline-end: var(--ha-space-4);
    }
    .quiet {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ha-space-2) var(--ha-space-4);
      flex-basis: 100%;
    }
    .quiet-time {
      flex: 1 1 140px;
      min-width: 0;
    }
    .days {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ha-space-1);
    }
    .day {
      min-width: 44px;
      min-height: 44px;
      font: inherit;
      color: var(--primary-text-color);
      background: none;
      border: 1px solid var(--divider-color);
      border-radius: 12px;
      cursor: pointer;
    }
    .day.selected {
      background: var(--primary-color);
      border-color: var(--primary-color);
      color: var(--text-primary-color);
    }
    .day:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
    .voice {
      flex: 1 1 200px;
      min-width: 0;
      max-width: 100%;
    }
    .value {
      min-width: 3ch;
    }
    .intro,
    .group-note,
    .row-description,
    .row-default,
    .reach {
      white-space: pre-line;
    }
    .silent {
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
    }
    .preview-only {
      display: inline-block;
      margin-bottom: var(--ha-space-2);
      padding: 0 var(--ha-space-2);
      border-radius: 12px;
      background: var(--warning-color);
      color: var(--text-primary-color, #fff);
      font-size: var(--ha-font-size-xs, 12px);
      font-weight: var(--ha-font-weight-medium);
    }
    .preview p {
      margin: 0 0 var(--ha-space-2);
      font-size: var(--ha-font-size-l);
      overflow-wrap: anywhere;
    }
    /* A line of real text in the chosen language, so the choice can be read. */
    .sample {
      flex-basis: 100%;
      min-width: 0;
      margin: var(--ha-space-2) 0 0;
      padding: var(--ha-space-3) var(--ha-space-4);
      border-radius: var(--ha-border-radius-xl);
      background: var(--ha-color-fill-neutral-quiet-resting);
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .sample p {
      margin: 0;
    }
    .sample p + p {
      margin-top: var(--ha-space-2);
    }
    .sample.success {
      background: var(--ha-color-success-container);
      color: var(--ha-color-on-success-container);
    }
    .mode-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
      gap: var(--ha-space-2);
      flex-basis: 100%;
      min-width: 0;
    }
    .narrow .mode-cards {
      grid-template-columns: minmax(0, 1fr);
    }
    .mode-card {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--ha-space-1);
      min-height: 72px;
      padding: var(--ha-space-3) var(--ha-space-4);
      padding-inline-end: var(--ha-space-10, 40px);
      font: inherit;
      text-align: start;
      color: var(--primary-text-color);
      background: var(--secondary-background-color);
      border: 2px solid transparent;
      border-radius: 16px;
      cursor: pointer;
      min-width: 0;
      overflow-wrap: break-word;
      word-break: normal;
    }
    .mode-card.selected {
      background: var(--primary-color);
      color: var(--text-primary-color);
    }
    .mode-card:disabled {
      cursor: default;
      opacity: 0.6;
    }
    .mode-card:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
    .mode-card-title {
      font-size: var(--ha-font-size-xl);
    }
    .mode-card-sub {
      font-size: var(--ha-font-size-s);
    }
    .mode-card-check {
      position: absolute;
      inset-inline-end: var(--ha-space-3);
      inset-block-start: var(--ha-space-3);
    }
    .level {
      min-width: 2ch;
    }
    .school {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-2);
      flex-basis: 100%;
    }
    .school-name {
      display: block;
      min-width: 0;
    }
    .school-rules {
      margin: 0;
      padding: 0;
      border: 0;
      min-width: 0;
    }
    .school-rules legend {
      padding: 0;
      font-weight: var(--ha-font-weight-medium);
    }
    .rule {
      display: flex;
      align-items: center;
      gap: var(--ha-space-2);
      min-height: 44px;
      min-width: 0;
      overflow-wrap: anywhere;
      --ha-checkbox-min-touch-size: 44px;
    }
    .rule::part(base) {
      flex: 1;
      min-height: 44px;
      cursor: pointer;
    }
    .info {
      padding: var(--ha-space-3) var(--ha-space-4);
      border-radius: 16px;
      background: var(--secondary-background-color);
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
      white-space: pre-line;
    }
    .info p {
      margin: 0;
    }
    .info p + p {
      margin-top: var(--ha-space-2);
    }
    .yue-toggle {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      padding: 0 var(--ha-space-2);
      font: inherit;
      color: var(--primary-color);
      background: none;
      border: 0;
      cursor: pointer;
    }
    .yue-toggle:focus-visible {
      outline: 2px solid var(--primary-color);
    }
    .sample-dialog {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-2);
      padding: var(--ha-space-5, 20px);
      border-radius: 28px;
      background: var(--card-background-color);
      box-shadow: 0 2px 12px rgba(0, 0, 0, 0.2);
      min-width: 0;
    }
    .sample-emoji {
      font-size: 32px;
      line-height: 1;
    }
    .sample-dialog p {
      margin: 0;
      overflow-wrap: anywhere;
      white-space: pre-line;
    }
    .sample-title {
      font-size: var(--ha-font-size-xl);
    }
    .sample-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--ha-space-2);
    }
    .sample-button {
      padding: var(--ha-space-2) var(--ha-space-4);
      border-radius: 20px;
      font-weight: var(--ha-font-weight-medium);
    }
    .sample-button.text {
      color: var(--primary-color);
    }
    .sample-button.filled {
      background: var(--primary-color);
      color: var(--text-primary-color);
    }
    .preview-status {
      font-size: var(--ha-font-size-s);
    }
    .sample-dialog + .group-note {
      margin-top: var(--ha-space-4);
    }
    .group-note {
      line-height: var(--ha-line-height-normal);
    }
    .group-note + .group-note {
      margin-top: var(--ha-space-3);
    }
    /* Air between the notes and the first row, so the divider does not touch
       the last line of text. */
    .group-note + div[class^="rows"] {
      margin-top: var(--ha-space-3);
    }
    /* Three columns need about 960 px of page; below that the group list goes
       and the preview stays beside the settings, and below 720 px the preview
       sits under them. */
    @container personal-page (max-width: 960px) {
      .content:not(.narrow) .layout {
        grid-template-columns: minmax(0, 1fr) 280px;
        grid-template-areas: "list side";
      }
      .content:not(.narrow) .groups {
        display: none;
      }
    }
    @container personal-page (max-width: 720px) {
      .content:not(.narrow) .layout {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
          "list"
          "side";
      }
      .content:not(.narrow) .preview-card {
        position: static;
        max-height: none;
        overflow: visible;
      }
    }
    /* A group that is scrolled to stops under the pinned chip bar, not behind
       it: the bar is 44 px of chips with 8 px above and below. */
    .narrow .groups-list > ha-card {
      scroll-margin-top: calc(60px + var(--ha-space-2));
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-section-personal": HaConfigSectionPersonal;
  }
}

import { mdiCheck } from "@mdi/js";
import type { Auth } from "home-assistant-js-websocket";
import {
  createConnection,
  genClientId,
  getAuth,
  subscribeConfig,
} from "home-assistant-js-websocket";
import type { PropertyValues } from "lit";
import { css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import {
  enableWrite,
  loadTokens,
  saveTokens,
} from "../common/auth/token_storage";
import { applyThemesOnElement } from "../common/dom/apply_themes_on_element";
import type { HASSDomEvent } from "../common/dom/fire_event";
import { mainWindow } from "../common/dom/get_main_window";
import { navigate } from "../common/navigate";
import { buildLiteInternationalization } from "../common/translations/lite-internationalization";
import {
  addSearchParam,
  extractSearchParam,
  extractSearchParamsObject,
} from "../common/url/search-params";
import { subscribeOne } from "../common/util/subscribe-one";
import "../components/ha-alert";
import "../components/ha-button";
import "../components/ha-card";
import "../components/ha-svg-icon";
import "../components/progress/ha-progress-bar";
import type { AuthUrlSearchParams } from "../data/auth";
import { hassUrl, redirectWithAuthCode } from "../data/auth";
import { saveFrontendSystemData } from "../data/frontend";
import type { OnboardingResponses, OnboardingStep } from "../data/onboarding";
import {
  fetchOnboardingPendingRestore,
  type OnboardingPendingRestore,
} from "../data/onboarding-pending-restore";
import "./onboarding-pending-restore";
import {
  fetchInstallationType,
  fetchOnboardingOverview,
  onboardIntegrationStep,
} from "../data/onboarding";
import { subscribeUser } from "../data/ws-user";
import { showAlertDialog } from "../dialogs/generic/show-dialog-box";
import { makeDialogManager } from "../dialogs/make-dialog-manager";
import { litLocalizeLiteMixin } from "../mixins/lit-localize-lite-mixin";
import { HassElement } from "../state/hass-element";
import type { HomeAssistant, ValueChangedEvent } from "../types";
import { storeState } from "../util/ha-pref-storage";
import { registerServiceWorker } from "../util/register-service-worker";
import "./onboarding-create-user";
import "./onboarding-loading";
import { buildRail } from "./onboarding-logic";
import "./onboarding-welcome";

type OnboardingEvent =
  | {
      type: "init";
      result?: { restore: "upload" | "cloud" };
    }
  | {
      type: "user";
      result: OnboardingResponses["user"];
    }
  | {
      type: "core_config";
      result: OnboardingResponses["core_config"];
    }
  | {
      type: "integration";
    };

interface OnboardingProgressEvent {
  increase?: number;
  decrease?: number;
  progress?: number;
}

declare global {
  interface HASSDomEvents {
    "onboarding-step": OnboardingEvent;
    "onboarding-progress": OnboardingProgressEvent;
  }

  interface GlobalEventHandlersEventMap {
    "onboarding-step": HASSDomEvent<HASSDomEvents["onboarding-step"]>;
    "onboarding-progress": HASSDomEvent<HASSDomEvents["onboarding-progress"]>;
  }
}

@customElement("ha-onboarding")
class HaOnboarding extends litLocalizeLiteMixin(HassElement) {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @property({ attribute: false }) public translationFragment =
    "page-onboarding";

  @state() private _progress = 0;

  @state() private _loading = false;

  @state() private _loadError = false;

  @state() private _init = false;

  @state() private _restoring?: "upload" | "cloud";

  @state() private _supervisor?: boolean;

  @state() private _pendingRestore?: OnboardingPendingRestore;

  /** True once the server has answered about a queued restore, or has not. */
  @state() private _pendingRestoreChecked = false;

  private _pendingTimer?: number;

  private _pendingMisses = 0;

  @state() private _steps?: OnboardingStep[];

  @state() private _page = extractSearchParam("page");

  connectedCallback() {
    super.connectedCallback();
    mainWindow.addEventListener("location-changed", this._updatePage);
    mainWindow.addEventListener("popstate", this._updatePage);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.clearTimeout(this._pendingTimer);
    mainWindow.removeEventListener("location-changed", this._updatePage);
    mainWindow.removeEventListener("popstate", this._updatePage);
  }

  private _updatePage = () => {
    this._page = extractSearchParam("page");
  };

  protected render() {
    return html`<ha-progress-bar .value=${this._progress}></ha-progress-bar>
      <ha-card>
        <div class="card-content">
          ${this._loadError ? this._renderLoadError() : this._renderStepper()}
          ${this._loadError ? nothing : this._renderStep()}
        </div>
      </ha-card>
      ${this._renderSavedNote()}
      <div class="footer">
        <ha-language-picker
          .value=${this.language}
          .label=${""}
          native-name
          @value-changed=${this._languageChanged}
        ></ha-language-picker>
      </div>`;
  }

  private _renderLoadError() {
    return html`
      <ha-alert alert-type="error">
        ${
          this.localize("ui.panel.page-onboarding.load_error") ||
          "Something went wrong loading onboarding, try refreshing"
        }
      </ha-alert>
      <div class="refresh">
        <ha-button @click=${this._refresh}>
          ${this.localize("ui.panel.page-onboarding.refresh") || "Refresh"}
        </ha-button>
      </div>
    `;
  }

  private _refresh() {
    location.reload();
  }

  // A backup queued during first start restores by itself. Show its progress
  // and then its result in place of the welcome step; poll while it is active.
  private _checkPendingRestore = async () => {
    window.clearTimeout(this._pendingTimer);
    const result = await fetchOnboardingPendingRestore();
    const previous = this._pendingRestore?.state;
    const wasActive = previous === "queued" || previous === "running";

    if (result.status === "unreachable" && wasActive) {
      // A restore stops Core on purpose. Keep the last known state on screen
      // and ask again, slower the longer it takes.
      this._pendingMisses++;
      this._pendingTimer = window.setTimeout(
        this._checkPendingRestore,
        Math.min(3000 * 2 ** Math.min(this._pendingMisses, 3), 24000)
      );
      return;
    }

    this._pendingMisses = 0;
    this._pendingRestoreChecked = true;
    if (result.status === "record") {
      this._pendingRestore = result.restore;
    } else if (wasActive && result.status === "none") {
      // The restore ran and its record is gone: the restored system is up
      location.reload();
      return;
    } else {
      this._pendingRestore = undefined;
    }
    const restoreState = this._pendingRestore?.state;
    if (restoreState === "queued" || restoreState === "running") {
      this._pendingTimer = window.setTimeout(this._checkPendingRestore, 3000);
    }
  };

  private _signInAfterRestore() {
    location.reload();
  }

  private _dismissPendingRestore() {
    window.clearTimeout(this._pendingTimer);
    this._pendingRestore = undefined;
  }

  private _stepSummary(step: OnboardingStep): string | undefined {
    if (!step.done || !this.hass) {
      return undefined;
    }
    if (step.step === "user") {
      return this.hass.user?.name;
    }
    if (step.step === "core_config") {
      return this.hass.config?.time_zone;
    }
    return undefined;
  }

  private _renderStepper() {
    if (!this._steps || this._init || this._restoring) {
      return nothing;
    }
    const steps = this._steps;
    const current = steps.findIndex((step) => !step.done);
    const currentNumber = current === -1 ? steps.length : current + 1;
    // The server accepts each step once, so a finished step is read only.
    const rail = buildRail(steps);
    return html`
      <div class="stepper-header">
        ${this.localize("ui.panel.page-onboarding.step_of", {
          current: currentNumber,
          total: steps.length,
        })}
      </div>
      <ol
        class="stepper"
        aria-label=${this.localize("ui.panel.page-onboarding.steps_label")}
      >
        ${steps.map((step, index) => {
          const stepState = rail[index].state;
          const summary = this._stepSummary(step);
          return html`
            <li
              class="stepper-item ${stepState}"
              aria-current=${stepState === "current" ? "step" : nothing}
            >
              <span class="marker" aria-hidden="true">
                ${
                  step.done
                    ? html`<ha-svg-icon .path=${mdiCheck}></ha-svg-icon>`
                    : index + 1
                }
              </span>
              <span class="step-text">
                <span class="step-name">
                  ${this.localize(`ui.panel.page-onboarding.steps.${step.step}`)}
                </span>
                <span class="state-text">
                  ${this.localize(
                    `ui.panel.page-onboarding.steps_state.${stepState}`
                  )}
                </span>
                ${summary ? html`<span class="summary">${summary}</span>` : nothing}
              </span>
            </li>
          `;
        })}
      </ol>
      ${
        rail.some((item) => item.state === "done")
          ? html`<p class="locked-note">
              ${this.localize("ui.panel.page-onboarding.steps_locked_note")}
            </p>`
          : nothing
      }
    `;
  }

  private _renderSavedNote() {
    if (
      this._restoring ||
      this._init ||
      this._loadError ||
      !this._steps?.some((step) => step.done)
    ) {
      return nothing;
    }
    return html`<p class="saved-note">
      ${this.localize("ui.panel.page-onboarding.progress_saved")}
    </p>`;
  }

  private _renderStep() {
    if (this._restoring) {
      return html`<onboarding-restore-backup
        .supervisor=${this._supervisor ?? false}
        .mode=${this._restoring}
      >
      </onboarding-restore-backup>`;
    }

    // Do not draw the welcome step until the server has said whether a
    // restore is queued, or it would flash up and then be swapped away
    if (this._init && !this._pendingRestoreChecked) {
      return nothing;
    }

    if (this._init && this._pendingRestore) {
      return html`<onboarding-pending-restore
        .restore=${this._pendingRestore}
        @pending-restore-dismiss=${this._dismissPendingRestore}
        @pending-restore-recheck=${this._checkPendingRestore}
        @pending-restore-sign-in=${this._signInAfterRestore}
      ></onboarding-pending-restore>`;
    }

    if (this._init) {
      return html`<onboarding-welcome></onboarding-welcome>`;
    }

    const step = this._curStep()!;

    if (this._loading || !step) {
      return html`<onboarding-loading></onboarding-loading>`;
    }
    if (step.step === "user") {
      return html`<onboarding-create-user></onboarding-create-user>`;
    }
    if (step.step === "core_config") {
      return html`
        <onboarding-core-config .hass=${this.hass}></onboarding-core-config>
      `;
    }
    if (step.step === "integration") {
      return html`
        <onboarding-integrations .hass=${this.hass}></onboarding-integrations>
      `;
    }
    return nothing;
  }

  protected firstUpdated(changedProps: PropertyValues<this>) {
    super.firstUpdated(changedProps);
    this._fetchOnboardingSteps();
    import("./onboarding-integrations");
    import("./onboarding-core-config");
    import("./onboarding-restore-backup");
    registerServiceWorker(this, false);
    this.addEventListener("onboarding-step", (ev) => this._handleStepDone(ev));
    this.addEventListener("onboarding-progress", (ev) =>
      this._handleProgress(ev)
    );
    if (
      window.innerWidth > 450 &&
      !matchMedia("(prefers-reduced-motion)").matches
    ) {
      import("../resources/particles");
    }
    makeDialogManager(this);
    import("../components/ha-language-picker");
  }

  protected willUpdate(changedProps: PropertyValues<this>) {
    super.willUpdate(changedProps);
    // Before `hass` connects, feed the context providers from the lite localize
    // state so context-consuming components render on the onboarding screens.
    if (
      !this.hass &&
      (changedProps.has("localize") || changedProps.has("language"))
    ) {
      this._provideLiteInternationalization(
        buildLiteInternationalization(this.language, this.localize)
      );
    }
  }

  protected updated(changedProps: PropertyValues) {
    super.updated(changedProps);
    if (changedProps.has("_page")) {
      this._restoring =
        this._page === "restore_backup"
          ? "upload"
          : this._page === "restore_backup_cloud"
            ? "cloud"
            : undefined;
      if (this._page === null && this._steps && !this._steps[0].done) {
        this._init = true;
      }
    }
    if (changedProps.has("language")) {
      document.querySelector("html")!.setAttribute("lang", this.language);
    }
    if (changedProps.has("hass")) {
      const oldHass = changedProps.get("hass") as HomeAssistant | undefined;
      this.hassChanged(this.hass!, oldHass);
      if (oldHass?.themes !== this.hass!.themes) {
        if (matchMedia("(prefers-color-scheme: dark)").matches) {
          applyThemesOnElement(
            document.documentElement,
            {
              default_theme: "default",
              default_dark_theme: null,
              themes: {},
              darkMode: true,
              theme: "default",
            },
            undefined,
            undefined,
            true
          );
        }
      }
    }
  }

  private _curStep() {
    return this._steps ? this._steps.find((stp) => !stp.done) : undefined;
  }

  private async _fetchInstallationType(): Promise<void> {
    try {
      const response = await fetchInstallationType();
      this._supervisor = [
        "Home Assistant OS",
        "Home Assistant Supervised",
      ].includes(response.installation_type);
    } catch (err: any) {
      // eslint-disable-next-line no-console
      console.error(
        "Something went wrong loading onboarding-restore-backup",
        err
      );
    }
  }

  private async _fetchOnboardingSteps() {
    try {
      const response = await (window.stepsPromise || fetchOnboardingOverview());

      if (response.status === 401 || response.status === 404) {
        // We don't load the component when onboarding is done
        document.location.assign("/");
        return;
      }

      const steps: OnboardingStep[] = await response.json();

      if (steps.every((step) => step.done)) {
        // Onboarding is done!
        document.location.assign("/");
        return;
      }

      if (steps[0].done) {
        // First step is already done, so we need to get auth somewhere else.
        const auth = await getAuth({
          hassUrl,
          limitHassInstance: true,
          saveTokens,
          loadTokens: () => Promise.resolve(loadTokens()),
        });
        const searchParams = new URLSearchParams(location.search);
        if (searchParams.has("auth_callback")) {
          // HAWS appends its callback after the original authorization parameters.
          const originalParams = new URLSearchParams();
          for (const [key, value] of searchParams) {
            if (key === "auth_callback") {
              break;
            }
            originalParams.append(key, value);
          }
          const search = originalParams.toString();
          history.replaceState(
            null,
            "",
            `${location.pathname}${search ? `?${search}` : ""}`
          );
        }
        await this._connectHass(auth);
        const currentStep = steps.findIndex((stp) => !stp.done);
        const singelStepProgress = 100 / steps.length;
        this._progress = currentStep * singelStepProgress + singelStepProgress;
      } else {
        this._init = true;
        // Init screen needs to know the installation type.
        this._fetchInstallationType();
        this._checkPendingRestore();
      }

      this._steps = steps;
    } catch (_err: any) {
      // Shown in the page, with a refresh button. Nothing else happens.
      this._loadError = true;
    }
  }

  private _handleProgress(
    ev: HASSDomEvent<HASSDomEvents["onboarding-progress"]>
  ) {
    const stepSize = 100 / this._steps!.length;
    if (ev.detail.increase) {
      this._progress += ev.detail.increase * stepSize;
    }
    if (ev.detail.decrease) {
      this._progress -= ev.detail.decrease * stepSize;
    }
    if (ev.detail.progress) {
      this._progress = ev.detail.progress;
    }
  }

  private async _handleStepDone(
    ev: HASSDomEvent<HASSDomEvents["onboarding-step"]>
  ) {
    const stepResult = ev.detail;
    this._steps = this._steps!.map((step) =>
      step.step === stepResult.type ? { ...step, done: true } : step
    );

    if (stepResult.type === "init") {
      this._init = false;
      this._restoring = stepResult.result?.restore;
      if (!this._restoring) {
        this._progress = 25;
      } else {
        navigate(
          `${location.pathname}?${addSearchParam({ page: `restore_backup${this._restoring === "cloud" ? "_cloud" : ""}` })}`
        );
      }
    } else if (stepResult.type === "user") {
      const result = stepResult.result as OnboardingResponses["user"];
      this._loading = true;
      this._progress = 50;
      enableWrite();
      try {
        const auth = await getAuth({
          hassUrl,
          limitHassInstance: true,
          authCode: result.auth_code,
          saveTokens,
        });
        await this._connectHass(auth);
      } catch (_err: any) {
        await showAlertDialog(this, {
          text:
            this.localize("ui.panel.page-onboarding.sign_in_error") ||
            "Something went wrong while signing you in. The page will reload.",
        });
        location.reload();
      } finally {
        this._loading = false;
      }
    } else if (stepResult.type === "core_config") {
      this._progress = 75;
      // We do nothing
    } else if (stepResult.type === "integration") {
      this._loading = true;

      // Determine if oauth redirect has been provided
      const externalAuthParams =
        extractSearchParamsObject() as AuthUrlSearchParams;
      const authParams =
        externalAuthParams.client_id && externalAuthParams.redirect_uri
          ? externalAuthParams
          : {
              client_id: genClientId(),
              redirect_uri: `${location.protocol}//${location.host}/?auth_callback=1`,
              state: btoa(
                JSON.stringify({
                  hassUrl: `${location.protocol}//${location.host}`,
                  clientId: genClientId(),
                })
              ),
            };

      await saveFrontendSystemData(this.hass!.connection, "core", {
        onboarded_version: this.hass!.config.version,
        onboarded_date: new Date().toISOString(),
      });

      let result: OnboardingResponses["integration"];

      try {
        result = await onboardIntegrationStep(this.hass!, {
          client_id: authParams.client_id!,
          redirect_uri: authParams.redirect_uri!,
        });
      } catch (err: any) {
        this.hass!.connection.close();
        await this.hass!.auth.revoke();

        await showAlertDialog(this, {
          text:
            this.localize("ui.panel.page-onboarding.finish_error", {
              error: err.message,
            }) || `Unable to finish onboarding: ${err.message}`,
        });

        document.location.assign("/?");
        return;
      }

      // If we don't close the connection manually, the connection will be
      // closed when we navigate away from the page. Firefox allows JS to
      // continue to execute, and so HAWS will automatically reconnect once
      // the connection is closed. However, since we revoke our token below,
      // HAWS will reload the page, since that will trigger the auth flow.
      // In Firefox, triggering a reload will overrule the navigation that
      // was in progress.
      this.hass!.connection.close();

      // Revoke current auth token.
      await this.hass!.auth.revoke();

      redirectWithAuthCode(
        authParams.redirect_uri!,
        result.auth_code,
        authParams.state,
        true
      );
    }
  }

  private async _connectHass(auth: Auth) {
    const conn = await createConnection({ auth });
    // Make sure config and user info is loaded before we initialize.
    // It is needed for the core config step.
    await Promise.all([
      subscribeOne(conn, subscribeConfig),
      subscribeOne(conn, subscribeUser),
    ]);
    this.initializeHass(auth, conn);
    if (this.language !== this.hass!.language) {
      this._updateHass({
        locale: { ...this.hass!.locale, language: this.language },
        language: this.language,
        selectedLanguage: this.language,
      });
      storeState(this.hass!);
    }
    // Load config strings for integrations
    this.hass!.loadFragmentTranslation("config");
    // Load onboarding strings so hass can resolve them for the remaining steps.
    await this.hass!.loadFragmentTranslation("page-onboarding");
    // Make sure hass is initialized + the config/user callbacks have called.
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }

  private _languageChanged(ev: ValueChangedEvent<string>) {
    const language = ev.detail.value;
    this.language = language;
    if (this.hass) {
      this._updateHass({
        locale: { ...this.hass!.locale, language },
        language,
        selectedLanguage: language,
      });
      storeState(this.hass!);
    } else {
      try {
        window.localStorage.setItem(
          "selectedLanguage",
          JSON.stringify(language)
        );
      } catch (_err: any) {
        // Ignore
      }
    }
  }

  static styles = css`
    .card-content {
      padding: 32px;
    }
    @media all and (max-width: 450px) {
      .card-content {
        padding: var(--ha-space-5);
      }
    }
    ha-card {
      border-radius: var(--ha-border-radius-3xl);
    }
    .refresh {
      margin-top: var(--ha-space-4);
      text-align: end;
    }
    .stepper-header {
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
      font-weight: var(--ha-font-weight-medium);
      margin-bottom: var(--ha-space-3);
    }
    .stepper {
      list-style: none;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
      gap: var(--ha-space-2);
      margin: 0 0 var(--ha-space-6);
      padding: 0;
    }
    .stepper-item {
      display: flex;
      align-items: center;
      gap: var(--ha-space-2);
      min-width: 0;
      padding: var(--ha-space-2);
      border-radius: var(--ha-border-radius-xl);
      color: var(--secondary-text-color);
    }
    .stepper-item.current {
      background: var(--secondary-background-color);
      color: var(--primary-text-color);
    }
    .marker {
      display: grid;
      place-items: center;
      flex: none;
      width: 28px;
      height: 28px;
      box-sizing: border-box;
      border-radius: 50%;
      border: 2px solid var(--primary-color);
      color: var(--primary-color);
      font-size: var(--ha-font-size-s);
      font-weight: var(--ha-font-weight-medium);
      --mdc-icon-size: 18px;
    }
    .stepper-item.done .marker {
      background: var(--primary-color);
      color: var(--text-primary-color, #fff);
    }
    .stepper-item.current .marker {
      background: var(--primary-text-color);
      border-color: var(--primary-text-color);
      color: var(--card-background-color);
    }
    .step-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .step-name {
      font-size: var(--ha-font-size-s);
      font-weight: var(--ha-font-weight-medium);
      overflow-wrap: break-word;
    }
    .summary {
      font-size: var(--ha-font-size-xs, 12px);
      color: var(--secondary-text-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    @media all and (max-width: 450px) {
      .stepper {
        grid-template-columns: 1fr;
      }
      .stepper-item {
        flex-direction: row;
        text-align: start;
      }
      .summary {
        white-space: normal;
        overflow-wrap: break-word;
      }
    }
    .state-text {
      font-size: var(--ha-font-size-xs, 12px);
      color: var(--secondary-text-color);
    }
    .locked-note {
      margin: calc(-1 * var(--ha-space-3)) 0 var(--ha-space-4);
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
    }
    .saved-note {
      margin: var(--ha-space-3) var(--ha-space-2) 0;
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
    }
    ha-progress-bar {
      --ha-progress-bar-border-radius: 0;
      --ha-progress-bar-track-height: 4px;
      position: fixed;
      top: var(--safe-area-inset-top, 0px);
      left: var(--safe-area-inset-left, 0px);
      right: var(--safe-area-inset-right, 0px);
      z-index: 10;
    }
    .footer {
      padding-top: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    ha-language-picker {
      display: block;
      width: min(100%, 240px);
      border-radius: var(--ha-border-radius-pill);
    }
    a {
      text-decoration: none;
      color: var(--primary-text-color);
      margin-right: 16px;
      margin-inline-end: 16px;
      margin-inline-start: initial;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-onboarding": HaOnboarding;
  }
}

import {
  mdiAccountSearchOutline,
  mdiCheck,
  mdiCheckCircle,
  mdiClose,
  mdiCloseCircle,
  mdiContentCopy,
  mdiHelpCircleOutline,
  mdiOpenInNew,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { fireEvent } from "../../../common/dom/fire_event";
import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";
import type { LocalizeFunc } from "../../../common/translations/localize";
import { copyToClipboard } from "../../../common/util/copy-clipboard";
import "../../../components/ha-alert";
import "../../../components/ha-button";
import "../../../components/ha-checkbox";
import "../../../components/ha-icon-button";
import "../../../components/ha-select-box";
import type { SelectBoxOption } from "../../../components/ha-select-box";
import "../../../components/ha-spinner";
import "../../../components/ha-svg-icon";
import "../../../components/ha-switch";
import "../../../components/input/ha-input";
import {
  createConfigFlow,
  deleteConfigFlow,
  handleConfigFlowStep,
} from "../../../data/config_flow";
import type { DataEntryFlowStep } from "../../../data/data_entry_flow";
import type {
  AccountLookup,
  CheckAnswer,
} from "../../../data/registry_manager";
import {
  checkAnswer,
  lookupRegistryAccount,
  SIGN_IN_CHECKS,
  SIGN_IN_STEPS,
  signInStepIndex,
  SUGGESTED_TOKEN_NAME,
} from "../../../data/registry_manager";
import type { RegistryKind } from "../../../data/registry_storage";
import {
  REGISTRY_DOMAIN,
  REGISTRY_NAMES,
} from "../../../data/registry_storage";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant } from "../../../types";
import { showToast } from "../../../util/toast";

declare global {
  interface HASSDomEvents {
    /** The sign-in was closed; finished is true when a place was added or changed. */
    "registry-sign-in-closed": { finished: boolean };
  }
}

interface SchemaField {
  name: string;
  required?: boolean;
  default?: unknown;
  selector?: { select?: { options?: (string | { value: string })[] } };
}

const REGISTRY_CHOICES: RegistryKind[] = ["docker_hub", "github", "other"];

/** Wait this long after the last key before looking the account up. */
const LOOKUP_DELAY_MS = 600;

/**
 * The guided sign-in: one step at a time through the integration's own config
 * flow, with a stepper, plain guidance on every step, a ready-made link to the
 * token page and the checks the flow ran. The token and the password only ever
 * go to the flow; nothing here keeps them after a step is sent.
 */
@customElement("registry-sign-in-wizard")
export class RegistrySignInWizard extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  /** Set to change the token of a place that exists. */
  @property({ attribute: false }) public entryId?: string;

  /** The registry of the place whose token changes; the first step picks it otherwise. */
  @property({ attribute: false }) public registry?: RegistryKind;

  /** The registry picked on the first step, kept for the steps after it. */
  @state() private _kind?: RegistryKind;

  @state() private _step?: DataEntryFlowStep;

  @state() private _data: Record<string, unknown> = {};

  @state() private _busy = false;

  @state() private _error?: string;

  @state() private _lookup?: AccountLookup | "missing" | "looking";

  private _lookupTimer?: number;

  private _lang = new LanguageModeController(this);

  private get _modeLocalize(): LocalizeFunc {
    return this._lang.cachedLocalizer(this.hass.localize);
  }

  private _l = (key: string, values?: Record<string, unknown>): string =>
    this._modeLocalize(
      `ui.panel.config.container_registries.sign_in.${key}` as never,
      values as never
    ) as string;

  protected firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this._start();
    this.addEventListener("keydown", this._keydown);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearTimeout(this._lookupTimer);
  }

  private async _start(): Promise<void> {
    this._busy = true;
    this._error = undefined;
    try {
      // Only a fallback for words the page has none of; never needed to go on.
      await this.hass
        .loadBackendTranslation("config", REGISTRY_DOMAIN)
        .catch(() => undefined);
      this._setStep(
        await createConfigFlow(this.hass.callApi, REGISTRY_DOMAIN, this.entryId)
      );
    } catch (err: any) {
      this._error = err?.message || String(err);
    } finally {
      this._busy = false;
    }
  }

  private _setStep(step: DataEntryFlowStep): void {
    this._step = step;
    const data: Record<string, unknown> = {};
    if (step.type === "form") {
      for (const field of step.data_schema as SchemaField[]) {
        if (field.default !== undefined) {
          data[field.name] = field.default;
        }
      }
    }
    // Secrets are never carried from one step to the next.
    this._data = data;
    this._lookup = undefined;
  }

  private _fields(): SchemaField[] {
    return this._step?.type === "form"
      ? (this._step.data_schema as SchemaField[])
      : [];
  }

  private _has(name: string): boolean {
    return this._fields().some((field) => field.name === name);
  }

  private get _placeholders(): Record<string, string> {
    return (this._step as any)?.description_placeholders ?? {};
  }

  private get _registry(): RegistryKind {
    return (this._data.registry as RegistryKind) ?? "docker_hub";
  }

  protected render(): TemplateResult {
    const step = this._step;
    const stepId = step?.type === "form" ? step.step_id : "finish";
    const index = step ? signInStepIndex(stepId) : 0;
    const finished = step && step.type !== "form";
    return html`
      <div class="scrim" @click=${this._close}></div>
      <section
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wizard-title"
      >
        <header>
          <h2 id="wizard-title">
            ${this.entryId ? this._l("change_title") : this._l("title")}
          </h2>
          <ha-icon-button
            .path=${mdiClose}
            .label=${this._l("close")}
            @click=${this._close}
          ></ha-icon-button>
        </header>
        ${
          this.entryId
            ? nothing
            : html`<ol class="stepper" aria-label=${this._l("progress")}>
                ${SIGN_IN_STEPS.map(
                  (id, i) =>
                    html`<li
                      class=${i < index || finished ? "done" : i === index ? "now" : ""}
                      aria-current=${i === index && !finished ? "step" : "false"}
                    >
                      <span class="dot"
                        >${
                          i < index || finished
                            ? html`<ha-svg-icon
                                .path=${mdiCheck}
                              ></ha-svg-icon>`
                            : i + 1
                        }</span
                      >
                      <span class="label">${this._l(`steps.${id}.short`)}</span>
                    </li>`
                )}
              </ol>`
        }
        <div class="body">
          ${
            this._error
              ? html`<ha-alert alert-type="error">${this._error}</ha-alert>`
              : nothing
          }
          ${
            !step
              ? html`<div class="center">
                  <ha-spinner .ariaLabel=${this._l("loading")}></ha-spinner>
                </div>`
              : step.type === "form"
                ? this._renderForm(step.step_id)
                : this._renderEnd(step)
          }
        </div>
      </section>
    `;
  }

  private _renderEnd(step: DataEntryFlowStep): TemplateResult {
    const created = step.type === "create_entry";
    const reason = step.type === "abort" ? step.reason : "";
    const good =
      created ||
      reason === "reconfigure_successful" ||
      reason === "reauth_successful";
    return html`
      <div class="end ${good ? "good" : "bad"}">
        <ha-svg-icon
          .path=${good ? mdiCheckCircle : mdiCloseCircle}
        ></ha-svg-icon>
        <h3>
          ${
            created
              ? this._l("end.created")
              : good
                ? this._l("end.changed")
                : this._abortText(reason)
          }
        </h3>
        ${created ? html`<p>${this._l("end.created_text")}</p>` : nothing}
      </div>
      <div class="actions">
        <ha-button appearance="filled" @click=${this._done}
          >${this._l("done")}</ha-button
        >
      </div>
    `;
  }

  private _abortText(reason: string): string {
    const own = this._l(`abort.${reason}`);
    if (own && !own.startsWith("ui.")) {
      return own;
    }
    return (
      this.hass.localize(
        `component.${REGISTRY_DOMAIN}.config.abort.${reason}` as never
      ) || reason
    );
  }

  private _renderForm(stepId: string): TemplateResult {
    const errors = (this._step as any)?.errors ?? {};
    const base = errors.base as string | undefined;
    return html`
      <h3 class="step-title">
        ${this._l(`steps.${stepId}.title`, this._placeholders)}
      </h3>
      <p class="lead">${this._l(`steps.${stepId}.lead`, this._placeholders)}</p>
      ${
        base
          ? html`<ha-alert alert-type="error"
              >${this._errorText(base)}</ha-alert
            >`
          : nothing
      }
      <form @submit=${this._submit} novalidate>
        ${this._renderStep(stepId, errors)}
        <div class="actions">
          ${
            stepId !== "user" && !this.entryId
              ? html`<span class="count"
                  >${this._l("step_of", {
                    step: signInStepIndex(stepId) + 1,
                    total: SIGN_IN_STEPS.length,
                  })}</span
                >`
              : nothing
          }
          <ha-button appearance="plain" @click=${this._close}
            >${this._l("cancel")}</ha-button
          >
          <ha-button
            appearance="filled"
            type="submit"
            .loading=${this._busy}
            .disabled=${this._busy || !this._ready(stepId)}
            @click=${this._submit}
            >${this._l(`steps.${stepId}.next`)}</ha-button
          >
        </div>
      </form>
    `;
  }

  private _ready(stepId: string): boolean {
    for (const field of this._fields()) {
      if (!field.required) {
        continue;
      }
      const value = this._data[field.name];
      if (typeof value === "boolean") {
        continue;
      }
      if (value === undefined || value === "") {
        return false;
      }
    }
    if (stepId === "user" && this._registry === "other") {
      return Boolean(this._data.address);
    }
    return true;
  }

  private _errorText(code: string): string {
    const own = this._l(`errors.${code}`);
    if (own && !own.startsWith("ui.")) {
      return own;
    }
    return (
      this.hass.localize(
        `component.${REGISTRY_DOMAIN}.config.error.${code}` as never
      ) || code
    );
  }

  private _renderStep(
    stepId: string,
    errors: Record<string, string>
  ): TemplateResult {
    switch (stepId) {
      case "user":
        return this._renderRegistry(errors);
      case "account":
        return this._renderAccount(errors);
      case "sign_in":
        return this._renderToken(errors);
      case "checks":
        return this._renderChecks();
      case "repository":
        return this._renderRepository(errors);
      case "finish":
        return html`<div class="summary">
          <span class="secondary">${this._l("steps.finish.repository")}</span>
          <strong>${this._placeholders.repository}</strong>
          <span>${this._placeholders.visibility}</span>
        </div>`;
      default:
        return this._renderGeneric(errors);
    }
  }

  private _input(
    name: string,
    errors: Record<string, string>,
    options: { type?: string; hint?: string; autocomplete?: string } = {}
  ): TemplateResult | typeof nothing {
    if (!this._has(name)) {
      return nothing;
    }
    const error = errors[name];
    return html`<ha-input
      .label=${this._l(`fields.${name}`)}
      .type=${(options.type ?? "text") as never}
      .value=${(this._data[name] as string) ?? ""}
      .hint=${error ? this._errorText(error) : (options.hint ?? "")}
      .invalid=${Boolean(error)}
      ?password-toggle=${options.type === "password"}
      autocomplete=${options.autocomplete ?? "off"}
      .name=${name}
      @input=${this._inputChanged}
    ></ha-input>`;
  }

  private _renderRegistry(errors: Record<string, string>): TemplateResult {
    const options: SelectBoxOption[] = REGISTRY_CHOICES.map((kind) => ({
      value: kind,
      label: REGISTRY_NAMES[kind] ?? this._l("registry.other"),
      description: this._l(`registry.${kind}_text`),
    }));
    return html`
      <ha-select-box
        .options=${options}
        .value=${this._registry}
        max_columns="3"
        @value-changed=${this._registryChanged}
      ></ha-select-box>
      ${
        this._registry === "other"
          ? this._input("address", errors, {
              hint: this._l("registry.address_hint"),
            })
          : nothing
      }
    `;
  }

  private _renderAccount(errors: Record<string, string>): TemplateResult {
    const lookup = this._lookup;
    return html`
      ${this._input("username", errors, {
        hint: this._l("account.hint"),
        autocomplete: "username",
      })}
      <div class="lookup" aria-live="polite">
        ${
          lookup === "looking"
            ? html`<ha-spinner size="tiny"></ha-spinner>
                <span>${this._l("account.looking")}</span>`
            : lookup === "missing"
              ? html`<ha-svg-icon
                    class="bad"
                    .path=${mdiCloseCircle}
                  ></ha-svg-icon>
                  <span>${this._l("account.missing")}</span>`
              : lookup
                ? html`<ha-svg-icon
                      class="good"
                      .path=${mdiAccountSearchOutline}
                    ></ha-svg-icon>
                    <span
                      >${this._l(
                        lookup.kind === "organization"
                          ? "account.found_org"
                          : "account.found",
                        {
                          name: lookup.display_name || this._data.username,
                          joined: lookup.joined ?? "",
                        }
                      )}</span
                    >`
                : html`<span class="secondary"
                    >${this._l("account.privacy")}</span
                  >`
        }
      </div>
    `;
  }

  private _renderToken(errors: Record<string, string>): TemplateResult {
    const page = this._placeholders.token_page;
    const registry = this._placeholders.registry_name ?? "";
    return html`
      <div class="who">
        <span class="secondary">${this._l("token.for")}</span>
        <strong>${this._placeholders.account ?? this._data.username}</strong>
      </div>
      <ol class="guide">
        <li>
          <span>${this._l("token.guide_open", { registry })}</span>
          ${
            page && page.startsWith("https://")
              ? html`<ha-button
                  size="small"
                  appearance="outlined"
                  href=${page}
                  target="_blank"
                  rel="noreferrer"
                  ><ha-svg-icon slot="end" .path=${mdiOpenInNew}></ha-svg-icon
                  >${this._l("token.open_page")}</ha-button
                >`
              : nothing
          }
        </li>
        <li>
          <span>${this._l("token.guide_name")}</span>
          <code>${SUGGESTED_TOKEN_NAME}</code>
          <ha-icon-button
            .path=${mdiContentCopy}
            .label=${this._l("token.copy_name")}
            @click=${this._copyName}
          ></ha-icon-button>
        </li>
        <li>
          ${this._l(`token.guide_access_${this._kind ?? this.registry ?? "other"}`)}
        </li>
        <li>${this._l("token.guide_paste")}</li>
      </ol>
      ${this._input("username", errors, { autocomplete: "username" })}
      ${this._input("token", errors, {
        type: "password",
        hint: this._l("token.hint"),
        autocomplete: "off",
      })}
    `;
  }

  private _renderChecks(): TemplateResult {
    const icon = (answer: CheckAnswer) =>
      answer === "yes"
        ? mdiCheckCircle
        : answer === "no"
          ? mdiCloseCircle
          : mdiHelpCircleOutline;
    return html`
      <ul class="checks">
        ${SIGN_IN_CHECKS.map((check) => {
          const answer = checkAnswer(this._placeholders[check]);
          return html`<li class=${answer}>
            <ha-svg-icon .path=${icon(answer)}></ha-svg-icon>
            <span class="text">
              <span>${this._l(`checks.${check}`)}</span>
              <span class="secondary"
                >${this._l(`checks.answer_${answer}`)}</span
              >
            </span>
          </li>`;
        })}
      </ul>
      <p class="secondary">${this._l("checks.note")}</p>
    `;
  }

  private _repositoryOptions(): string[] {
    const field = this._fields().find((item) => item.name === "repository");
    return (field?.selector?.select?.options ?? []).map((option) =>
      typeof option === "string" ? option : option.value
    );
  }

  private _renderRepository(errors: Record<string, string>): TemplateResult {
    const existing = this._repositoryOptions();
    const chosen = String(this._data.repository ?? "");
    const isNew = !existing.includes(chosen);
    return html`
      ${
        existing.length
          ? html`<div
              class="pick"
              role="group"
              aria-label=${this._l("repository.existing")}
            >
              <span class="secondary">${this._l("repository.existing")}</span>
              ${existing.map(
                (name) =>
                  html`<button
                    type="button"
                    class="chip ${name === chosen ? "on" : ""}"
                    aria-pressed=${name === chosen ? "true" : "false"}
                    .value=${name}
                    @click=${this._pickRepository}
                  >
                    ${name}
                  </button>`
              )}
            </div>`
          : nothing
      }
      ${this._input("repository", errors, {
        hint: this._l("repository.hint"),
      })}
      ${
        isNew && this._has("private")
          ? html`<label class="switch-row">
              <span class="text">
                <span>${this._l("fields.private")}</span>
                <span class="secondary"
                  >${this._l("repository.private_hint")}</span
                >
              </span>
              <ha-switch
                .checked=${this._data.private !== false}
                @change=${this._privateChanged}
              ></ha-switch>
            </label>`
          : nothing
      }
      ${
        isNew
          ? this._input("description", errors, {
              hint: this._l("repository.description_hint"),
            })
          : html`<p class="secondary">${this._l("repository.joining")}</p>`
      }
    `;
  }

  private _renderGeneric(errors: Record<string, string>): TemplateResult {
    return html`${this._fields().map((field) => {
      if (field.name === "understand") {
        return html`<label class="check-row">
            <ha-checkbox
              .checked=${this._data.understand === true}
              @change=${this._understandChanged}
            ></ha-checkbox>
            <span>${this._l("fields.understand")}</span>
          </label>
          ${
            errors.understand
              ? html`<span class="field-error"
                  >${this._errorText(errors.understand)}</span
                >`
              : nothing
          }`;
      }
      const secret = field.name.includes("password");
      return this._input(field.name, errors, {
        type: secret ? "password" : "text",
        autocomplete: secret ? "new-password" : "off",
        hint:
          field.name === "password" && this._placeholders.strength
            ? this._l("password.strength", {
                strength: this._placeholders.strength,
              })
            : undefined,
      });
    })}`;
  }

  private _inputChanged(ev: Event): void {
    const target = ev.currentTarget as HTMLInputElement & { name: string };
    this._data = { ...this._data, [target.name]: target.value };
    if (
      target.name === "username" &&
      this._step?.type === "form" &&
      this._step.step_id === "account"
    ) {
      this._scheduleLookup();
    }
  }

  private _scheduleLookup(): void {
    window.clearTimeout(this._lookupTimer);
    const name = String(this._data.username ?? "").trim();
    if (!name) {
      this._lookup = undefined;
      return;
    }
    this._lookupTimer = window.setTimeout(async () => {
      const kind = this._kind ?? this.registry;
      if (kind !== "docker_hub" && kind !== "github") {
        return;
      }
      this._lookup = "looking";
      try {
        const found = await lookupRegistryAccount(this.hass, kind, name);
        if (String(this._data.username ?? "").trim() === name) {
          this._lookup = found.found ? found : "missing";
        }
      } catch (_err) {
        // The lookup is only a preview; the flow checks the name itself.
        this._lookup = undefined;
      }
    }, LOOKUP_DELAY_MS);
  }

  private _registryChanged(ev: CustomEvent<{ value: string }>): void {
    this._data = { ...this._data, registry: ev.detail.value };
  }

  private _privateChanged(ev: Event): void {
    this._data = {
      ...this._data,
      private: (ev.currentTarget as HTMLInputElement).checked,
    };
  }

  private _understandChanged(ev: Event): void {
    this._data = {
      ...this._data,
      understand: (ev.currentTarget as HTMLInputElement).checked,
    };
  }

  private _pickRepository(ev: Event): void {
    this._data = {
      ...this._data,
      repository: (ev.currentTarget as HTMLButtonElement).value,
    };
  }

  private async _copyName(): Promise<void> {
    await copyToClipboard(SUGGESTED_TOKEN_NAME, this);
    showToast(this, { message: this._l("token.copied") });
  }

  private async _submit(ev: Event): Promise<void> {
    ev.preventDefault();
    const step = this._step;
    if (!step || step.type !== "form" || this._busy) {
      return;
    }
    if (!this._ready(step.step_id)) {
      return;
    }
    const payload: Record<string, unknown> = {};
    for (const field of this._fields()) {
      const value = this._data[field.name];
      if (value === undefined || (value === "" && !field.required)) {
        continue;
      }
      payload[field.name] = value;
    }
    if (step.step_id === "user") {
      this._kind = this._registry;
    }
    this._busy = true;
    this._error = undefined;
    try {
      const next = await handleConfigFlowStep(
        this.hass.callApi,
        step.flow_id,
        payload
      );
      if (next.type === "form" && next.step_id === step.step_id) {
        // Same step again: keep what was typed, except secrets.
        const kept = { ...this._data };
        for (const key of Object.keys(kept)) {
          if (key.includes("password") || key === "token") {
            delete kept[key];
          }
        }
        this._step = next;
        this._data = kept;
      } else {
        this._setStep(next);
      }
    } catch (err: any) {
      this._error = err?.body?.message || err?.message || String(err);
    } finally {
      this._busy = false;
    }
  }

  private _keydown = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") {
      ev.stopPropagation();
      this._close();
    }
  };

  private async _close(): Promise<void> {
    const step = this._step;
    if (step?.type === "form") {
      try {
        await deleteConfigFlow(this.hass, step.flow_id);
      } catch (_err) {
        // Already gone.
      }
    }
    fireEvent(this, "registry-sign-in-closed", { finished: false });
  }

  private _done(): void {
    const step = this._step;
    const finished =
      step?.type === "create_entry" ||
      (step?.type === "abort" &&
        ["reconfigure_successful", "reauth_successful"].includes(step.reason));
    fireEvent(this, "registry-sign-in-closed", { finished });
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        :host {
          position: fixed;
          inset: 0;
          z-index: 8;
          display: grid;
          place-items: center;
        }
        .scrim {
          position: absolute;
          inset: 0;
          background: rgba(0, 0, 0, 0.45);
        }
        .sheet {
          position: relative;
          width: min(720px, calc(100vw - 32px));
          max-height: calc(100vh - 48px);
          overflow: auto;
          background: var(--card-background-color);
          color: var(--primary-text-color);
          border-radius: var(--ha-border-radius-2xl, 28px);
          box-shadow: var(--ha-box-shadow-l, 0 8px 32px rgba(0, 0, 0, 0.3));
          display: flex;
          flex-direction: column;
        }
        header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: var(--ha-space-4) var(--ha-space-4) 0 var(--ha-space-6);
        }
        header h2 {
          margin: 0;
          font-size: var(--ha-font-size-xl, 1.375rem);
          font-weight: var(--ha-font-weight-normal, 400);
        }
        .stepper {
          list-style: none;
          display: flex;
          gap: var(--ha-space-1);
          margin: var(--ha-space-3) var(--ha-space-6) 0;
          padding: 0;
          overflow-x: auto;
        }
        .stepper li {
          flex: 1 1 0;
          min-width: 64px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
          font-size: var(--ha-font-size-s, 0.75rem);
          color: var(--secondary-text-color);
          text-align: center;
        }
        .stepper .dot {
          width: 28px;
          height: 28px;
          border-radius: 14px;
          display: grid;
          place-items: center;
          font-weight: 700;
          background: var(--secondary-background-color);
        }
        .stepper .dot ha-svg-icon {
          --mdc-icon-size: 18px;
        }
        .stepper li.now {
          color: var(--primary-text-color);
          font-weight: var(--ha-font-weight-medium, 500);
        }
        .stepper li.now .dot {
          background: var(--primary-color);
          color: var(--text-primary-color);
        }
        .stepper li.done .dot {
          background: color-mix(in srgb, var(--primary-color) 22%, transparent);
          color: var(--primary-color);
        }
        .body {
          padding: var(--ha-space-4) var(--ha-space-6) var(--ha-space-6);
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
        }
        .step-title {
          margin: 0;
          font-size: var(--ha-font-size-l, 1.125rem);
          font-weight: var(--ha-font-weight-medium, 500);
        }
        .lead {
          margin: 0;
          color: var(--secondary-text-color);
        }
        form {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
        }
        .actions {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: var(--ha-space-2);
          margin-top: var(--ha-space-2);
        }
        .actions .count {
          margin-right: auto;
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 0.75rem);
        }
        .secondary {
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-m, 0.875rem);
        }
        .lookup,
        .who {
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
          min-height: 24px;
        }
        .who {
          flex-wrap: wrap;
          padding: var(--ha-space-3);
          border-radius: var(--ha-border-radius-lg, 12px);
          background: var(--secondary-background-color);
        }
        .good {
          color: var(--success-color);
        }
        .bad {
          color: var(--error-color);
        }
        .guide {
          margin: 0;
          padding-left: 1.4em;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
        }
        .guide li span {
          margin-right: var(--ha-space-2);
        }
        .guide code {
          padding: 2px 6px;
          border-radius: 6px;
          background: var(--secondary-background-color);
        }
        .checks {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
        }
        .checks li {
          display: flex;
          gap: var(--ha-space-3);
          align-items: flex-start;
          padding: var(--ha-space-2) var(--ha-space-3);
          border-radius: var(--ha-border-radius-lg, 12px);
          background: var(--secondary-background-color);
        }
        .checks li.yes ha-svg-icon {
          color: var(--success-color);
        }
        .checks li.no ha-svg-icon {
          color: var(--error-color);
        }
        .checks li.unknown ha-svg-icon {
          color: var(--secondary-text-color);
        }
        .text {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
        .pick {
          display: flex;
          flex-wrap: wrap;
          gap: var(--ha-space-2);
          align-items: center;
        }
        .pick .secondary {
          width: 100%;
        }
        .chip {
          font: inherit;
          border: 1px solid var(--divider-color);
          border-radius: 16px;
          padding: 4px 12px;
          background: none;
          color: var(--primary-text-color);
          cursor: pointer;
        }
        .chip.on {
          background: color-mix(in srgb, var(--primary-color) 18%, transparent);
          border-color: var(--primary-color);
        }
        .switch-row,
        .check-row {
          display: flex;
          align-items: center;
          gap: var(--ha-space-3);
          justify-content: space-between;
        }
        .check-row {
          justify-content: flex-start;
        }
        .field-error {
          color: var(--error-color);
          font-size: var(--ha-font-size-s, 0.75rem);
        }
        .summary {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: var(--ha-space-3);
          border-radius: var(--ha-border-radius-lg, 12px);
          background: var(--secondary-background-color);
          overflow-wrap: anywhere;
        }
        .end {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: var(--ha-space-2);
          padding: var(--ha-space-4) 0;
        }
        .end ha-svg-icon {
          --mdc-icon-size: 48px;
        }
        .end.good ha-svg-icon {
          color: var(--success-color);
        }
        .end.bad ha-svg-icon {
          color: var(--error-color);
        }
        .end h3 {
          margin: 0;
        }
        .center {
          display: grid;
          place-items: center;
          padding: var(--ha-space-8);
        }
        @media (max-width: 600px) {
          :host {
            place-items: end center;
          }
          .sheet {
            width: 100vw;
            max-height: 92vh;
            border-radius: var(--ha-border-radius-2xl, 28px)
              var(--ha-border-radius-2xl, 28px) 0 0;
          }
          .body {
            padding: var(--ha-space-3) var(--ha-space-4) var(--ha-space-6);
          }
          .stepper .label {
            display: none;
          }
          .stepper li {
            min-width: 32px;
          }
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "registry-sign-in-wizard": RegistrySignInWizard;
  }
}

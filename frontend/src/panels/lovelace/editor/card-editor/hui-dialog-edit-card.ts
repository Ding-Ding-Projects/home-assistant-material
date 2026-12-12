import { mdiClose, mdiHelpCircleOutline, mdiShapeOutline } from "@mdi/js";
import deepFreeze from "deep-freeze";
import type { CSSResultGroup, PropertyValues } from "lit";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import memoizeOne from "memoize-one";
import { withLanguageMode } from "../../../../common/language-mode/language-mode";
import type { HASSDomEvent } from "../../../../common/dom/fire_event";
import { fireEvent } from "../../../../common/dom/fire_event";
import { ctrlOrCmdLabel } from "../../../../common/keyboard/ctrl-or-cmd";
import {
  fireRelatedContext,
  type RelatedContextItem,
} from "../../../../data/context";
import { computeRTLDirection } from "../../../../common/util/compute_rtl";
import { stripDefaults } from "../../../../common/util/strip-defaults";
import { withViewTransition } from "../../../../common/util/view-transition";
import "../../../../components/ha-button";
import "../../../../components/ha-alert";
import "../../../../components/ha-dialog";
import "../../../../components/ha-dialog-footer";
import "../../../../components/ha-icon-button";
import "../../../../components/ha-spinner";
import "../../../../components/ha-svg-icon";
import "../../../../components/ha-tooltip";
import type { LovelaceCardConfig } from "../../../../data/lovelace/config/card";
import type { LovelaceSectionConfig } from "../../../../data/lovelace/config/section";
import {
  getCustomCardEntry,
  isCustomType,
  stripCustomPrefix,
} from "../../../../data/lovelace_custom_cards";
import { showConfirmationDialog } from "../../../../dialogs/generic/show-dialog-box";
import type { HassDialog } from "../../../../dialogs/make-dialog-manager";
import { DirtyStateProviderMixin } from "../../../../mixins/dirty-state-provider-mixin";
import {
  haStyleDialog,
  haStyleDialogFixedTop,
  haStyleScrollbar,
} from "../../../../resources/styles";
import type { HomeAssistant } from "../../../../types";
import { fileDownload } from "../../../../util/file_download";
import { showToast } from "../../../../util/toast";
import { showSaveSuccessToast } from "../../../../util/toast-saved-success";
import "../../cards/hui-card";
import { getConfigRelatedContext } from "../../common/get-config-related-context";
import "../../sections/hui-section";
import { getCardDefaultConfig } from "../get-card-default-config";
import { getCardDocumentationURL } from "../get-dashboard-documentation-url";
import type { ConfigChangedEvent } from "../hui-element-editor";
import type { GUIModeChangedEvent } from "../types";
import { cardPreviewNotice } from "./card-preview-notice";
import { findPreviewPart, previewScrollTop } from "./preview-part";
import "./hui-card-element-editor";
import type { HuiCardElementEditor } from "./hui-card-element-editor";
import type { EditCardDialogParams } from "./show-edit-card-dialog";
import type { CardDraft, CardDraftScope } from "./card-drafts";
import {
  canRecoverCardDraft,
  readCardDraft,
  writeCardDraft,
  clearEditorCardDraft,
} from "./card-drafts";
import { KeyboardShortcutMixin } from "../../../../mixins/keyboard-shortcut-mixin";

declare global {
  // for fire event
  interface HASSDomEvents {
    "reload-lovelace": undefined;
  }
  // for add event listener
  interface HTMLElementEventMap {
    "reload-lovelace": HASSDomEvent<undefined>;
  }
}

@customElement("hui-dialog-edit-card")
export class HuiDialogEditCard
  extends DirtyStateProviderMixin<LovelaceCardConfig>()(
    KeyboardShortcutMixin(LitElement)
  )
  implements HassDialog<EditCardDialogParams>
{
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean, reflect: true }) public large = false;

  @state() private _params?: EditCardDialogParams;

  @state() private _open = false;

  @state() private _cardConfig?: LovelaceCardConfig;

  @state() private _sectionConfig?: LovelaceSectionConfig;

  @state() private _saving = false;

  @state() private _pendingDraft?: CardDraft;

  @state() private _draftFailed = false;

  private _draftScope?: CardDraftScope;

  private _writtenDraft?: CardDraft;

  private _recoveredDraft = false;

  @state() private _error?: string;

  @state() private _guiModeAvailable? = true;

  @query("hui-card-element-editor")
  private _cardEditorEl?: HuiCardElementEditor;

  @state() private _GUImode = true;

  @state() private _documentationURL?: string;

  /** On a phone the preview is a short window; this shows it whole. */
  @state() private _previewAll = false;

  @query(".element-preview") private _previewBox?: HTMLElement;

  public async showDialog(params: EditCardDialogParams): Promise<void> {
    this._params = params;
    this._draftScope =
      params.draftScope && this.hass.user?.id && !params.isNew
        ? { ...structuredClone(params.draftScope), userId: this.hass.user.id }
        : undefined;
    this._pendingDraft = this._draftScope
      ? readCardDraft(this._draftScope)
      : undefined;
    this._writtenDraft = undefined;
    this._recoveredDraft = false;
    this._draftFailed = false;
    this._GUImode = true;
    this._guiModeAvailable = true;
    this._open = true;
    this._previewAll = false;

    this._sectionConfig = this._params.sectionConfig;

    this._cardConfig = params.cardConfig;

    this.large = false;
    if (this._cardConfig && !Object.isFrozen(this._cardConfig)) {
      this._cardConfig = deepFreeze(this._cardConfig);
    }
    const effectiveDefaults = this._cardConfig?.type
      ? await getCardDefaultConfig(this._cardConfig.type)
      : undefined;
    const normalize = (config: LovelaceCardConfig) =>
      stripDefaults(config, effectiveDefaults);
    if (params.isNew && this._cardConfig) {
      this._initDirtyTracking({ type: "deep" }, { type: "" }, normalize);
      this._updateDirtyState(this._cardConfig);
    } else {
      this._initDirtyTracking({ type: "deep" }, this._cardConfig, normalize);
    }
  }

  public closeDialog(): boolean {
    if (this.isEffectiveDirtyState) {
      this._confirmCancel();
      return false;
    }
    this._open = false;
    return true;
  }

  private _dialogClosed(): void {
    this._open = false;
    this._params = undefined;
    this._cardConfig = undefined;
    this._error = undefined;
    this._documentationURL = undefined;
    this._updateRelatedContext(undefined);
    fireEvent(this, "dialog-closed", { dialog: this.localName });
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (!this._cardConfig || !changedProps.has("_cardConfig")) {
      return;
    }

    const oldConfig = changedProps.get("_cardConfig") as LovelaceCardConfig;

    if (oldConfig?.type !== this._cardConfig!.type) {
      this._documentationURL = getCardDocumentationURL(
        this.hass,
        this._cardConfig!.type
      );
    }

    this._updateRelatedContext(getConfigRelatedContext(this._cardConfig));
  }

  private _relatedContext?: RelatedContextItem;

  private _updateRelatedContext(context: RelatedContextItem | undefined): void {
    if (
      context?.itemType === this._relatedContext?.itemType &&
      context?.itemId === this._relatedContext?.itemId
    ) {
      return;
    }
    this._relatedContext = context;
    fireRelatedContext(this, context);
  }

  protected render() {
    if (!this._params || !this._cardConfig) {
      return nothing;
    }

    let heading: string;
    if (this._cardConfig.type) {
      let cardName: string | undefined;
      if (isCustomType(this._cardConfig.type)) {
        // prettier-ignore
        cardName = getCustomCardEntry(
          stripCustomPrefix(this._cardConfig.type)
        )?.name;
        // Trim names that end in " Card" so as not to redundantly duplicate it
        if (cardName?.toLowerCase().endsWith(" card")) {
          cardName = cardName.substring(0, cardName.length - 5);
        }
      } else {
        cardName = withLanguageMode(this.hass!.localize)(
          `ui.panel.lovelace.editor.card.${this._cardConfig.type}.name`
        );
      }
      heading = this.hass!.localize(
        "ui.panel.lovelace.editor.edit_card.typed_header",
        { type: cardName }
      );
    } else {
      heading = this.hass!.localize(
        "ui.panel.lovelace.editor.edit_card.header"
      );
    }

    const notice = this._previewNotice(this._cardConfig, this.hass.states);

    return html`
      <ha-dialog
        .open=${this._open}
        .accessibleLabel=${heading}
        .width=${this.large ? "full" : "large"}
        .preventScrimClose=${this.isEffectiveDirtyState}
        @keydown=${this._ignoreKeydown}
        @closed=${this._dialogClosed}
      >
        <ha-icon-button
          slot="headerNavigationIcon"
          @click=${this._cancel}
          .label=${this.hass.localize("ui.common.close")}
          .path=${mdiClose}
        ></ha-icon-button>
        <span
          slot="headerTitle"
          class="title-enlargeable"
          @click=${this._enlarge}
          >${heading}</span
        >
        ${
          this._documentationURL !== undefined
            ? html`
                <ha-icon-button
                  .path=${mdiHelpCircleOutline}
                  slot="headerActionItems"
                  href=${this._documentationURL}
                  .label=${this.hass!.localize("ui.panel.lovelace.menu.help")}
                  target="_blank"
                  rel="noreferrer"
                  dir=${computeRTLDirection(this.hass)}
                ></ha-icon-button>
              `
            : nothing
        }
        ${
          this._pendingDraft && this._draftScope?.userId === this.hass.user?.id
            ? html`
                <ha-alert alert-type="info">
                  ${this.hass.localize("ui.panel.lovelace.editor.edit_card.draft_found")}
                  ${!canRecoverCardDraft(this._pendingDraft, this._params.cardConfig) ? html`<p>${this.hass.localize("ui.panel.lovelace.editor.edit_card.draft_changed")}</p>` : nothing}
                  <ha-button
                    .disabled=${!canRecoverCardDraft(this._pendingDraft, this._params.cardConfig)}
                    @click=${this._recoverDraft}
                    >${this.hass.localize("ui.panel.lovelace.editor.edit_card.draft_recover")}</ha-button
                  >
                  <ha-button appearance="plain" @click=${this._downloadDraft}
                    >${this.hass.localize("ui.panel.lovelace.editor.edit_card.draft_download")}</ha-button
                  >
                  <ha-button appearance="plain" @click=${this._discardDraft}
                    >${this.hass.localize("ui.panel.lovelace.editor.edit_card.draft_discard")}</ha-button
                  >
                </ha-alert>
              `
            : nothing
        }
        ${this._draftFailed ? html`<ha-alert alert-type="warning">${this.hass.localize("ui.panel.lovelace.editor.edit_card.draft_failed")}</ha-alert>` : nothing}
        <div class="content">
          <div class="element-editor ha-scrollbar">
            ${
              notice === "entity_missing"
                ? html`<ha-alert
                    alert-type="error"
                    class="form-notice"
                    .title=${this.hass.localize(
                      "ui.panel.lovelace.editor.edit_card.entity_missing_title"
                    )}
                  >
                    ${this.hass.localize(
                      "ui.panel.lovelace.editor.edit_card.entity_missing",
                      { entity: String(this._cardConfig.entity) }
                    )}
                  </ha-alert>`
                : nothing
            }
            <hui-card-element-editor
              autofocus
              .showStyleTab=${this._cardConfig.type !== "conditional"}
              .showVisibilityTab=${this._cardConfig.type !== "conditional"}
              .sectionConfig=${this._sectionConfig}
              .hass=${this.hass}
              .lovelace=${this._params.lovelaceConfig}
              .value=${this._cardConfig}
              in-dialog
              @config-changed=${this._handleConfigChanged}
              @GUImode-changed=${this._handleGUIModeChanged}
              @editor-save=${this._save}
              @preview-part=${this._showPreviewPart}
            ></hui-card-element-editor>
          </div>
          <div
            class=${`element-preview ha-scrollbar${notice === "entity_missing" ? " missing" : ""}${this._previewAll ? " all" : ""}`}
            id="card-preview"
            role="region"
            aria-label=${this.hass.localize(
              "ui.panel.lovelace.editor.edit_card.preview_label"
            )}
          >
            <div class="preview-bar">
              <span class="preview-bar-text">
                <span class="preview-bar-title"
                  >${this.hass.localize(
                    "ui.panel.lovelace.editor.edit_card.preview_title"
                  )}</span
                >
                <span class="preview-bar-sub"
                  >${this.hass.localize(
                    "ui.panel.lovelace.editor.edit_card.preview_updates"
                  )}</span
                >
              </span>
              <ha-button
                appearance="plain"
                size="small"
                aria-expanded=${this._previewAll ? "true" : "false"}
                aria-controls="card-preview"
                aria-label=${this.hass.localize(
                  this._previewAll
                    ? "ui.panel.lovelace.editor.edit_card.preview_show_less_label"
                    : "ui.panel.lovelace.editor.edit_card.preview_show_all_label"
                )}
                @click=${this._togglePreviewAll}
                >${this.hass.localize(
                  this._previewAll
                    ? "ui.panel.lovelace.editor.edit_card.preview_show_less"
                    : "ui.panel.lovelace.editor.edit_card.preview_show_all"
                )}</ha-button
              >
            </div>
            ${
              notice === "no_entity"
                ? html`<div class="preview-empty" role="status">
                    <ha-svg-icon .path=${mdiShapeOutline}></ha-svg-icon>
                    <span class="preview-empty-title">
                      ${this.hass.localize(
                        "ui.panel.lovelace.editor.edit_card.preview_no_entity_title"
                      )}
                    </span>
                    <span>
                      ${this.hass.localize(
                        "ui.panel.lovelace.editor.edit_card.preview_no_entity"
                      )}
                    </span>
                  </div>`
                : this._sectionConfig
                  ? html`
                      <hui-section
                        .hass=${this.hass}
                        .config=${this._cardConfigInSection(this._cardConfig)}
                        preview
                        class=${this._error ? "blur" : ""}
                      ></hui-section>
                    `
                  : html`
                      <hui-card
                        .hass=${this.hass}
                        .config=${this._cardConfig}
                        preview
                        class=${this._error ? "blur" : ""}
                      ></hui-card>
                    `
            }
            ${
              this._error
                ? html`
                    <ha-spinner
                      .accessibleLabel=${this.hass!.localize(
                        "ui.panel.lovelace.editor.edit_card.preview_error"
                      )}
                    ></ha-spinner>
                  `
                : ``
            }
          </div>
        </div>
        <ha-dialog-footer slot="footer">
          ${
            this._cardConfig !== undefined
              ? html`
                  <ha-button
                    slot="secondaryAction"
                    @click=${this._toggleMode}
                    .disabled=${!this._guiModeAvailable}
                    class="gui-mode-button"
                    id="toggle-editor-mode"
                    appearance="plain"
                  >
                    ${this.hass!.localize(
                      !this._cardEditorEl || this._GUImode
                        ? "ui.panel.lovelace.editor.edit_card.show_code_editor"
                        : "ui.panel.lovelace.editor.edit_card.show_visual_editor"
                    )}
                  </ha-button>
                  <ha-tooltip slot="secondaryAction" for="toggle-editor-mode">
                    ${ctrlOrCmdLabel(this.hass!.localize)}+Shift+Y
                  </ha-tooltip>
                `
              : ""
          }
          <ha-button
            appearance="plain"
            slot="secondaryAction"
            @click=${this._cancel}
          >
            ${this.hass!.localize("ui.common.cancel")}
          </ha-button>
          <ha-button
            slot="primaryAction"
            ?disabled=${!this._canSave || this._saving || !this.isDirtyState}
            @click=${this._save}
            .loading=${this._saving}
          >
            ${this.hass!.localize("ui.common.save")}
          </ha-button>
        </ha-dialog-footer>
      </ha-dialog>
    `;
  }

  private _enlarge() {
    withViewTransition(() => {
      this.large = !this.large;
    });
  }

  private _ignoreKeydown(ev: KeyboardEvent) {
    ev.stopPropagation();
  }

  private _handleConfigChanged(
    ev: HASSDomEvent<ConfigChangedEvent<LovelaceCardConfig>>
  ) {
    const config = deepFreeze(ev.detail.config);
    this._cardConfig = config;
    this._error = ev.detail.error;
    this._guiModeAvailable = ev.detail.guiModeAvailable;
    this._updateDirtyState(config);
    this._persistDraft();
  }

  private _persistDraft() {
    if (
      !this._draftScope ||
      this._draftScope.userId !== this.hass.user?.id ||
      this._pendingDraft ||
      !this._cardConfig ||
      !this._params
    ) {
      return;
    }
    if (!this.isDirtyState) {
      this._clearDraft();
      this._draftFailed = false;
      return;
    }
    const draft = writeCardDraft(
      this._draftScope,
      this._params.cardConfig,
      this._cardConfig
    );
    this._draftFailed = !draft;
    if (draft) this._writtenDraft = draft;
  }

  private async _recoverDraft() {
    if (
      !this._pendingDraft ||
      !this._params ||
      this._draftScope?.userId !== this.hass.user?.id ||
      !canRecoverCardDraft(this._pendingDraft, this._params.cardConfig)
    ) {
      return;
    }
    const draft = this._pendingDraft;
    const current = this._cardConfig;
    if (
      this.isDirtyState &&
      !(await showConfirmationDialog(this, {
        title: this.hass.localize(
          "ui.panel.lovelace.editor.edit_card.draft_recover"
        ),
        text: this.hass.localize(
          "ui.panel.lovelace.editor.edit_card.draft_replace_changes"
        ),
        confirmText: this.hass.localize(
          "ui.panel.lovelace.editor.edit_card.draft_recover"
        ),
        dismissText: this.hass.localize("ui.common.cancel"),
      }))
    ) {
      return;
    }
    if (
      !this._open ||
      this._pendingDraft !== draft ||
      this._cardConfig !== current ||
      this._draftScope?.userId !== this.hass.user?.id
    ) {
      return;
    }
    const config = structuredClone(draft.config);
    deepFreeze(config);
    this._cardConfig = config;
    this._writtenDraft = draft;
    this._pendingDraft = undefined;
    this._recoveredDraft = true;
    this._updateDirtyState(config);
  }

  private _downloadDraft() {
    if (
      !this._pendingDraft ||
      this._draftScope?.userId !== this.hass.user?.id
    ) {
      return;
    }
    const blob = new Blob(
      [JSON.stringify(this._pendingDraft.config, null, 2)],
      { type: "application/json" }
    );
    fileDownload(URL.createObjectURL(blob), "dashboard-card-draft.json");
  }

  private _clearDraft(discardPending = false) {
    if (this._draftScope && this._draftScope.userId === this.hass.user?.id) {
      clearEditorCardDraft(
        this._draftScope,
        this._writtenDraft,
        this._pendingDraft,
        discardPending
      );
    }
    this._pendingDraft = undefined;
    this._writtenDraft = undefined;
  }

  private _discardDraft() {
    this._clearDraft(true);
    if (this.isDirtyState) this._persistDraft();
  }

  private _togglePreviewAll() {
    this._previewAll = !this._previewAll;
    if (!this._previewAll) {
      this._previewBox?.scrollTo({ top: 0 });
    }
  }

  /**
   * Moves the short preview window on a phone to the part of the card a
   * setting changed, so the change can be seen without scrolling.
   */
  private async _showPreviewPart(ev: HASSDomEvent<{ part: string }>) {
    ev.stopPropagation();
    const part = ev.detail.part;
    // Let the preview draw the new settings first.
    await this.updateComplete;
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    const box = this._previewBox;
    if (!box || this._previewAll || box.scrollHeight <= box.clientHeight) {
      return;
    }
    let top = 0;
    if (part) {
      const target = findPreviewPart(box, part);
      if (!target) {
        return;
      }
      const bar = box.querySelector(".preview-bar");
      top = previewScrollTop(
        target.getBoundingClientRect().top,
        box.getBoundingClientRect().top,
        box.scrollTop,
        (bar?.getBoundingClientRect().height ?? 0) + 8
      );
    }
    const root = document.documentElement;
    const still =
      root.hasAttribute("data-a11y-reduce-motion") ||
      root.hasAttribute("data-low-stimulation") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top, behavior: still ? "auto" : "smooth" });
  }

  private _handleGUIModeChanged(ev: HASSDomEvent<GUIModeChangedEvent>): void {
    ev.stopPropagation();
    this._GUImode = ev.detail.guiMode;
    this._guiModeAvailable = ev.detail.guiModeAvailable;
  }

  private _toggleMode(): void {
    withViewTransition(() => {
      this._cardEditorEl?.toggleMode();
    });
  }

  protected supportedShortcutsInInput(): SupportedShortcuts {
    return this._params && this._guiModeAvailable
      ? { Y: () => this._toggleMode() }
      : {};
  }

  private _cardConfigInSection = memoizeOne(
    (cardConfig: LovelaceCardConfig) => {
      const { cards, badges, sections, title, ...containerConfig } = this
        ._sectionConfig as LovelaceSectionConfig;

      return {
        ...containerConfig,
        cards: cardConfig ? [cardConfig] : [],
      };
    }
  );

  private _previewNotice = memoizeOne(
    (config: LovelaceCardConfig | undefined, states: HomeAssistant["states"]) =>
      cardPreviewNotice(config, (entityId) => entityId in states)
  );

  private get _canSave(): boolean {
    if (this._saving) {
      return false;
    }
    if (this._cardConfig === undefined) {
      return false;
    }
    // A card that shows one entity draws nothing until one is picked
    if (
      this._previewNotice(this._cardConfig, this.hass.states) === "no_entity"
    ) {
      return false;
    }
    if (this._cardEditorEl && this._cardEditorEl.hasError) {
      return false;
    }
    return true;
  }

  private async _confirmCancel() {
    // Make sure the open state of this dialog is handled before the open state of confirm dialog
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    const confirm = await showConfirmationDialog(this, {
      title: this.hass!.localize(
        "ui.panel.lovelace.editor.edit_card.unsaved_changes"
      ),
      text: this.hass!.localize(
        "ui.panel.lovelace.editor.edit_card.confirm_cancel"
      ),
      dismissText: this.hass!.localize("ui.common.stay"),
      confirmText: this.hass!.localize("ui.common.leave"),
    });
    if (confirm) {
      this._cancel();
    }
  }

  private _cancel(ev?: Event) {
    if (ev) {
      ev.stopPropagation();
    }
    this._clearDraft();
    this._discardDirtyStateChanges();
    this.closeDialog();
  }

  private async _save(): Promise<void> {
    if (!this._canSave) {
      return;
    }
    if (!this.isDirtyState) {
      this._clearDraft();
      this.closeDialog();
      return;
    }
    this._saving = true;
    try {
      if (
        this._recoveredDraft &&
        this._draftScope?.userId !== this.hass.user?.id
      ) {
        throw new Error(
          this.hass.localize("ui.panel.lovelace.editor.edit_card.draft_changed")
        );
      }
      await this._params!.saveCardConfig(
        this._cardConfig!,
        this._recoveredDraft
      );
      this._clearDraft();
      this._saving = false;
      this._markDirtyStateClean();
      showSaveSuccessToast(this, this.hass);
      this.closeDialog();
    } catch (err: any) {
      showToast(this, {
        message: err.message,
      });
      this._saving = false;
    }
  }

  static get styles(): CSSResultGroup {
    return [
      haStyleDialog,
      haStyleDialogFixedTop,
      haStyleScrollbar,
      css`
        :host {
          --code-mirror-max-height: calc(100vh - 209px);
          /* 68px - header
             69px - footer
             24px - padding-top for #content
             40px - margin-top for mdc-dialog__surface
             8px - spacing under mdc-dialog__surface */
        }

        ha-dialog {
          --dialog-z-index: 6;
          --dialog-content-padding: var(--ha-space-2);
        }

        .content {
          width: 100%;
          max-width: 100%;
        }

        @media all and (max-width: 450px), all and (max-height: 500px) {
          /* overrule the ha-style-dialog max-height on small screens */
          .content {
            width: 100%;
            max-width: 100%;
            gap: var(--ha-space-3);
          }
        }

        @media all and (min-width: 451px) and (min-height: 501px) {
          :host([large]) .content {
            max-width: none;
          }
        }

        .center {
          margin-left: auto;
          margin-right: auto;
        }

        .content {
          display: flex;
          flex-direction: column;
        }

        .content hui-card {
          display: block;
          padding: 4px;
          margin: 0 auto;
          max-width: 390px;
        }
        .content hui-section {
          display: block;
          padding: 4px;
          margin: 0 auto;
          max-width: var(--ha-view-sections-column-max-width, 500px);
        }
        .content .element-editor {
          padding-inline-start: var(--ha-space-1);
          padding-inline-end: var(--ha-space-2);
          margin-bottom: 0;
        }

        @media (min-width: 1000px) {
          .content {
            flex-direction: row;
            max-height: var(--code-mirror-max-height);
          }
          .content > .element-editor {
            padding-inline-end: var(--ha-space-4);
          }
          .content > .element-editor,
          .content > .element-preview {
            flex-basis: 0;
            flex-grow: 1;
            flex-shrink: 1;
            min-width: 0;
            height: auto;
          }
          .content hui-card {
            padding: 8px 10px;
            margin: auto 0px;
            max-width: 500px;
          }
          .content hui-section {
            padding: 8px 10px;
            margin: auto 0px;
            max-width: var(--ha-view-sections-column-max-width, 500px);
          }
        }
        .hidden {
          display: none;
        }
        .element-editor {
          margin-bottom: 8px;
        }
        .blur {
          filter: blur(2px) grayscale(100%);
        }
        .element-preview {
          position: relative;
          height: max-content;
          background: var(--primary-background-color);
          padding: 4px;
          border-radius: var(--ha-border-radius-sm);
        }
        .element-preview.missing {
          outline: 2px solid var(--error-color);
          outline-offset: -2px;
        }
        .preview-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: var(--ha-space-2);
          padding: var(--ha-space-6) var(--ha-space-4);
          text-align: center;
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s);
        }
        .preview-empty ha-svg-icon {
          --mdc-icon-size: 40px;
        }
        .preview-empty-title {
          font-size: var(--ha-font-size-l);
          font-weight: var(--ha-font-weight-medium);
          color: var(--primary-text-color);
        }
        .form-notice {
          display: block;
          margin-bottom: var(--ha-space-2);
        }
        /* On a phone or a narrow window the preview comes first and stays
           pinned while only the form scrolls under it. It is kept compact so
           the form keeps most of the height; Cancel and Save sit in the
           dialog footer, which is outside the scrolling area, so they never
           cover a field. */
        @media (max-width: 999px) {
          .content > .element-preview {
            order: -1;
            position: sticky;
            top: 0;
            z-index: 2;
            max-height: min(35vh, 280px);
            overflow: auto;
            box-shadow: 0 var(--ha-space-2) var(--ha-space-2)
              calc(-1 * var(--ha-space-2)) rgba(0, 0, 0, 0.2);
          }
          /* The label row stays at the top of the short preview window, with
             the button that shows the whole preview. */
          .preview-bar {
            position: sticky;
            top: -4px;
            z-index: 3;
            display: flex;
            align-items: center;
            gap: var(--ha-space-2);
            margin: -4px -4px 0;
            padding: var(--ha-space-1) var(--ha-space-1) var(--ha-space-1)
              var(--ha-space-3);
            background: var(--primary-background-color);
          }
          .preview-bar-text {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
          }
          .preview-bar-title {
            font-size: var(--ha-font-size-s);
            font-weight: var(--ha-font-weight-medium);
            color: var(--secondary-text-color);
          }
          .preview-bar-sub {
            font-size: var(--ha-font-size-s);
            color: var(--secondary-text-color);
            overflow-wrap: anywhere;
          }
          .preview-bar ha-button {
            --ha-button-height: 48px;
            flex: none;
          }
          .element-preview.all .preview-bar {
            position: static;
          }
        }
        .preview-bar {
          display: none;
        }
        .content > .element-preview.all {
          position: static;
          max-height: none;
          overflow: visible;
          box-shadow: none;
        }
        .element-preview ha-spinner {
          top: calc(50% - 24px);
          left: calc(50% - 24px);
          position: absolute;
          z-index: 10;
        }
        hui-card {
          padding-top: 8px;
          margin-bottom: 4px;
          display: block;
          width: 100%;
          box-sizing: border-box;
        }
        .gui-mode-button {
          margin-right: auto;
          margin-inline-end: auto;
          margin-inline-start: initial;
        }
        ha-dialog ha-icon-button[slot="headerActionItems"] {
          color: var(--secondary-text-color);
        }
        .title-enlargeable {
          display: block;
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "hui-dialog-edit-card": HuiDialogEditCard;
  }
}

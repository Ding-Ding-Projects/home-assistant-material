import type { ContextType } from "@lit/context";
import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators";
import { consume } from "../../../common/decorators/consume";
import "../../../components/ha-alert";
import "../../../components/ha-button";
import "../../../components/input/ha-input";
import "../../../components/progress/ha-progress-bar";
import { apiContext, internationalizationContext } from "../../../data/context";
import type {
  PackagePreview,
  PackageReceipt,
} from "../../../data/marketplace/package-link";
import {
  installConfirmedPackage,
  packageLinkError,
  packageRepositoryUrl,
  resolvePackageLink,
} from "../../../data/marketplace/package-link";
import { showConfirmationDialog } from "../../../dialogs/generic/show-dialog-box";

const PREFIX = "ui.panel.marketplace.package_link";

@customElement("ha-marketplace-package-link")
export class HaMarketplacePackageLink extends LitElement {
  @state()
  @consume({ context: internationalizationContext, subscribe: true })
  private _i18n!: ContextType<typeof internationalizationContext>;

  @state()
  @consume({ context: apiContext, subscribe: true })
  private _api!: ContextType<typeof apiContext>;

  @state() private _input = "";
  @state() private _busy?: "checking" | "confirming" | "installing";
  @state() private _error?: ReturnType<typeof packageLinkError>;
  @state() private _packages: PackagePreview[] = [];
  @state() private _selection = 0;
  @state() private _receipt?: PackageReceipt;

  protected render() {
    const t = this._i18n.localize;
    const pkg = this._packages[this._selection];
    const receipt = this._receipt;
    return html`
      ${
        receipt
          ? html`<ha-alert role="status" alert-type="success">
              ${t(`${PREFIX}.installed`, { name: receipt.name, version: receipt.version })}
              ${receipt.restart_required ? t(`${PREFIX}.restart`) : nothing}
              ${t(`${PREFIX}.manage`)}
            </ha-alert>`
          : html`
              <p>${t(`${PREFIX}.intro`)}</p>
              <ha-input
                id="repository"
                label=${t(`${PREFIX}.label`)}
                placeholder="https://github.com/example/packages"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                .value=${this._input}
                .disabled=${!!this._busy}
                @input=${this._changed}
                @keydown=${this._keyDown}
              ></ha-input>
              ${this._error ? html`<ha-alert role="alert" alert-type="error">${t(`${PREFIX}.${this._error}`)}</ha-alert>` : nothing}
              ${
                this._packages.length > 1
                  ? html` <fieldset ?disabled=${!!this._busy}>
                      <legend>${t(`${PREFIX}.choose`)}</legend>
                      ${this._packages.map(
                        (item, i) =>
                          html`<label>
                            <input
                              type="radio"
                              name="package"
                              .checked=${this._selection === i}
                              @change=${() => {
                                this._selection = i;
                              }}
                            />
                            <bdi
                              >${item.title} · ${item.name} ·
                              ${item.version}</bdi
                            >
                          </label>`
                      )}
                    </fieldset>`
                  : nothing
              }
              ${
                pkg
                  ? html` <section aria-live="polite">
                        <strong><bdi>${pkg.title}</bdi></strong>
                        <div>
                          <bdi>${pkg.kind} / ${pkg.name} · ${pkg.version}</bdi>
                        </div>
                        ${pkg.notes ? html`<p dir="auto">${pkg.notes}</p>` : nothing}
                        <details>
                          <summary>SHA-256</summary>
                          <code dir="ltr">${pkg.sha256}</code>
                        </details>
                      </section>
                      <ha-alert alert-type="warning"
                        >${t(`${PREFIX}.trust`)}</ha-alert
                      >`
                  : nothing
              }
              <div role="status">
                ${
                  this._busy
                    ? html`${t(`${PREFIX}.${this._busy}`)}
                        <ha-progress-bar indeterminate></ha-progress-bar>`
                    : nothing
                }
              </div>
            `
      }
      <div class="actions">
        <ha-button
          id="done"
          appearance="plain"
          .disabled=${!!this._busy}
          @click=${this._close}
        >
          ${t(receipt ? "ui.common.close" : "ui.common.cancel")}
        </ha-button>
        ${
          receipt
            ? nothing
            : pkg
              ? html` <ha-button
                  id="install"
                  appearance="accent"
                  .disabled=${!!this._busy}
                  @click=${this._install}
                  >${t(`${PREFIX}.install`)}</ha-button
                >`
              : html` <ha-button
                  id="review"
                  appearance="accent"
                  .disabled=${!!this._busy || !this._input}
                  @click=${this._review}
                  >${t(`${PREFIX}.review`)}</ha-button
                >`
        }
      </div>
    `;
  }

  private _close() {
    this.dispatchEvent(new CustomEvent("package-close"));
  }

  private _changed(ev: Event) {
    this._input = (ev.currentTarget as HTMLInputElement).value;
    this._packages = [];
    this._selection = 0;
    this._error = undefined;
  }

  private _keyDown(ev: KeyboardEvent) {
    if (ev.key === "Enter" && !ev.isComposing) {
      ev.preventDefault();
      ev.stopPropagation();
      if (!this._packages.length) this._review();
    }
  }

  private _progress(stage?: "checking" | "confirming" | "installing") {
    this._busy = stage;
    this.dispatchEvent(new CustomEvent("package-busy", { detail: !!stage }));
  }

  private async _review() {
    if (this._busy) return;
    const url = packageRepositoryUrl(this._input);
    if (!url) {
      this._error = "invalid";
      return;
    }
    this._input = url;
    this._error = undefined;
    this._progress("checking");
    try {
      const { packages } = await resolvePackageLink(this._api, url);
      if (!this.isConnected || this._input !== url) return;
      this._packages = packages;
      this._selection = 0;
      if (!packages.length) this._error = "index";
    } catch (err) {
      this._error = packageLinkError(err);
    } finally {
      this._progress();
    }
  }

  private async _install() {
    const pkg = this._packages[this._selection];
    const url = this._input;
    if (!pkg || this._busy) return;
    const t = this._i18n.localize;
    this._progress("confirming");
    try {
      const confirmed = await showConfirmationDialog(this, {
        title: t(`${PREFIX}.confirm`),
        text: html`<p style="overflow-wrap:anywhere">
            <bdi>${url}</bdi><br /><bdi
              >${pkg.kind} / ${pkg.name} · ${pkg.version}</bdi
            >
          </p>
          ${t(`${PREFIX}.trust`)}`,
        warning: true,
        confirmText: t(`${PREFIX}.accept`),
        dismissText: t("ui.common.cancel"),
      });
      if (
        !confirmed ||
        !this.isConnected ||
        url !== this._input ||
        pkg !== this._packages[this._selection]
      )
        return;
      this._progress("installing");
      this._receipt = await installConfirmedPackage(this._api, url, pkg);
      window.dispatchEvent(new Event("marketplace-package-installed"));
    } catch (err) {
      this._error = packageLinkError(err);
      this._packages = [];
    } finally {
      this._progress();
    }
  }

  static styles = css`
    :host {
      display: grid;
      gap: var(--ha-space-3);
      overflow-wrap: anywhere;
      grid-template-columns: minmax(0, 1fr);
    }
    p {
      margin: 0;
    }
    section {
      background: var(--secondary-background-color);
      border-radius: var(--ha-border-radius-lg);
      padding: var(--ha-space-4);
      display: grid;
      gap: var(--ha-space-2);
      grid-template-columns: minmax(0, 1fr);
    }
    fieldset {
      min-width: 0;
      border: 0;
      padding: 0;
      margin: 0;
    }
    label,
    .actions {
      display: flex;
      align-items: center;
      gap: var(--ha-space-2);
      min-height: 48px;
    }
    summary {
      cursor: pointer;
      line-height: 48px;
    }
    .actions {
      justify-content: flex-end;
      flex-wrap: wrap;
    }
    ha-button {
      --ha-button-height: 48px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-marketplace-package-link": HaMarketplacePackageLink;
  }
}

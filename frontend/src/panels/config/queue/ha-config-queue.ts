import {
  mdiAlertCircleOutline,
  mdiArrowDown,
  mdiArrowUp,
  mdiCheck,
  mdiClose,
  mdiKeyVariant,
  mdiPlay,
  mdiRefresh,
  mdiTrayFull,
} from "@mdi/js";
import type { UnsubscribeFunc } from "home-assistant-js-websocket";
import type { CSSResultGroup, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import {
  mirrorActionQueue,
  watchActionQueueActivity,
} from "../../../common/action-queue/queue-activity-bridge";
import { itemStatusText } from "../../../common/action-queue/queue-text";
import { formatTime } from "../../../common/datetime/format_time";
import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";
import { searchMatcher } from "../../../common/regex/filter";
import type { LocalizeFunc } from "../../../common/translations/localize";
import { searchCountText } from "../../../components/ha-top-bar-search";
import "../../../components/ha-button";
import "../../../components/ha-icon-button";
import "../../../components/ha-spinner";
import "../../../components/ha-svg-icon";
import type {
  ActionQueueSnapshot,
  QueuedAction,
} from "../../../data/action_queue";
import {
  cancelAllQueuedActions,
  cancelQueuedAction,
  isActionQueueLoaded,
  laneLine,
  moveQueuedAction,
  OPEN_QUEUE_STATES,
  removeQueuedAction,
  retryQueuedAction,
  runQueuedActionNow,
  subscribeActionQueue,
} from "../../../data/action_queue";
import {
  showAlertDialog,
  showConfirmationDialog,
  showPromptDialog,
} from "../../../dialogs/generic/show-dialog-box";
import "../../../layouts/hass-subpage";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant } from "../../../types";

/**
 * Settings > System > Queue: every action that waits for another job, what
 * it runs after, and what ran from the queue today.
 * See docs/features/action-queue/README.md.
 */
@customElement("ha-config-queue")
class HaConfigQueue extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean }) public narrow = false;

  @state() private _snapshot?: ActionQueueSnapshot;

  @state() private _failed = false;

  @state() private _filter = "";

  @state() private _busy = new Set<string>();

  private _lang = new LanguageModeController(this);

  private _unsub?: UnsubscribeFunc;

  private _unwatch?: () => void;

  private get _modeLocalize(): LocalizeFunc {
    return this._lang.cachedLocalizer(this.hass.localize);
  }

  private _l = (key: string, values?: Record<string, unknown>): string =>
    this._modeLocalize(
      `ui.panel.config.action_queue.${key}` as never,
      values as never
    ) as string;

  public connectedCallback(): void {
    super.connectedCallback();
    if (this.hass && !this._unsub) {
      this._subscribe();
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._unsub?.();
    this._unsub = undefined;
    this._unwatch?.();
    this._unwatch = undefined;
  }

  protected firstUpdated(): void {
    if (!this._unsub) {
      this._subscribe();
    }
  }

  private _subscribe(): void {
    if (!isActionQueueLoaded(this.hass)) {
      this._failed = true;
      return;
    }
    this._unwatch = watchActionQueueActivity();
    this._unsub = subscribeActionQueue(this.hass.connection, (snapshot) => {
      this._snapshot = snapshot;
      mirrorActionQueue(this.hass, snapshot);
    });
  }

  private _time(value: string | null): string {
    return value
      ? formatTime(new Date(value), this.hass.locale, this.hass.config)
      : "";
  }

  private _matches(item: QueuedAction): boolean {
    return searchMatcher(this._filter)(
      item.title,
      item.kind,
      item.state,
      itemStatusText(this._l, item),
      ...Object.values(item.params).map((value) => String(value))
    );
  }

  protected render(): TemplateResult {
    const items = this._snapshot?.items ?? [];
    const shown = items.filter((item) => this._matches(item));
    return html`
      <hass-subpage
        searchable
        .searchLabel=${this._l("search")}
        .searchValue=${this._filter}
        .searchCountText=${
          this._filter
            ? searchCountText(this._modeLocalize, {
                current: shown.length,
                total: items.length,
              })
            : undefined
        }
        .searchSamples=${items.map((item) => item.title)}
        @top-bar-search-input=${this._filterChanged}
        .hass=${this.hass}
        .narrow=${this.narrow}
        back-path="/config/system"
        .header=${this._l("title")}
      >
        ${
          items.some((item) => ["waiting", "paused"].includes(item.state))
            ? html`<ha-button
                slot="toolbar-icon"
                appearance="plain"
                variant="danger"
                @click=${this._cancelAll}
                >${this._l("cancel_all")}</ha-button
              >`
            : nothing
        }
        <div class="content">
          <p class="intro">${this._l("description")}</p>
          ${
            this._failed
              ? html`<p class="note" role="alert">${this._l("not_loaded")}</p>`
              : !this._snapshot
                ? html`<div class="center">
                    <ha-spinner .ariaLabel=${this._l("loading")}></ha-spinner>
                  </div>`
                : this._renderLists(items, shown)
          }
        </div>
      </hass-subpage>
    `;
  }

  private _renderLists(
    all: QueuedAction[],
    shown: QueuedAction[]
  ): TemplateResult {
    if (!all.length) {
      return html`<div class="empty">
        <ha-svg-icon .path=${mdiTrayFull}></ha-svg-icon>
        <h2>${this._l("empty_title")}</h2>
        <p>${this._l("empty_text")}</p>
      </div>`;
    }
    if (!shown.length) {
      return html`<p class="note" role="status">${this._l("no_match")}</p>`;
    }
    const running = shown.filter((item) => item.state === "running");
    const paused = shown.filter((item) => item.state === "paused");
    const waiting = shown.filter((item) => item.state === "waiting");
    const finished = shown
      .filter((item) => !OPEN_QUEUE_STATES.includes(item.state))
      .sort((a, b) => (b.ended_at ?? "").localeCompare(a.ended_at ?? ""));
    const lanes = [...new Set(waiting.map((item) => item.lane))];
    return html`
      ${this._section("running", running, (item) => this._renderItem(item))}
      ${this._section("needs_you", paused, (item) => this._renderItem(item))}
      ${
        waiting.length
          ? html`<section aria-labelledby="h-waiting">
              <h2 id="h-waiting">${this._l("waiting")}</h2>
              ${lanes.map(
                (lane) => html`
                  ${
                    lanes.length > 1 || lane !== "system"
                      ? html`<h3>${this._l(`lane.${lane}`)}</h3>`
                      : nothing
                  }
                  <ul class="rows">
                    ${waiting
                      .filter((item) => item.lane === lane)
                      .map((item) => this._renderItem(item))}
                  </ul>
                `
              )}
            </section>`
          : nothing
      }
      ${this._section("finished", finished, (item) => this._renderItem(item))}
    `;
  }

  private _section(
    key: string,
    items: QueuedAction[],
    render: (item: QueuedAction) => TemplateResult
  ): TemplateResult | typeof nothing {
    if (!items.length) {
      return nothing;
    }
    return html`<section aria-labelledby="h-${key}">
      <h2 id="h-${key}">${this._l(key)}</h2>
      <ul class="rows">
        ${items.map(render)}
      </ul>
    </section>`;
  }

  private _renderItem(item: QueuedAction): TemplateResult {
    const all = this._snapshot!.items;
    const line = laneLine(all, item.lane).filter(
      (other) => other.state !== "running"
    );
    const index = line.indexOf(item);
    const busy = this._busy.has(item.id);
    const meta =
      item.state === "waiting"
        ? this._l("queued_at", { time: this._time(item.queued_at) })
        : item.state === "running"
          ? this._l("started_at", { time: this._time(item.started_at) })
          : OPEN_QUEUE_STATES.includes(item.state)
            ? this._l("queued_at", { time: this._time(item.queued_at) })
            : this._l("ended", {
                start: this._time(item.started_at ?? item.queued_at),
                end: this._time(item.ended_at),
              });
    return html`<li class="row ${item.state}">
      <div class="lead" aria-hidden="true">
        ${
          item.state === "running"
            ? html`<ha-spinner size="small"></ha-spinner>`
            : item.state === "waiting"
              ? html`<span class="num"
                  >${laneLine(all, item.lane).indexOf(item) + 1}</span
                >`
              : html`<ha-svg-icon
                  .path=${
                    item.state === "paused" || item.state === "failed"
                      ? mdiAlertCircleOutline
                      : item.state === "cancelled"
                        ? mdiClose
                        : mdiCheck
                  }
                ></ha-svg-icon>`
        }
      </div>
      <div class="text">
        <span class="title">${item.title}</span>
        <span class="status">${itemStatusText(this._l, item)}</span>
        <span class="meta">${meta}</span>
      </div>
      <div class="actions">
        ${
          item.state === "waiting"
            ? html`
                <ha-icon-button
                  .path=${mdiArrowUp}
                  .label=${this._l("move_up")}
                  ?disabled=${busy || index <= 0}
                  .item=${item}
                  .direction=${"up"}
                  @click=${this._moveClicked}
                ></ha-icon-button>
                <ha-icon-button
                  .path=${mdiArrowDown}
                  .label=${this._l("move_down")}
                  ?disabled=${busy || index === -1 || index >= line.length - 1}
                  .item=${item}
                  .direction=${"down"}
                  @click=${this._moveClicked}
                ></ha-icon-button>
              `
            : nothing
        }
        ${
          item.state === "paused"
            ? html`
                <ha-button
                  size="s"
                  appearance="filled"
                  ?disabled=${busy}
                  .item=${item}
                  @click=${this._retryClicked}
                >
                  <ha-svg-icon
                    slot="start"
                    .path=${
                      item.paused_because?.kind === "needs_secret"
                        ? mdiKeyVariant
                        : mdiRefresh
                    }
                  ></ha-svg-icon>
                  ${
                    item.paused_because?.kind === "needs_secret"
                      ? this._l("enter_password")
                      : this._l("retry")
                  }
                </ha-button>
                <ha-button
                  size="s"
                  appearance="outlined"
                  ?disabled=${busy}
                  .item=${item}
                  @click=${this._runNowClicked}
                >
                  <ha-svg-icon slot="start" .path=${mdiPlay}></ha-svg-icon>
                  ${this._l("run_now")}
                </ha-button>
              `
            : nothing
        }
        ${
          item.state === "waiting" || item.state === "paused"
            ? html`<ha-button
                size="s"
                appearance="plain"
                ?disabled=${busy}
                .item=${item}
                @click=${this._cancelClicked}
                >${this._l("cancel")}</ha-button
              >`
            : !OPEN_QUEUE_STATES.includes(item.state)
              ? html`<ha-button
                  size="s"
                  appearance="plain"
                  ?disabled=${busy}
                  .item=${item}
                  @click=${this._removeClicked}
                  >${this._l("remove")}</ha-button
                >`
              : nothing
        }
      </div>
    </li>`;
  }

  private _filterChanged(ev: CustomEvent<{ value: string }>): void {
    this._filter = ev.detail.value;
  }

  private async _act(
    item: QueuedAction,
    call: () => Promise<unknown>
  ): Promise<void> {
    this._busy = new Set(this._busy).add(item.id);
    try {
      await call();
    } catch (err: any) {
      showAlertDialog(this, {
        text: this._l("action_failed", { error: err?.message ?? String(err) }),
      });
    } finally {
      const next = new Set(this._busy);
      next.delete(item.id);
      this._busy = next;
    }
  }

  private _move(item: QueuedAction, direction: "up" | "down") {
    this._act(item, () => moveQueuedAction(this.hass, item.id, direction));
  }

  private _cancel(item: QueuedAction) {
    this._act(item, () => cancelQueuedAction(this.hass, item.id));
  }

  private _remove(item: QueuedAction) {
    this._act(item, () => removeQueuedAction(this.hass, item.id));
  }

  private async _askSecret(item: QueuedAction): Promise<string | undefined> {
    if (item.paused_because?.kind !== "needs_secret") {
      return undefined;
    }
    const secret = await showPromptDialog(this, {
      title: this._l("password_title"),
      text: this._l("paused.needs_secret"),
      inputLabel: this._l("password_label"),
      inputType: "password",
      confirmText: this._l("retry"),
      dismissText: this._modeLocalize("ui.common.cancel"),
    });
    return secret ?? "";
  }

  private async _retry(item: QueuedAction) {
    const secret = await this._askSecret(item);
    if (secret === "") {
      return;
    }
    this._act(item, () => retryQueuedAction(this.hass, item.id, secret));
  }

  private async _runNow(item: QueuedAction) {
    const yes = await showConfirmationDialog(this, {
      title: this._l("run_now_title", { title: item.title }),
      text: this._l("run_now_text"),
      confirmText: this._l("run_now"),
      dismissText: this._l("offer.not_now"),
    });
    if (!yes) {
      return;
    }
    const secret = await this._askSecret(item);
    if (secret === "") {
      return;
    }
    this._act(item, () => runQueuedActionNow(this.hass, item.id, secret));
  }

  private async _cancelAll() {
    const count = (this._snapshot?.items ?? []).filter((item) =>
      ["waiting", "paused"].includes(item.state)
    ).length;
    const yes = await showConfirmationDialog(this, {
      title: this._l("cancel_all_title", { count }),
      text: this._l("cancel_all_text"),
      confirmText: this._l("cancel_all"),
      dismissText: this._l("keep"),
      destructive: true,
    });
    if (!yes) {
      return;
    }
    try {
      await cancelAllQueuedActions(this.hass);
    } catch (err: any) {
      showAlertDialog(this, {
        text: this._l("action_failed", { error: err?.message ?? String(err) }),
      });
    }
  }

  private _retryClicked(ev: Event) {
    this._retry(
      (ev.currentTarget as HTMLElement & { item: QueuedAction }).item
    );
  }

  private _runNowClicked(ev: Event) {
    this._runNow(
      (ev.currentTarget as HTMLElement & { item: QueuedAction }).item
    );
  }

  private _cancelClicked(ev: Event) {
    this._cancel(
      (ev.currentTarget as HTMLElement & { item: QueuedAction }).item
    );
  }

  private _removeClicked(ev: Event) {
    this._remove(
      (ev.currentTarget as HTMLElement & { item: QueuedAction }).item
    );
  }

  private _moveClicked(ev: Event) {
    const target = ev.currentTarget as HTMLElement & {
      item: QueuedAction;
      direction: "up" | "down";
    };
    this._move(target.item, target.direction);
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        .content {
          max-width: 980px;
          margin: 0 auto;
          padding: var(--ha-space-4) var(--ha-space-5) var(--ha-space-8);
          box-sizing: border-box;
        }
        .intro,
        .note {
          color: var(--secondary-text-color);
          margin: 0 0 var(--ha-space-4);
        }
        .center {
          display: flex;
          justify-content: center;
          padding: var(--ha-space-8);
        }
        section {
          margin-bottom: var(--ha-space-5);
        }
        h2 {
          margin: 0 0 var(--ha-space-2);
          font-size: var(--ha-font-size-s, 0.8125rem);
          font-weight: 700;
          letter-spacing: var(--ha-reading-letter-spacing, 0.4px);
          text-transform: uppercase;
          color: var(--secondary-text-color);
        }
        h3 {
          margin: var(--ha-space-3) 0 var(--ha-space-2);
          font-size: var(--ha-font-size-m, 0.875rem);
          font-weight: var(--ha-font-weight-medium, 500);
        }
        .rows {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
        }
        .row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: var(--ha-space-3);
          padding: var(--ha-space-3) var(--ha-space-4);
          border-radius: var(--ha-border-radius-xl, 20px);
          background: var(--card-background-color);
          box-shadow: var(--ha-shadow-card);
          transition: transform 0.3s cubic-bezier(0.2, 0, 0, 1);
        }
        .row.running {
          box-shadow: 0 0 0 1.5px
            color-mix(in srgb, var(--primary-color) 60%, transparent);
        }
        .row.paused {
          box-shadow: 0 0 0 1.5px
            color-mix(in srgb, var(--error-color) 60%, transparent);
        }
        .row.failed .lead ha-svg-icon,
        .row.paused .lead ha-svg-icon {
          color: var(--error-color);
        }
        .row.done .lead ha-svg-icon {
          color: var(--success-color);
        }
        .lead {
          flex: none;
          width: 28px;
          display: flex;
          justify-content: center;
        }
        .num {
          width: 28px;
          height: 28px;
          border-radius: 14px;
          display: grid;
          place-items: center;
          font-size: var(--ha-font-size-m, 0.875rem);
          font-weight: 700;
          background: var(--secondary-background-color);
        }
        .text {
          flex: 1 1 240px;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .title {
          font-weight: var(--ha-font-weight-medium, 500);
          overflow-wrap: anywhere;
        }
        .status,
        .meta {
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-m, 0.875rem);
          overflow-wrap: anywhere;
        }
        .meta {
          font-size: var(--ha-font-size-s, 0.75rem);
        }
        .actions {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: var(--ha-space-1);
          margin-left: auto;
        }
        .empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: var(--ha-space-2);
          padding: var(--ha-space-8) var(--ha-space-4);
          color: var(--secondary-text-color);
        }
        .empty ha-svg-icon {
          --mdc-icon-size: 40px;
        }
        .empty h2 {
          text-transform: none;
          font-size: var(--ha-font-size-xl, 1.25rem);
          color: var(--primary-text-color);
          margin: 0;
        }
        @media (max-width: 600px) {
          .content {
            padding: var(--ha-space-3) var(--ha-space-3) var(--ha-space-8);
          }
          .actions {
            margin-left: 40px;
          }
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-queue": HaConfigQueue;
  }
}

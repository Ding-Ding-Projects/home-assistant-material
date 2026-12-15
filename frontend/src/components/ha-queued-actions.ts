import { mdiClockOutline, mdiAlertCircleOutline } from "@mdi/js";
import type { UnsubscribeFunc } from "home-assistant-js-websocket";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import {
  mirrorActionQueue,
  watchActionQueueActivity,
} from "../common/action-queue/queue-activity-bridge";
import { itemStatusText } from "../common/action-queue/queue-text";
import { formatTime } from "../common/datetime/format_time";
import { LanguageModeController } from "../common/language-mode/language-mode-controller";
import { navigate } from "../common/navigate";
import type {
  ActionQueueSnapshot,
  QueuedAction,
  QueuedActionKind,
} from "../data/action_queue";
import {
  cancelQueuedAction,
  isActionQueueLoaded,
  OPEN_QUEUE_STATES,
  placeInLine,
  retryQueuedAction,
  subscribeActionQueue,
} from "../data/action_queue";
import {
  showAlertDialog,
  showPromptDialog,
} from "../dialogs/generic/show-dialog-box";
import type { HomeAssistant } from "../types";
import "./ha-button";
import "./ha-spinner";
import "./ha-svg-icon";

/**
 * The queued actions that belong to one place, for example the queued
 * backups on the Backups page or the queued actions of one app. Each says
 * what it runs after and its place in line, and offers Cancel and Open queue.
 * Draws nothing when no matching action waits.
 */
@customElement("ha-queued-actions")
export class HaQueuedActions extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  /** The kinds of action to show. */
  @property({ attribute: false }) public kinds: QueuedActionKind[] = [];

  /** Optional: only items whose parameters match all of these. */
  @property({ attribute: false }) public params?: Record<string, unknown>;

  @state() private _snapshot?: ActionQueueSnapshot;

  @state() private _busy = new Set<string>();

  private _lang = new LanguageModeController(this);

  private _unsub?: UnsubscribeFunc;

  private _unwatch?: () => void;

  private _l = (key: string, values?: Record<string, unknown>): string =>
    this._lang.cachedLocalizer(this.hass.localize)(
      `ui.panel.config.action_queue.${key}` as never,
      values as never
    ) as string;

  public connectedCallback(): void {
    super.connectedCallback();
    if (this.hass) {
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

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("hass") && !this._unsub && this.isConnected) {
      this._subscribe();
    }
  }

  private _subscribe(): void {
    if (!isActionQueueLoaded(this.hass)) {
      return;
    }
    this._unwatch = watchActionQueueActivity();
    this._unsub = subscribeActionQueue(this.hass.connection, (snapshot) => {
      this._snapshot = snapshot;
      mirrorActionQueue(this.hass, snapshot);
    });
  }

  private _items(): QueuedAction[] {
    return (this._snapshot?.items ?? []).filter(
      (item) =>
        OPEN_QUEUE_STATES.includes(item.state) &&
        this.kinds.includes(item.kind) &&
        Object.entries(this.params ?? {}).every(
          ([key, value]) => item.params[key] === value
        )
    );
  }

  protected render(): TemplateResult | typeof nothing {
    const items = this._items();
    if (!items.length) {
      return nothing;
    }
    return html`<ul class="items" aria-live="polite">
      ${items.map((item) => this._renderItem(item))}
    </ul>`;
  }

  private _renderItem(item: QueuedAction): TemplateResult {
    const all = this._snapshot!.items;
    const place = placeInLine(all, item);
    const queuedAt = formatTime(
      new Date(item.queued_at),
      this.hass.locale,
      this.hass.config
    );
    const busy = this._busy.has(item.id);
    return html`<li class="item ${item.state}" role="status">
      <div class="head">
        ${
          item.state === "running"
            ? html`<ha-spinner size="small"></ha-spinner>`
            : html`<ha-svg-icon
                .path=${item.state === "paused" ? mdiAlertCircleOutline : mdiClockOutline}
              ></ha-svg-icon>`
        }
        <span class="title">${item.title}</span>
        ${
          item.state === "waiting"
            ? html`<span class="place">${this._l("place", { place })}</span>`
            : nothing
        }
      </div>
      <p class="status">
        ${itemStatusText(this._l, item)}
        ${
          item.state === "waiting"
            ? html` · ${this._l("queued_at", { time: queuedAt })}`
            : nothing
        }
      </p>
      <div class="actions">
        ${
          item.state === "paused" &&
          item.paused_because?.kind !== "needs_secret"
            ? html`<ha-button
                size="s"
                appearance="filled"
                ?disabled=${busy}
                .item=${item}
                @click=${this._retryClicked}
                >${this._l("retry")}</ha-button
              >`
            : nothing
        }
        ${
          item.state === "paused" &&
          item.paused_because?.kind === "needs_secret"
            ? html`<ha-button
                size="s"
                appearance="filled"
                ?disabled=${busy}
                .item=${item}
                @click=${this._passwordClicked}
                >${this._l("enter_password")}</ha-button
              >`
            : nothing
        }
        ${
          item.state !== "running"
            ? html`<ha-button
                size="s"
                appearance="plain"
                ?disabled=${busy}
                .item=${item}
                @click=${this._cancelClicked}
                >${this._l("cancel")}</ha-button
              >`
            : nothing
        }
        <ha-button size="s" appearance="plain" @click=${this._openQueue}
          >${this._l("open_queue")}</ha-button
        >
      </div>
    </li>`;
  }

  private async _run(item: QueuedAction, call: () => Promise<unknown>) {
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

  private _cancel(item: QueuedAction) {
    this._run(item, () => cancelQueuedAction(this.hass, item.id));
  }

  private _retry(item: QueuedAction) {
    this._run(item, () => retryQueuedAction(this.hass, item.id));
  }

  /** A paused restore waits for its password, which is never kept. */
  private async _enterPassword(item: QueuedAction) {
    const secret = await showPromptDialog(this, {
      title: this._l("password_title"),
      text: this._l("paused.needs_secret"),
      inputLabel: this._l("password_label"),
      inputType: "password",
      confirmText: this._l("retry"),
    });
    if (!secret) {
      return;
    }
    this._run(item, () => retryQueuedAction(this.hass, item.id, secret));
  }

  private _passwordClicked(ev: Event) {
    this._enterPassword(
      (ev.currentTarget as HTMLElement & { item: QueuedAction }).item
    );
  }

  private _openQueue() {
    navigate("/config/queue");
  }

  private _retryClicked(ev: Event) {
    this._retry(
      (ev.currentTarget as HTMLElement & { item: QueuedAction }).item
    );
  }

  private _cancelClicked(ev: Event) {
    this._cancel(
      (ev.currentTarget as HTMLElement & { item: QueuedAction }).item
    );
  }

  static styles: CSSResultGroup = css`
    :host {
      display: block;
    }
    .items {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-2);
    }
    .item {
      border-radius: var(--ha-border-radius-xl, 20px);
      padding: var(--ha-space-3) var(--ha-space-4);
      background: color-mix(
        in srgb,
        var(--warning-color) 14%,
        var(--card-background-color)
      );
      box-shadow: 0 0 0 1.5px
        color-mix(in srgb, var(--warning-color) 50%, transparent);
      animation: item-in 0.28s cubic-bezier(0.2, 0, 0, 1);
    }
    .item.running {
      background: color-mix(
        in srgb,
        var(--primary-color) 14%,
        var(--card-background-color)
      );
      box-shadow: 0 0 0 1.5px
        color-mix(in srgb, var(--primary-color) 55%, transparent);
    }
    .item.paused {
      background: color-mix(
        in srgb,
        var(--error-color) 12%,
        var(--card-background-color)
      );
      box-shadow: 0 0 0 1.5px
        color-mix(in srgb, var(--error-color) 55%, transparent);
    }
    .head {
      display: flex;
      align-items: center;
      gap: var(--ha-space-2);
      font-weight: var(--ha-font-weight-medium, 500);
      min-width: 0;
    }
    .head ha-svg-icon {
      --mdc-icon-size: 20px;
      color: var(--warning-color);
      flex: none;
    }
    .paused .head ha-svg-icon {
      color: var(--error-color);
    }
    .title {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .place {
      flex: none;
      font-size: var(--ha-font-size-s, 0.75rem);
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--warning-color) 25%, transparent);
      white-space: nowrap;
    }
    .status {
      margin: var(--ha-space-1) 0 0;
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-m, 0.875rem);
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ha-space-1);
      margin-top: var(--ha-space-1);
    }
    @keyframes item-in {
      from {
        opacity: 0;
        transform: translateY(6px) scale(0.98);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .item {
        animation: none;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-queued-actions": HaQueuedActions;
  }
}

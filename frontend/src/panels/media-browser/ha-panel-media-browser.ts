import {
  mdiAlphaABoxOutline,
  mdiDotsVertical,
  mdiGrid,
  mdiListBoxOutline,
  mdiUpload,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { storage } from "../../common/decorators/storage";
import type { HASSDomEvent } from "../../common/dom/fire_event";
import { fireEvent } from "../../common/dom/fire_event";
import { pickFilesToAdd } from "../../common/file-drop/add-media";
import { MEDIA_LIBRARY_CHANGED_EVENT } from "../../common/file-drop/drop-upload-queue";
import { navigate } from "../../common/navigate";
import "../../components/ha-dropdown";
import "../../components/ha-dropdown-item";
import "../../components/ha-icon-button";
import "../../components/ha-icon-button-arrow-prev";
import "../../components/ha-tab-group";
import "../../components/ha-tab-group-tab";
import "../../components/ha-top-app-bar-fixed";
import { searchCountText } from "../../components/ha-top-bar-search";
import { LanguageModeController } from "../../common/language-mode/language-mode-controller";
import {
  renderStackedLabel,
  stackedLabelStyles,
} from "../../common/language-mode/stacked-label";
import "../../components/media-player/ha-media-manage-button";
import "../../components/media-player/ha-media-player-browse";
import type {
  HaMediaPlayerBrowse,
  MediaPlayerItemId,
} from "../../components/media-player/ha-media-player-browse";
import {
  getEntityIdFromCameraMediaSource,
  isCameraMediaSource,
} from "../../data/camera";
import type {
  MediaPickedEvent,
  MediaPlayerItem,
  MediaPlayerLayoutType,
} from "../../data/media-player";
import { BROWSER_PLAYER, mediaPlayerPlayMedia } from "../../data/media-player";
import type { ResolvedMediaSource } from "../../data/media_source";
import { resolveMediaSource } from "../../data/media_source";
import { showAlertDialog } from "../../dialogs/generic/show-dialog-box";
import { haStyle } from "../../resources/styles";
import type { LocalizeFunc } from "../../common/translations/localize";
import type { HomeAssistant, Route } from "../../types";
import "./ha-bar-media-player";
import "./linked/ha-linked-media";
import type { HaLinkedMedia } from "./linked/ha-linked-media";
import type { BarMediaPlayer } from "./ha-bar-media-player";
import { showWebBrowserPlayMediaDialog } from "./show-media-player-dialog";
import type { HaDropdownSelectEvent } from "../../components/ha-dropdown";

const createMediaPanelUrl = (entityId: string, items: MediaPlayerItemId[]) => {
  let path = `/media-browser/${entityId}`;
  for (const item of items.slice(1)) {
    path +=
      "/" +
      encodeURIComponent(`${item.media_content_type},${item.media_content_id}`);
  }
  return path;
};

@customElement("ha-panel-media-browser")
class PanelMediaBrowser extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean, reflect: true }) public narrow = false;

  @property({ attribute: false }) public route!: Route;

  @state() _currentItem?: MediaPlayerItem;

  @state()
  @storage({
    key: "mediaBrowserPreferredLayout",
    state: true,
    subscribe: false,
  })
  private _preferredLayout: MediaPlayerLayoutType = "auto";

  private _navigateIds: MediaPlayerItemId[] = [
    {
      media_content_id: undefined,
      media_content_type: undefined,
    },
  ];

  @state()
  @storage({
    key: "mediaBrowseEntityId",
    state: true,
    subscribe: false,
  })
  private _entityId = BROWSER_PLAYER;

  @query("ha-media-player-browse") private _browser!: HaMediaPlayerBrowse;

  @query("ha-bar-media-player") private _player!: BarMediaPlayer;

  @query("ha-linked-media") private _linked?: HaLinkedMedia;

  /** My media is the media browser; Linked lists files that live at a web address. */
  @state()
  @storage({
    key: "mediaBrowserTab",
    state: true,
    subscribe: false,
  })
  private _tab: "mine" | "linked" = "mine";

  @state() private _linkedFilter = "";

  @state() private _linkedSearchOpen = false;

  // Draws the tabs again when the language mode changes.
  private _lang = new LanguageModeController(this);

  private get _modeLocalize(): LocalizeFunc {
    return this._lang.cachedLocalizer(this.hass.localize);
  }

  public connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener(MEDIA_LIBRARY_CHANGED_EVENT, this._libraryChanged);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener(
      MEDIA_LIBRARY_CHANGED_EVENT,
      this._libraryChanged
    );
  }

  // Files dropped on the window landed in the library: show them.
  private _libraryChanged = () => {
    this._browser?.refresh();
  };

  protected render(): TemplateResult {
    return html`
      <ha-top-app-bar-fixed
        .narrow=${this.narrow}
        .summary=${
          this._currentItem
            ? undefined
            : this.hass.localize("ui.panel.media-browser.summary")
        }
      >
        ${
          this._navigateIds.length > 1
            ? html`
                <ha-icon-button-arrow-prev
                  slot="navigationIcon"
                  @click=${this._goBack}
                ></ha-icon-button-arrow-prev>
              `
            : nothing
        }
        <h1 class="page-title" slot="title">
          ${
            !this._currentItem
              ? this.hass.localize(
                  "ui.components.media-browser.media-player-browser"
                )
              : this._currentItem.title
          }
        </h1>
        ${
          this._tab === "linked"
            ? html`<ha-top-bar-search
                slot="actionItems"
                .localize=${this.hass.localize}
                .label=${this._modeLocalize(
                  "ui.panel.media-browser.linked.search"
                )}
                .value=${this._linkedFilter}
                .open=${this._linkedSearchOpen}
                .wide=${!this.narrow}
                .patternSamples=${this._linked?.searchSamples}
                .countText=${
                  this._linkedFilter
                    ? searchCountText(this.hass.localize, {
                        current: this._linked?.shownCount ?? 0,
                        total: this._linked?.searchSamples.length ?? 0,
                      })
                    : undefined
                }
                @top-bar-search-open=${this._openLinkedSearch}
                @top-bar-search-close=${this._closeLinkedSearch}
                @top-bar-search-input=${this._linkedSearchInput}
              ></ha-top-bar-search>`
            : nothing
        }
        <ha-media-manage-button
          slot="actionItems"
          .currentItem=${this._currentItem}
          @media-refresh=${this._refreshMedia}
        ></ha-media-manage-button>
        ${
          this.hass.user?.is_admin && !this.narrow
            ? html`<ha-icon-button
                slot="actionItems"
                .label=${this.hass.localize("ui.drop_upload.add_media")}
                .path=${mdiUpload}
                @click=${this._addMedia}
              ></ha-icon-button>`
            : nothing
        }
        <ha-dropdown slot="actionItems" @wa-select=${this._handleMenuAction}>
          <ha-icon-button
            slot="trigger"
            .label=${this.hass.localize("ui.common.menu")}
            .path=${mdiDotsVertical}
          ></ha-icon-button>
          ${
            this.hass.user?.is_admin && this.narrow
              ? html`<ha-dropdown-item value="upload">
                  ${this.hass.localize("ui.drop_upload.add_media")}
                  <ha-svg-icon slot="icon" .path=${mdiUpload}></ha-svg-icon>
                </ha-dropdown-item>`
              : nothing
          }
          <ha-dropdown-item
            value="auto"
            class=${
              this._preferredLayout === "auto" ? "selected_menu_item" : ""
            }
          >
            ${this.hass.localize("ui.components.media-browser.auto")}
            <ha-svg-icon slot="icon" .path=${mdiAlphaABoxOutline}></ha-svg-icon>
          </ha-dropdown-item>
          <ha-dropdown-item
            value="grid"
            class=${
              this._preferredLayout === "grid" ? "selected_menu_item" : ""
            }
          >
            ${this.hass.localize("ui.components.media-browser.grid")}
            <ha-svg-icon slot="icon" .path=${mdiGrid}></ha-svg-icon>
          </ha-dropdown-item>
          <ha-dropdown-item
            value="list"
            class=${
              this._preferredLayout === "list" ? "selected_menu_item" : ""
            }
          >
            ${this.hass.localize("ui.components.media-browser.list")}
            <ha-svg-icon slot="icon" .path=${mdiListBoxOutline}></ha-svg-icon>
          </ha-dropdown-item>
        </ha-dropdown>
        ${
          this._navigateIds.length === 1
            ? html`<ha-tab-group @wa-tab-show=${this._tabChanged}>
                <ha-tab-group-tab
                  slot="nav"
                  panel="mine"
                  .active=${this._tab === "mine"}
                  >${renderStackedLabel(
                    this._modeLocalize("ui.panel.media-browser.tabs.mine")
                  )}</ha-tab-group-tab
                >
                <ha-tab-group-tab
                  slot="nav"
                  panel="linked"
                  .active=${this._tab === "linked"}
                  >${renderStackedLabel(
                    this._modeLocalize("ui.panel.media-browser.tabs.linked")
                  )}</ha-tab-group-tab
                >
              </ha-tab-group>`
            : nothing
        }
        ${
          this._tab === "linked" && this._navigateIds.length === 1
            ? html`<ha-linked-media
                .hass=${this.hass}
                .filter=${this._linkedFilter}
                @linked-shown-changed=${this._linkedShownChanged}
              ></ha-linked-media>`
            : html`<ha-media-player-browse
                class=${this._navigateIds.length === 1 ? "with-tabs" : ""}
                .entityId=${this._entityId}
                .navigateIds=${this._navigateIds}
                .preferredLayout=${this._preferredLayout}
                @media-picked=${this._mediaPicked}
                @media-browsed=${this._mediaBrowsed}
              ></ha-media-player-browse>`
        }
      </ha-top-app-bar-fixed>
      <ha-bar-media-player
        .hass=${this.hass}
        .entityId=${this._entityId}
        .narrow=${this.narrow}
        @player-picked=${this._playerPicked}
      ></ha-bar-media-player>
    `;
  }

  private _tabChanged(ev: CustomEvent<{ name: string }>) {
    const tab = ev.detail.name === "linked" ? "linked" : "mine";
    if (tab !== this._tab) {
      this._tab = tab;
      this._linkedFilter = "";
      this._linkedSearchOpen = false;
    }
  }

  private _openLinkedSearch() {
    this._linkedSearchOpen = true;
  }

  private _closeLinkedSearch() {
    this._linkedSearchOpen = false;
    this._linkedFilter = "";
  }

  private _linkedSearchInput(ev: CustomEvent<{ value: string }>) {
    this._linkedFilter = ev.detail.value;
  }

  // The count in the search field follows the rows the list shows.
  private _linkedShownChanged() {
    this.requestUpdate();
  }

  private _addMedia() {
    void pickFilesToAdd();
  }

  private _handleMenuAction(ev: HaDropdownSelectEvent) {
    const value = ev.detail.item.value;

    if (value === "upload") {
      this._addMedia();
      return;
    }

    if (["auto", "grid", "list"].includes(value)) {
      this._preferredLayout = value as MediaPlayerLayoutType;
    }
  }

  public willUpdate(changedProps: PropertyValues<this>): void {
    super.willUpdate(changedProps);

    if (
      !this.hasUpdated &&
      this._entityId !== BROWSER_PLAYER &&
      !(this._entityId in this.hass.states)
    ) {
      this._entityId = BROWSER_PLAYER;
    }

    if (!changedProps.has("route")) {
      return;
    }

    if (this.route.path === "") {
      navigate(`/media-browser/${this._entityId}${location.search}`, {
        replace: true,
        keepDialogs: true,
      });
      return;
    }

    const [routePlayer, ...navigateIdsEncoded] = this.route.path
      .substring(1)
      .split("/");

    if (routePlayer !== this._entityId) {
      // Detect if picked player doesn't exist (anymore)
      // Can happen if URL bookmarked or stored in local storage
      if (
        routePlayer !== BROWSER_PLAYER &&
        this.hass.states[routePlayer] === undefined
      ) {
        navigate(`/media-browser/${BROWSER_PLAYER}`, { replace: true });
        showAlertDialog(this, {
          text: this.hass.localize(
            "ui.panel.media-browser.error.player_not_exist",
            {
              name: routePlayer,
            }
          ),
        });
        return;
      }
      this._entityId = routePlayer;
    }

    this._navigateIds = [
      {
        media_content_type: undefined,
        media_content_id: undefined,
      },
      ...navigateIdsEncoded.map((navigateId) => {
        const decoded = decodeURIComponent(navigateId);
        // Don't use split because media_content_id could contain commas
        const delimiter = decoded.indexOf(",");
        return {
          media_content_type: decoded.substring(0, delimiter),
          media_content_id: decoded.substring(delimiter + 1),
        };
      }),
    ];
    this._currentItem = undefined;
  }

  private _goBack() {
    navigate(
      createMediaPanelUrl(this._entityId, this._navigateIds.slice(0, -1))
    );
  }

  private _mediaBrowsed(ev: { detail: HASSDomEvents["media-browsed"] }) {
    if (ev.detail.ids === this._navigateIds) {
      this._currentItem = ev.detail.current;
      return;
    }

    navigate(createMediaPanelUrl(this._entityId, ev.detail.ids), {
      replace: ev.detail.replace,
    });
  }

  private async _mediaPicked(
    ev: HASSDomEvent<MediaPickedEvent>
  ): Promise<void> {
    const item = ev.detail.item;

    if (this._entityId !== BROWSER_PLAYER) {
      this._player.showResolvingNewMediaPicked();
      try {
        await mediaPlayerPlayMedia(
          this.hass,
          this._entityId,
          item.media_content_id,
          item.media_content_type
        );
      } catch (_err) {
        this._player.hideResolvingNewMediaPicked();
      }
      return;
    }

    // We won't cancel current media being played if we're going to
    // open a camera.
    if (isCameraMediaSource(item.media_content_id)) {
      fireEvent(this, "hass-more-info", {
        entityId: getEntityIdFromCameraMediaSource(item.media_content_id),
      });
      return;
    }

    this._player.showResolvingNewMediaPicked();
    let resolvedUrl: ResolvedMediaSource;
    try {
      resolvedUrl = await resolveMediaSource(this.hass, item.media_content_id);
    } catch (err: any) {
      showAlertDialog(this, {
        title: this.hass.localize(
          "ui.components.media-browser.media_browsing_error"
        ),
        text: err.message,
      });
      this._player.hideResolvingNewMediaPicked();
      return;
    }

    if (resolvedUrl.mime_type.startsWith("audio/")) {
      this._player.playItem(item, resolvedUrl);
      return;
    }

    showWebBrowserPlayMediaDialog(this, {
      sourceUrl: resolvedUrl.url,
      sourceType: resolvedUrl.mime_type,
      title: item.title,
      can_play: item.can_play,
    });
    this._player.hideResolvingNewMediaPicked();
  }

  private _playerPicked(ev) {
    const entityId: string = ev.detail.entityId;
    if (entityId === this._entityId) {
      return;
    }
    navigate(createMediaPanelUrl(entityId, this._navigateIds));
  }

  private _refreshMedia() {
    this._browser?.refresh();
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      stackedLabelStyles,
      css`
        ha-tab-group {
          border-bottom: 1px solid var(--divider-color);
        }

        /* The tabs take 48 px of the height the browser is given. */
        ha-media-player-browse.with-tabs {
          height: calc(
            100vh -
              (
                152px + var(--ha-page-footer-height, 40px) +
                  var(--total-top-app-bar-height, var(--header-height, 0px)) +
                  var(--safe-area-inset-top, 0px) +
                  var(--safe-area-inset-bottom, 0px)
              )
          );
        }

        :host([narrow]) ha-media-player-browse.with-tabs {
          height: calc(
            100vh -
              (
                140px +
                  var(--total-top-app-bar-height, var(--header-height, 0px)) +
                  var(--safe-area-inset-top, 0px) +
                  var(--safe-area-inset-bottom, 0px)
              )
          );
        }

        ha-linked-media {
          padding-bottom: 104px;
        }

        ha-media-manage-button {
          --mdc-theme-primary: var(--app-header-text-color);
        }

        /* The header is as tall as its title needs, so the page is sized from
           the measured height the bar publishes. */
        ha-media-player-browse {
          height: calc(
            100vh -
              (
                104px + var(--ha-page-footer-height, 40px) +
                  var(--total-top-app-bar-height, var(--header-height, 0px)) +
                  var(--safe-area-inset-top, 0px) +
                  var(--safe-area-inset-bottom, 0px)
              )
          );
        }

        :host([narrow]) ha-media-player-browse {
          height: calc(
            100vh -
              (
                92px +
                  var(--total-top-app-bar-height, var(--header-height, 0px)) +
                  var(--safe-area-inset-top, 0px) +
                  var(--safe-area-inset-bottom, 0px)
              )
          );
        }

        .page-title {
          font-size: inherit;
          margin: inherit;
          line-height: inherit;
        }

        .selected_menu_item {
          color: var(--primary-color);
        }

        .selected_menu_item ha-svg-icon {
          color: currentColor;
        }

        /* The player is a rounded card docked 12 px in from the sides and
           8 px above whatever is below it. */
        ha-bar-media-player {
          position: fixed;
          bottom: calc(8px + var(--safe-area-inset-bottom, 0px));
          width: calc(
            var(--ha-top-app-bar-width, 100%) -
              24px - var(--safe-area-inset-right, 0px)
          );
        }
        /* Wide pages draw a footer line; the card sits above it, not over it. */
        :host(:not([narrow])) ha-bar-media-player {
          bottom: calc(
            8px + var(--ha-page-footer-height, 40px) +
              var(--safe-area-inset-bottom, 0px)
          );
        }
        :host([narrow]) ha-bar-media-player {
          width: calc(
            var(--ha-top-app-bar-width, 100%) -
              24px - var(--safe-area-inset-left, 0px) - var(
                --safe-area-inset-right,
                0px
              )
          );
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-panel-media-browser": PanelMediaBrowser;
  }
}

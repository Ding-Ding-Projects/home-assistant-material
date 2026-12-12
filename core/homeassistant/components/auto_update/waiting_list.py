"""Updates that wait for a backup or another update, then start by themselves.

An update that is asked for while a backup is being made, uploaded or restored,
or while another update installs, goes on this list instead of being refused.
The list is kept by the server and stored, so it keeps going without any
browser and after Core restarts. Entries start one at a time, in the order they
were added, once nothing has been running for a short while.

When the Supervisor still answers that it is busy, the entry is tried again
every minute for up to an hour. Any other refusal marks the entry as failed
with the answer; adding it again tries again.
"""

from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta
import logging
import re
from typing import Any

import probatio

from homeassistant.components import websocket_api
from homeassistant.components.update import (
    ATTR_IN_PROGRESS,
    ATTR_SKIPPED_VERSION,
    DOMAIN as UPDATE_DOMAIN,
    SERVICE_INSTALL,
    UpdateEntityFeature,
)
from homeassistant.const import (
    ATTR_ENTITY_ID,
    ATTR_SUPPORTED_FEATURES,
    EVENT_STATE_CHANGED,
    STATE_ON,
)
from homeassistant.core import (
    CALLBACK_TYPE,
    EventStateChangedData,
    HomeAssistant,
    callback,
)
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from homeassistant.util.hass_dict import HassKey

_LOGGER = logging.getLogger(__name__)

DATA_WAITING_LIST: HassKey["WaitingList"] = HassKey("auto_update_waiting_list")
STORAGE_KEY = "auto_update.waiting_list"
STORAGE_VERSION = 1
BACKUP_DOMAIN = "backup"

# How often the list looks again while it holds entries.
CHECK_INTERVAL = timedelta(seconds=15)
# How long nothing may run before the next entry starts.
SETTLE = timedelta(seconds=30)
# A busy answer is tried again this often, for at most this long.
BUSY_RETRY = timedelta(minutes=1)
BUSY_GIVE_UP = timedelta(hours=1)
# An entry whose update entity stays missing this long leaves the list.
MISSING_GIVE_UP = timedelta(minutes=30)
# Starts that a restart cut off before the result was known.
MAX_RESTARTS = 3
MAX_ENTRIES = 50

# The same "not now" answers that the page treats as busy.
BUSY_ANSWER = re.compile(
    r"not ready|try again later|is busy|already (?:running|in progress)"
    r"|another (?:job|update|backup|operation)|wait until|job is running"
    r"|backup manager busy",
    re.IGNORECASE,
)

STATE_WAITING = "waiting"
STATE_STARTING = "starting"
STATE_FAILED = "failed"

AFTER_BACKUP = "backup"
AFTER_UPDATE = "update"
AFTER_NOTHING = "nothing"


def is_busy_answer(message: str) -> bool:
    """Whether a refusal only means "not now"."""
    return bool(BUSY_ANSWER.search(message))


class WaitingListError(Exception):
    """An entry could not be added."""

    def __init__(self, code: str, message: str) -> None:
        """Keep a code for the page and a message for people."""
        super().__init__(message)
        self.code = code


class WaitingList:
    """Hold the updates that wait, and start them one at a time."""

    def __init__(
        self,
        hass: HomeAssistant,
        applied: Callable[[str, str | None], Awaitable[bool]],
    ) -> None:
        """Start with an empty list; `applied` waits for an install to land."""
        self.hass = hass
        self._applied = applied
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.entries: list[dict[str, Any]] = []
        self._listeners: list[Callable[[], None]] = []
        self._unsub_check: CALLBACK_TYPE | None = None
        self._quiet_since: datetime | None = None
        self._missing_since: dict[str, datetime] = {}
        self._blocker: dict[str, Any] | None = None
        self._running = False
        self._started = False

    async def async_load(self) -> None:
        """Read the stored list; starts cut off by a restart wait again."""
        data = await self._store.async_load() or {}
        entries = data.get("entries") or []
        self.entries = [entry for entry in entries if isinstance(entry, dict)]
        for entry in self.entries:
            if entry.get("state") == STATE_STARTING:
                # The result is judged once Core has started: an update that
                # landed leaves the list, any other waits again.
                entry["state"] = STATE_WAITING
                entry["restarted"] = True
                entry["restarts"] = entry.get("restarts", 0) + 1

    @callback
    def async_started(self) -> None:
        """Core has started: the list may run."""
        self._started = True
        self._schedule(timedelta(0))

    # Reading and changing the list.

    @callback
    def async_info(self) -> dict[str, Any]:
        """The list and what it waits for, for the page."""
        self._blocker = self._find_blocker()
        return {
            "entries": [dict(entry) for entry in self.entries],
            "blocker": self._blocker,
            "quiet_since": self._quiet_since.isoformat()
            if self._quiet_since and not self._blocker
            else None,
        }

    def get(self, entity_id: str) -> dict[str, Any] | None:
        """The entry of an update entity, if it is on the list."""
        return next(
            (entry for entry in self.entries if entry["entity_id"] == entity_id),
            None,
        )

    async def async_add(self, entity_id: str, backup: bool) -> dict[str, Any]:
        """Put an update on the list, or try a failed one again."""
        state = self.hass.states.get(entity_id)
        if state is None or state.domain != UPDATE_DOMAIN:
            raise WaitingListError("not_found", f"{entity_id} is not an update")
        attrs = state.attributes
        if not attrs.get(ATTR_SUPPORTED_FEATURES, 0) & UpdateEntityFeature.INSTALL:
            raise WaitingListError(
                "not_installable", f"{entity_id} can't be installed from here"
            )
        if state.state != STATE_ON:
            raise WaitingListError("up_to_date", f"{entity_id} is up to date")
        if attrs.get(ATTR_IN_PROGRESS):
            raise WaitingListError("installing", f"{entity_id} is installing now")
        now = dt_util.utcnow()
        blocker = self._find_blocker()
        existing = self.get(entity_id)
        if existing is not None:
            if existing["state"] == STATE_STARTING:
                raise WaitingListError("installing", f"{entity_id} is starting now")
            existing.update(
                state=STATE_WAITING,
                backup=backup,
                error=None,
                busy_since=None,
                next_try=None,
                restarts=0,
                restarted=False,
            )
            entry = existing
        else:
            if len(self.entries) >= MAX_ENTRIES:
                raise WaitingListError("full", "The waiting list is full")
            entry = {
                "entity_id": entity_id,
                "name": state.name,
                "version": attrs.get("latest_version"),
                "backup": backup,
                "queued_at": now.isoformat(),
                "after": blocker["kind"] if blocker else AFTER_NOTHING,
                "after_name": blocker.get("name") if blocker else None,
                "state": STATE_WAITING,
                "started_at": None,
                "error": None,
                "busy_since": None,
                "next_try": None,
                "restarts": 0,
                "restarted": False,
            }
            self.entries.append(entry)
        _LOGGER.info(
            "%s waits for %s, then installs",
            entity_id,
            entry["after"] if entry["after"] != AFTER_NOTHING else "a quiet moment",
        )
        await self._async_save()
        self._schedule(timedelta(0))
        return dict(entry)

    async def async_remove(self, entity_id: str) -> bool:
        """Take an update off the list; one that is starting stays."""
        entry = self.get(entity_id)
        if entry is None or entry["state"] == STATE_STARTING:
            return False
        self.entries.remove(entry)
        await self._async_save()
        return True

    async def async_clear(self) -> None:
        """Take every update that has not started off the list."""
        self.entries = [
            entry for entry in self.entries if entry["state"] == STATE_STARTING
        ]
        await self._async_save()

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        """Call `listener` whenever the list or what it waits for changes."""
        self._listeners.append(listener)

        @callback
        def remove() -> None:
            self._listeners.remove(listener)

        return remove

    @callback
    def async_blocker_may_change(self) -> None:
        """Something that can hold updates back changed: tell the page."""
        blocker = self._find_blocker()
        if blocker == self._blocker:
            return
        self._blocker = blocker
        for listener in list(self._listeners):
            listener()
        if self.entries and not self._running:
            self._schedule(timedelta(0))

    @callback
    def async_stop(self) -> None:
        """Stop looking at the list."""
        if self._unsub_check:
            self._unsub_check()
            self._unsub_check = None

    # Running the list.

    @callback
    def _find_blocker(self) -> dict[str, Any] | None:
        """What runs now and holds updates back, if anything."""
        manager = self.hass.data.get(BACKUP_DOMAIN)
        manager_state = getattr(manager, "state", None)
        if manager_state is not None and str(manager_state) != "idle":
            return {"kind": AFTER_BACKUP, "name": None, "state": str(manager_state)}
        for state in self.hass.states.async_all(UPDATE_DOMAIN):
            if state.attributes.get(ATTR_IN_PROGRESS):
                return {
                    "kind": AFTER_UPDATE,
                    "name": state.name,
                    "entity_id": state.entity_id,
                }
        return None

    @callback
    def _schedule(self, delay: timedelta) -> None:
        if self._unsub_check:
            self._unsub_check()
            self._unsub_check = None
        if not self.entries or not self._started:
            return

        @callback
        def _check(_now: datetime) -> None:
            self._unsub_check = None
            self._check()

        self._unsub_check = async_call_later(self.hass, delay, _check)

    @callback
    def _check(self) -> None:
        """Look at the list: drop what is done, start the next when quiet."""
        if self._running:
            return
        now = dt_util.utcnow()
        changed = self._prune(now)
        blocker = self._find_blocker()
        if blocker != self._blocker:
            self._blocker = blocker
            changed = True
        if blocker is not None:
            self._quiet_since = None
        elif self._quiet_since is None:
            self._quiet_since = now
            changed = True
        if changed:
            self.hass.async_create_task(self._async_save())
        if not self.entries:
            return
        entry = self._next_due(now)
        if (
            blocker is None
            and entry is not None
            and self._quiet_since is not None
            and now - self._quiet_since >= SETTLE
        ):
            self._running = True
            self.hass.async_create_background_task(
                self._async_start(entry), "auto_update waiting list"
            )
            return
        self._schedule(CHECK_INTERVAL)

    @callback
    def _next_due(self, now: datetime) -> dict[str, Any] | None:
        for entry in self.entries:
            if entry["state"] != STATE_WAITING:
                continue
            if self.hass.states.get(entry["entity_id"]) is None:
                continue
            next_try = entry.get("next_try")
            if next_try and dt_util.parse_datetime(next_try) > now:
                continue
            return entry
        return None

    @callback
    def _prune(self, now: datetime) -> bool:
        """Drop entries whose update landed, was skipped or disappeared."""
        changed = False
        for entry in list(self.entries):
            if entry["state"] == STATE_STARTING:
                continue
            entity_id = entry["entity_id"]
            state = self.hass.states.get(entity_id)
            if state is None:
                since = self._missing_since.setdefault(entity_id, now)
                if now - since >= MISSING_GIVE_UP:
                    _LOGGER.info("%s is gone and leaves the waiting list", entity_id)
                    self.entries.remove(entry)
                    self._missing_since.pop(entity_id, None)
                    changed = True
                continue
            self._missing_since.pop(entity_id, None)
            attrs = state.attributes
            latest = attrs.get("latest_version")
            if state.state != STATE_ON or (
                latest is not None and latest == attrs.get(ATTR_SKIPPED_VERSION)
            ):
                self.entries.remove(entry)
                changed = True
                continue
            if entry.get("restarted"):
                entry["restarted"] = False
                if entry.get("restarts", 0) >= MAX_RESTARTS:
                    entry["state"] = STATE_FAILED
                    entry["error"] = "The system restarted before the update finished"
                changed = True
        return changed

    async def _async_start(self, entry: dict[str, Any]) -> None:
        """Install one entry and record what came of it."""
        entity_id = entry["entity_id"]
        state = self.hass.states.get(entity_id)
        try:
            if state is None:
                return
            entry["state"] = STATE_STARTING
            entry["started_at"] = dt_util.utcnow().isoformat()
            entry["error"] = None
            await self._async_save()
            data: dict[str, Any] = {ATTR_ENTITY_ID: entity_id}
            if (
                entry.get("backup")
                and state.attributes.get(ATTR_SUPPORTED_FEATURES, 0)
                & UpdateEntityFeature.BACKUP
            ):
                data["backup"] = True
            version = state.attributes.get("latest_version")
            _LOGGER.info("Starting %s after waiting", entity_id)
            try:
                await self.hass.services.async_call(
                    UPDATE_DOMAIN, SERVICE_INSTALL, data, blocking=True
                )
            except Exception as err:  # noqa: BLE001
                self._refused(entry, str(err) or type(err).__name__)
                return
            if not await self._applied(entity_id, version):
                entry["state"] = STATE_FAILED
                entry["error"] = "The update was not confirmed"
                return
            if entry in self.entries:
                self.entries.remove(entry)
            _LOGGER.info("Updated %s after waiting", entity_id)
        finally:
            self._running = False
            self._quiet_since = None
            await self._async_save()
            self._schedule(CHECK_INTERVAL)

    @callback
    def _refused(self, entry: dict[str, Any], message: str) -> None:
        now = dt_util.utcnow()
        if is_busy_answer(message):
            busy_since = entry.get("busy_since")
            since = dt_util.parse_datetime(busy_since) if busy_since else now
            if since is not None and now - since < BUSY_GIVE_UP:
                entry["state"] = STATE_WAITING
                entry["busy_since"] = since.isoformat()
                entry["next_try"] = (now + BUSY_RETRY).isoformat()
                entry["error"] = message
                _LOGGER.info(
                    "%s was refused as busy, tries again: %s",
                    entry["entity_id"],
                    message,
                )
                return
        entry["state"] = STATE_FAILED
        entry["error"] = message
        entry["next_try"] = None
        _LOGGER.warning(
            "%s did not start after waiting: %s", entry["entity_id"], message
        )

    async def _async_save(self) -> None:
        await self._store.async_save({"entries": self.entries})
        for listener in list(self._listeners):
            listener()


@callback
def async_setup_waiting_list(hass: HomeAssistant, waiting: WaitingList) -> None:
    """Keep the list and register its commands."""
    hass.data[DATA_WAITING_LIST] = waiting

    @callback
    def _state_filter(data: EventStateChangedData) -> bool:
        return data["entity_id"].startswith(f"{UPDATE_DOMAIN}.")

    @callback
    def _changed(_event: Any) -> None:
        waiting.async_blocker_may_change()

    hass.bus.async_listen(EVENT_STATE_CHANGED, _changed, event_filter=_state_filter)

    @callback
    def _started(_hass: HomeAssistant) -> None:
        manager = hass.data.get(BACKUP_DOMAIN)
        subscribe = getattr(manager, "async_subscribe_events", None)
        if subscribe is not None:
            subscribe(_changed)
        waiting.async_started()

    async_at_started(hass, _started)
    websocket_api.async_register_command(hass, websocket_waiting_subscribe)
    websocket_api.async_register_command(hass, websocket_waiting_add)
    websocket_api.async_register_command(hass, websocket_waiting_remove)
    websocket_api.async_register_command(hass, websocket_waiting_clear)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {probatio.Required("type"): "auto_update/waiting/subscribe"}
)
@callback
def websocket_waiting_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Send the list now and on every change."""
    waiting = hass.data[DATA_WAITING_LIST]

    @callback
    def _send() -> None:
        connection.send_message(
            websocket_api.event_message(msg["id"], waiting.async_info())
        )

    connection.subscriptions[msg["id"]] = waiting.async_add_listener(_send)
    connection.send_result(msg["id"])
    _send()


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "auto_update/waiting/add",
        probatio.Required("entity_id"): str,
        probatio.Optional("backup", default=False): bool,
    }
)
@websocket_api.async_response
async def websocket_waiting_add(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Put an update on the list, or try a failed one again."""
    waiting = hass.data[DATA_WAITING_LIST]
    try:
        entry = await waiting.async_add(msg["entity_id"], msg["backup"])
    except WaitingListError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    _LOGGER.info(
        "User %s queued %s on the waiting list",
        connection.user.id if connection.user else None,
        msg["entity_id"],
    )
    connection.send_result(msg["id"], entry)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "auto_update/waiting/remove",
        probatio.Required("entity_id"): str,
    }
)
@websocket_api.async_response
async def websocket_waiting_remove(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Take an update off the list."""
    removed = await hass.data[DATA_WAITING_LIST].async_remove(msg["entity_id"])
    connection.send_result(msg["id"], {"removed": removed})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {probatio.Required("type"): "auto_update/waiting/clear"}
)
@websocket_api.async_response
async def websocket_waiting_clear(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Take every update that has not started off the list."""
    await hass.data[DATA_WAITING_LIST].async_clear()
    connection.send_result(msg["id"])

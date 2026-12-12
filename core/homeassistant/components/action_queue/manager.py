"""The action queue: actions that wait for another job instead of being refused.

Items run in lanes. Each lane runs one item at a time, in the order the
items were queued. The first waiting item of a lane runs as soon as nothing
blocks it. When the job it waited for fails, it is paused instead, keeps its
place, and waits for a person to try again, run it anyway or cancel it.
"""

import asyncio
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from itertools import pairwise
from typing import Any
import uuid

from homeassistant.components import persistent_notification
from homeassistant.components.backup import (
    CreateBackupEvent,
    CreateBackupState,
    RestoreBackupEvent,
    RestoreBackupState,
    async_get_manager,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (
    CHECK_INTERVAL,
    FINISHED_STATES,
    HISTORY_AGE,
    HISTORY_LIMIT,
    LOGGER,
    MAX_WAITING,
    NOTIFICATION_PREFIX,
    OPEN_STATES,
    STORAGE_KEY,
    STORAGE_VERSION,
    ItemState,
)
from .executors import EXECUTORS, Busy, Executor


class QueueError(HomeAssistantError):
    """A request to the queue that cannot be done."""

    def __init__(self, code: str, message: str) -> None:
        """Keep a code the frontend can tell apart."""
        super().__init__(message)
        self.code = code


@dataclass(slots=True, kw_only=True)
class QueueItem:
    """One queued action."""

    id: str
    kind: str
    lane: str
    title: str
    params: dict[str, Any]
    queued_at: datetime
    queued_by: str | None = None
    state: ItemState = ItemState.WAITING
    waiting_for: dict[str, Any] | None = None
    paused_because: dict[str, Any] | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None
    error: str | None = None
    attempts: int = 0
    has_secret: bool = False
    run_now: bool = field(default=False, repr=False)

    def as_dict(self) -> dict[str, Any]:
        """Return the item for the frontend and the store."""
        return {
            "id": self.id,
            "kind": self.kind,
            "lane": self.lane,
            "title": self.title,
            "params": self.params,
            "queued_at": self.queued_at.isoformat(),
            "queued_by": self.queued_by,
            "state": str(self.state),
            "waiting_for": self.waiting_for,
            "paused_because": self.paused_because,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "ended_at": self.ended_at.isoformat() if self.ended_at else None,
            "error": self.error,
            "attempts": self.attempts,
            "has_secret": self.has_secret,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> QueueItem:
        """Read an item back from the store."""

        def _time(value: str | None) -> datetime | None:
            return dt_util.parse_datetime(value) if value else None

        return cls(
            id=data["id"],
            kind=data["kind"],
            lane=data["lane"],
            title=data["title"],
            params=data["params"],
            queued_at=_time(data["queued_at"]) or dt_util.utcnow(),
            queued_by=data.get("queued_by"),
            state=ItemState(data["state"]),
            waiting_for=data.get("waiting_for"),
            paused_because=data.get("paused_because"),
            started_at=_time(data.get("started_at")),
            ended_at=_time(data.get("ended_at")),
            error=data.get("error"),
            attempts=data.get("attempts", 0),
            has_secret=data.get("has_secret", False),
        )


class ActionQueue:
    """Keep and run the queued actions."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Set up an empty queue."""
        self.hass = hass
        self.items: list[QueueItem] = []
        # Passwords are only kept in memory and are lost on a restart.
        self._secrets: dict[str, str] = {}
        self._store: Store[dict[str, Any]] = Store(
            hass, STORAGE_VERSION, STORAGE_KEY, private=True, atomic_writes=True
        )
        self._listeners: list[Callable[[], None]] = []
        self._running: dict[str, asyncio.Task[None]] = {}
        self._process_scheduled = False
        self._unsubs: list[Callable[[], None]] = []

    # Start and stop

    async def async_load(self) -> None:
        """Read the queue back and settle items a restart interrupted."""
        data = await self._store.async_load() or {}
        now = dt_util.utcnow()
        for raw in data.get("items", []):
            try:
                item = QueueItem.from_dict(raw)
            except (KeyError, ValueError) as err:
                LOGGER.warning("Skipping a queued action that cannot be read: %s", err)
                continue
            executor = EXECUTORS.get(item.kind)
            if executor is None:
                item.state = ItemState.FAILED
                item.error = "unknown_kind"
                item.ended_at = item.ended_at or now
            elif item.state is ItemState.RUNNING:
                # A restore, a data disk move or a reboot ends in a restart.
                item.ended_at = now
                if executor.restarts:
                    item.state = ItemState.DONE
                else:
                    item.state = ItemState.FAILED
                    item.error = "interrupted"
            elif item.state in OPEN_STATES and item.has_secret:
                item.state = ItemState.PAUSED
                item.paused_because = {"kind": "needs_secret"}
            self.items.append(item)
        self._prune()

    @callback
    def async_start(self) -> None:
        """Listen for the jobs that items wait for."""
        try:
            manager = async_get_manager(self.hass)
        except HomeAssistantError:
            manager = None
        if manager is not None:
            self._unsubs.append(manager.async_subscribe_events(self._on_backup_event))
        if "hassio" in self.hass.config.components:
            self._listen_to_supervisor()
        else:
            self._unsubs.append(
                self.hass.bus.async_listen(
                    "component_loaded", self._on_component_loaded
                )
            )
        self._unsubs.append(
            async_track_time_interval(
                self.hass, self._on_interval, CHECK_INTERVAL, name="action queue"
            )
        )
        for item in self.items:
            if item.state is ItemState.PAUSED:
                self._notify_paused(item)
        self.async_process()

    async def async_stop(self) -> None:
        """Stop listening and save."""
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        await self._store.async_save(self._data())

    @callback
    def _on_component_loaded(self, event: Any) -> None:
        if event.data.get("component") == "hassio":
            self._listen_to_supervisor()

    @callback
    def _listen_to_supervisor(self) -> None:
        # pylint: disable-next=home-assistant-component-root-import
        from homeassistant.components.hassio.const import (  # noqa: PLC0415
            EVENT_JOB,
            EVENT_SUPERVISOR_EVENT,
        )
        from homeassistant.helpers.dispatcher import async_dispatcher_connect  # noqa: PLC0415

        @callback
        def _on_supervisor_event(event: dict[str, Any]) -> None:
            if event.get("event") != EVENT_JOB:
                return
            job = event.get("data") or {}
            if job.get("done") and job.get("errors"):
                self._blocker_failed(
                    lambda blocker: (
                        blocker.get("kind") == "supervisor_job"
                        and blocker.get("uuid") == job.get("uuid")
                    ),
                    {"kind": "supervisor_job", "name": job.get("name")},
                )
            if job.get("done"):
                self.async_process()

        self._unsubs.append(
            async_dispatcher_connect(
                self.hass, EVENT_SUPERVISOR_EVENT, _on_supervisor_event
            )
        )

    # Events

    @callback
    def _on_backup_event(self, event: Any) -> None:
        failed = (
            isinstance(event, CreateBackupEvent)
            and event.state is CreateBackupState.FAILED
        ) or (
            isinstance(event, RestoreBackupEvent)
            and event.state is RestoreBackupState.FAILED
        )
        if failed:
            state = (
                "restore_backup"
                if isinstance(event, RestoreBackupEvent)
                else ("create_backup")
            )
            self._blocker_failed(
                lambda blocker: blocker.get("kind") == "backup",
                {"kind": "backup", "state": state},
            )
        if str(event.manager_state) == "idle":
            self.async_process()

    @callback
    def _on_interval(self, _now: datetime) -> None:
        if any(item.state is ItemState.WAITING for item in self.items):
            self.async_process()

    @callback
    def _blocker_failed(
        self, matches: Callable[[dict[str, Any]], bool], blocker: dict[str, Any]
    ) -> None:
        """Pause the first item of each lane that waited for a job that failed."""
        changed = False
        for item in self._lane_heads():
            if (
                item.state is ItemState.WAITING
                and item.waiting_for is not None
                and matches(item.waiting_for)
            ):
                self._pause(item, {"kind": "blocker_failed", "blocker": blocker})
                changed = True
        if changed:
            self._changed()

    # Listeners

    @callback
    def async_subscribe(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Call the listener whenever the queue changes."""
        self._listeners.append(listener)

        @callback
        def _remove() -> None:
            self._listeners.remove(listener)

        return _remove

    @callback
    def _changed(self) -> None:
        self._prune()
        self._store.async_delay_save(self._data, 1)
        for listener in list(self._listeners):
            listener()

    def _data(self) -> dict[str, Any]:
        return {"items": [item.as_dict() for item in self.items]}

    def _prune(self) -> None:
        """Keep the finished history short."""
        cutoff = dt_util.utcnow() - HISTORY_AGE
        finished = [item for item in self.items if item.state in FINISHED_STATES]
        drop = {
            item.id for item in finished if (item.ended_at or item.queued_at) < cutoff
        }
        keep = [item for item in finished if item.id not in drop]
        if len(keep) > HISTORY_LIMIT:
            keep.sort(key=lambda item: item.ended_at or item.queued_at)
            drop.update(item.id for item in keep[: len(keep) - HISTORY_LIMIT])
        if drop:
            self.items = [item for item in self.items if item.id not in drop]

    # Requests

    def get(self, item_id: str) -> QueueItem:
        """Return one item."""
        for item in self.items:
            if item.id == item_id:
                return item
        raise QueueError("not_found", "No queued action with this id")

    @callback
    def async_add(
        self,
        *,
        kind: str,
        params: dict[str, Any],
        title: str,
        secret: str | None = None,
        user_id: str | None = None,
    ) -> QueueItem:
        """Queue an action. It runs as soon as nothing blocks it."""
        if (executor := EXECUTORS.get(kind)) is None:
            raise QueueError("unknown_kind", f"Actions of kind {kind} cannot be queued")
        if executor.needs_supervisor and "hassio" not in self.hass.config.components:
            raise QueueError("unknown_kind", f"{kind} needs the Supervisor")
        if sum(1 for item in self.items if item.state in OPEN_STATES) >= MAX_WAITING:
            raise QueueError("queue_full", "Too many actions are waiting already")
        try:
            clean = executor.schema(params)
        except Exception as err:
            raise QueueError("invalid_params", str(err)) from err
        item = QueueItem(
            id=uuid.uuid4().hex,
            kind=kind,
            lane=str(executor.lane),
            title=title.strip()[:200] or kind,
            params=_jsonable(clean),
            queued_at=dt_util.utcnow(),
            queued_by=user_id,
            has_secret=bool(secret) and executor.takes_secret,
        )
        if item.has_secret and secret:
            self._secrets[item.id] = secret
        self.items.append(item)
        self._changed()
        self.async_process()
        return item

    @callback
    def async_cancel(self, item_id: str) -> None:
        """Cancel an item that has not started."""
        item = self.get(item_id)
        if item.state not in OPEN_STATES:
            raise QueueError("invalid_state", "Only a waiting action can be cancelled")
        self._finish(item, ItemState.CANCELLED)
        self._changed()
        self.async_process()

    @callback
    def async_cancel_all(self) -> int:
        """Cancel every item that has not started."""
        items = [item for item in self.items if item.state in OPEN_STATES]
        for item in items:
            self._finish(item, ItemState.CANCELLED)
        if items:
            self._changed()
        return len(items)

    @callback
    def async_move(self, item_id: str, direction: str) -> None:
        """Swap an item with the open item before or after it in its lane."""
        item = self.get(item_id)
        if item.state not in OPEN_STATES:
            raise QueueError("invalid_state", "Only a waiting action can be moved")
        lane = [
            other
            for other in self.items
            if other.lane == item.lane and other.state in OPEN_STATES
        ]
        index = lane.index(item)
        target = index - 1 if direction == "up" else index + 1
        if not 0 <= target < len(lane):
            raise QueueError("invalid_state", "The action cannot move further")
        other = lane[target]
        a, b = self.items.index(item), self.items.index(other)
        self.items[a], self.items[b] = other, item
        self._changed()
        self.async_process()

    @callback
    def async_retry(self, item_id: str, secret: str | None = None) -> None:
        """Put a paused item back in line, in its old place."""
        item = self.get(item_id)
        if item.state is not ItemState.PAUSED:
            raise QueueError("invalid_state", "Only a paused action can be tried again")
        self._set_secret(item, secret)
        item.state = ItemState.WAITING
        item.paused_because = None
        item.error = None
        self._dismiss(item)
        self._changed()
        self.async_process()

    @callback
    def async_run_now(self, item_id: str, secret: str | None = None) -> None:
        """Run a paused item now, without waiting for the job that failed."""
        item = self.get(item_id)
        if item.state is not ItemState.PAUSED:
            raise QueueError("invalid_state", "Only a paused action can be run now")
        self._set_secret(item, secret)
        if self._is_lane_running(item.lane):
            raise QueueError("invalid_state", "Another action of this kind is running")
        item.state = ItemState.WAITING
        item.paused_because = None
        item.error = None
        self._dismiss(item)
        self._start(item, EXECUTORS[item.kind])
        self._changed()

    @callback
    def async_remove(self, item_id: str) -> None:
        """Remove a finished item from the history."""
        item = self.get(item_id)
        if item.state not in FINISHED_STATES:
            raise QueueError("invalid_state", "Only a finished action can be removed")
        self.items.remove(item)
        self._dismiss(item)
        self._changed()

    def _set_secret(self, item: QueueItem, secret: str | None) -> None:
        if secret:
            self._secrets[item.id] = secret
        if item.has_secret and item.id not in self._secrets:
            raise QueueError("invalid_state", "The password is needed again")

    # Running

    def _lane_heads(self) -> list[QueueItem]:
        heads: dict[str, QueueItem] = {}
        for item in self.items:
            if item.state in (*OPEN_STATES, ItemState.RUNNING):
                heads.setdefault(item.lane, item)
        return list(heads.values())

    def _is_lane_running(self, lane: str) -> bool:
        return any(
            item.lane == lane and item.state is ItemState.RUNNING for item in self.items
        )

    @callback
    def async_process(self) -> None:
        """Look at every lane soon, once."""
        if self._process_scheduled:
            return
        self._process_scheduled = True
        self.hass.async_create_background_task(
            self._async_process(), "action queue", eager_start=False
        )

    async def _async_process(self) -> None:
        self._process_scheduled = False
        changed = False
        for lane in {item.lane for item in self.items}:
            line = [
                item
                for item in self.items
                if item.lane == lane and item.state in (*OPEN_STATES, ItemState.RUNNING)
            ]
            if not line:
                continue
            head = line[0]
            # Everything behind the first item runs after the item before it.
            for before, item in pairwise(line):
                waiting_for = {"kind": "item", "id": before.id, "title": before.title}
                if item.state is ItemState.WAITING and item.waiting_for != waiting_for:
                    item.waiting_for = waiting_for
                    changed = True
            if head.state is not ItemState.WAITING:
                continue
            executor = EXECUTORS[head.kind]
            try:
                blocker = await executor.check(self.hass, head.params)
            except Exception:  # noqa: BLE001 - a check must never stop the queue
                LOGGER.exception("Checking %s failed", head.kind)
                blocker = {"kind": "unknown"}
            if head.state is not ItemState.WAITING:
                continue
            if blocker is not None:
                if head.waiting_for != blocker:
                    head.waiting_for = blocker
                    changed = True
                continue
            self._start(head, executor)
            changed = True
        if changed:
            self._changed()

    @callback
    def _start(self, item: QueueItem, executor: Executor) -> None:
        item.state = ItemState.RUNNING
        item.started_at = dt_util.utcnow()
        item.attempts += 1
        self._running[item.id] = self.hass.async_create_background_task(
            self._async_run(item, executor), f"action queue {item.kind}"
        )

    async def _async_run(self, item: QueueItem, executor: Executor) -> None:
        secret = self._secrets.get(item.id)
        refused = False
        try:
            await executor.run(self.hass, item.params, secret)
        except Busy as busy:
            # Something started in the meantime: back in line, same place.
            item.state = ItemState.WAITING
            item.started_at = None
            item.waiting_for = busy.blocker
            refused = True
        except asyncio.CancelledError:
            raise
        except Exception as err:  # noqa: BLE001 - every failure is reported
            LOGGER.warning("Queued action %s failed: %s", item.kind, err)
            self._finish(item, ItemState.FAILED, str(err) or type(err).__name__)
            self._after_failure(item)
        else:
            self._finish(item, ItemState.DONE)
        finally:
            self._running.pop(item.id, None)
        self._changed()
        if not refused:
            # After a refusal the next event or the interval tries again,
            # so a job the check cannot see is not asked again at once.
            self.async_process()

    @callback
    def _after_failure(self, failed: QueueItem) -> None:
        """The next item of the lane waited for the one that failed: pause it."""
        for item in self.items:
            if (
                item.lane == failed.lane
                and item.state is ItemState.WAITING
                and item.waiting_for is not None
                and item.waiting_for.get("kind") == "item"
                and item.waiting_for.get("id") == failed.id
            ):
                self._pause(
                    item,
                    {"kind": "item_failed", "id": failed.id, "title": failed.title},
                )
        self._notify_failed(failed)

    def _finish(
        self, item: QueueItem, state: ItemState, error: str | None = None
    ) -> None:
        item.state = state
        item.ended_at = dt_util.utcnow()
        item.error = error
        item.waiting_for = None
        if state is not ItemState.FAILED:
            item.paused_because = None
            self._dismiss(item)
        self._secrets.pop(item.id, None)

    def _pause(self, item: QueueItem, because: dict[str, Any]) -> None:
        item.state = ItemState.PAUSED
        item.paused_because = because
        self._notify_paused(item)

    # Notifications

    def _notify_paused(self, item: QueueItem) -> None:
        persistent_notification.async_create(
            self.hass,
            f"**{item.title}** was queued, but what it waited for did not "
            "finish well, so it has not run. Open the queue to try again, "
            "run it anyway or cancel it.\n\n[Open the queue](/config/queue)",
            title="A queued action needs you",
            notification_id=f"{NOTIFICATION_PREFIX}{item.id}",
        )

    def _notify_failed(self, item: QueueItem) -> None:
        persistent_notification.async_create(
            self.hass,
            f"**{item.title}** ran from the queue and failed: {item.error}\n\n"
            "[Open the queue](/config/queue)",
            title="A queued action failed",
            notification_id=f"{NOTIFICATION_PREFIX}{item.id}",
        )

    def _dismiss(self, item: QueueItem) -> None:
        persistent_notification.async_dismiss(
            self.hass, f"{NOTIFICATION_PREFIX}{item.id}"
        )


def _jsonable(value: Any) -> Any:
    """Turn enums and tuples from a schema into plain JSON values."""
    if isinstance(value, dict):
        return {str(key): _jsonable(val) for key, val in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(val) for val in value]
    if isinstance(value, str):
        return str(value)
    return value

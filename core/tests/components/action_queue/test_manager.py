"""Tests for the action queue."""

import asyncio
from typing import Any
from unittest.mock import patch

import probatio
import pytest

from homeassistant.components.action_queue import executors as executors_module
from homeassistant.components.action_queue.const import ItemState, Lane
from homeassistant.components.action_queue.executors import Busy, Executor
from homeassistant.components.action_queue.manager import ActionQueue, QueueError
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError


class FakeJobs:
    """Blockers and runs that a test controls."""

    def __init__(self) -> None:
        """Start with nothing blocking."""
        self.blocker: dict[str, Any] | None = None
        self.ran: list[tuple[dict[str, Any], str | None]] = []
        self.fail: str | None = None
        self.busy_once = False
        self.gate: asyncio.Event | None = None

    async def check(self, hass: HomeAssistant, params: dict[str, Any]) -> Any:
        """Return the blocker the test set."""
        return self.blocker

    async def run(
        self, hass: HomeAssistant, params: dict[str, Any], secret: str | None
    ) -> None:
        """Run, or refuse once as busy, or fail."""
        if self.busy_once:
            self.busy_once = False
            raise Busy({"kind": "supervisor_job", "name": "backup_manager_full_backup"})
        if self.gate is not None:
            await self.gate.wait()
        self.ran.append((params, secret))
        if self.fail:
            raise HomeAssistantError(self.fail)


@pytest.fixture
def jobs() -> FakeJobs:
    """Return the fake jobs."""
    return FakeJobs()


@pytest.fixture
def queue(hass: HomeAssistant, jobs: FakeJobs) -> ActionQueue:
    """Return a queue whose executors are fakes."""
    schema = probatio.Schema({probatio.Optional("n", default=0): int})
    fakes = {
        "fake": Executor(
            kind="fake", lane=Lane.SYSTEM, schema=schema, check=jobs.check, run=jobs.run
        ),
        "fake_secret": Executor(
            kind="fake_secret",
            lane=Lane.SYSTEM,
            schema=schema,
            check=jobs.check,
            run=jobs.run,
            takes_secret=True,
        ),
        "fake_restart": Executor(
            kind="fake_restart",
            lane=Lane.SYSTEM,
            schema=schema,
            check=jobs.check,
            run=jobs.run,
            restarts=True,
        ),
        "fake_zwave": Executor(
            kind="fake_zwave",
            lane=Lane.ZWAVE,
            schema=schema,
            check=jobs.check,
            run=jobs.run,
        ),
    }
    with (
        patch.dict(executors_module.EXECUTORS, fakes, clear=True),
        patch(
            "homeassistant.components.action_queue.manager.async_get_manager",
            side_effect=HomeAssistantError("no backup"),
        ),
    ):
        yield ActionQueue(hass)


async def test_runs_when_nothing_blocks(
    hass: HomeAssistant, queue: ActionQueue, jobs: FakeJobs
) -> None:
    """An item with nothing in the way runs at once and is done."""
    item = queue.async_add(kind="fake", params={"n": 1}, title="One")
    await hass.async_block_till_done(wait_background_tasks=True)
    assert jobs.ran == [({"n": 1}, None)]
    assert item.state is ItemState.DONE
    assert item.attempts == 1


async def test_waits_then_runs(
    hass: HomeAssistant, queue: ActionQueue, jobs: FakeJobs
) -> None:
    """An item waits while blocked and says for what, then runs by itself."""
    jobs.blocker = {"kind": "backup", "state": "create_backup"}
    item = queue.async_add(kind="fake", params={}, title="Restart app")
    await hass.async_block_till_done(wait_background_tasks=True)
    assert item.state is ItemState.WAITING
    assert item.waiting_for == {"kind": "backup", "state": "create_backup"}
    assert jobs.ran == []

    jobs.blocker = None
    queue.async_process()
    await hass.async_block_till_done(wait_background_tasks=True)
    assert item.state is ItemState.DONE


async def test_order_and_runs_after(
    hass: HomeAssistant, queue: ActionQueue, jobs: FakeJobs
) -> None:
    """Items of one lane run in order and each says what it runs after."""
    jobs.blocker = {"kind": "backup", "state": "create_backup"}
    first = queue.async_add(kind="fake", params={"n": 1}, title="First")
    second = queue.async_add(kind="fake", params={"n": 2}, title="Second")
    other_lane = queue.async_add(kind="fake_zwave", params={"n": 3}, title="Z")
    await hass.async_block_till_done(wait_background_tasks=True)
    assert second.waiting_for == {"kind": "item", "id": first.id, "title": "First"}
    assert other_lane.waiting_for == jobs.blocker

    queue.async_move(second.id, "up")
    await hass.async_block_till_done(wait_background_tasks=True)
    assert first.waiting_for == {"kind": "item", "id": second.id, "title": "Second"}

    jobs.blocker = None
    queue.async_process()
    await hass.async_block_till_done(wait_background_tasks=True)
    queue.async_process()
    await hass.async_block_till_done(wait_background_tasks=True)
    assert [params["n"] for params, _ in jobs.ran][:2] == [2, 3] or [
        params["n"] for params, _ in jobs.ran
    ][:2] == [3, 2]
    assert [params["n"] for params, _ in jobs.ran if params["n"] != 3] == [2, 1]


async def test_one_at_a_time(
    hass: HomeAssistant, queue: ActionQueue, jobs: FakeJobs
) -> None:
    """The second item does not start while the first one runs."""
    jobs.gate = asyncio.Event()
    first = queue.async_add(kind="fake", params={"n": 1}, title="First")
    second = queue.async_add(kind="fake", params={"n": 2}, title="Second")
    for _ in range(5):
        await asyncio.sleep(0)
    assert first.state is ItemState.RUNNING
    assert second.state is ItemState.WAITING
    jobs.gate.set()
    await hass.async_block_till_done(wait_background_tasks=True)
    assert first.state is ItemState.DONE
    assert second.state is ItemState.DONE


async def test_busy_refusal_goes_back_in_line(
    hass: HomeAssistant, queue: ActionQueue, jobs: FakeJobs
) -> None:
    """A run refused because a job started meanwhile waits again."""
    jobs.busy_once = True
    item = queue.async_add(kind="fake", params={}, title="Restart")
    await hass.async_block_till_done(wait_background_tasks=True)
    assert item.state is ItemState.WAITING
    assert item.waiting_for["kind"] == "supervisor_job"
    queue.async_process()
    await hass.async_block_till_done(wait_background_tasks=True)
    assert item.state is ItemState.DONE
    assert item.attempts == 2


async def test_failure_pauses_the_next_item(
    hass: HomeAssistant, queue: ActionQueue, jobs: FakeJobs
) -> None:
    """When an item fails, the one that waited for it pauses and keeps the line."""
    jobs.gate = asyncio.Event()
    jobs.fail = "boom"
    first = queue.async_add(kind="fake", params={"n": 1}, title="Backup")
    second = queue.async_add(kind="fake", params={"n": 2}, title="Restore")
    third = queue.async_add(kind="fake", params={"n": 3}, title="Restart")
    for _ in range(5):
        await asyncio.sleep(0)
    queue.async_process()
    for _ in range(5):
        await asyncio.sleep(0)
    jobs.gate.set()
    await hass.async_block_till_done(wait_background_tasks=True)
    assert first.state is ItemState.FAILED
    assert first.error == "boom"
    assert second.state is ItemState.PAUSED
    assert second.paused_because == {
        "kind": "item_failed",
        "id": first.id,
        "title": "Backup",
    }
    assert third.state is ItemState.WAITING
    assert third.waiting_for == {"kind": "item", "id": second.id, "title": "Restore"}
    notifications = hass.data["persistent_notification"]
    assert f"action_queue_{second.id}" in notifications
    assert f"action_queue_{first.id}" in notifications

    jobs.fail = None
    queue.async_retry(second.id)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert second.state is ItemState.DONE
    assert third.state is ItemState.DONE
    assert f"action_queue_{second.id}" not in notifications


async def test_blocker_failed_pauses_head(
    hass: HomeAssistant, queue: ActionQueue, jobs: FakeJobs
) -> None:
    """When the job the first item waits for fails, the item pauses."""
    jobs.blocker = {"kind": "backup", "state": "create_backup"}
    item = queue.async_add(kind="fake", params={}, title="Update")
    await hass.async_block_till_done(wait_background_tasks=True)
    queue._blocker_failed(
        lambda blocker: blocker.get("kind") == "backup",
        {"kind": "backup", "state": "create_backup"},
    )
    assert item.state is ItemState.PAUSED
    jobs.blocker = None
    queue.async_process()
    await hass.async_block_till_done(wait_background_tasks=True)
    assert item.state is ItemState.PAUSED  # stays until a person decides

    queue.async_run_now(item.id)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert item.state is ItemState.DONE


async def test_cancel_and_cancel_all(
    hass: HomeAssistant, queue: ActionQueue, jobs: FakeJobs
) -> None:
    """Waiting items can be cancelled, one or all; finished ones removed."""
    jobs.blocker = {"kind": "backup", "state": "create_backup"}
    first = queue.async_add(kind="fake", params={}, title="A")
    queue.async_add(kind="fake", params={}, title="B")
    queue.async_add(kind="fake", params={}, title="C")
    queue.async_cancel(first.id)
    assert first.state is ItemState.CANCELLED
    with pytest.raises(QueueError):
        queue.async_cancel(first.id)
    assert queue.async_cancel_all() == 2
    await hass.async_block_till_done(wait_background_tasks=True)
    assert jobs.ran == []
    queue.async_remove(first.id)
    assert first not in queue.items


async def test_bad_requests(queue: ActionQueue) -> None:
    """Unknown kinds, bad params and unknown ids are refused."""
    with pytest.raises(QueueError) as err:
        queue.async_add(kind="nope", params={}, title="x")
    assert err.value.code == "unknown_kind"
    with pytest.raises(QueueError) as err:
        queue.async_add(kind="fake", params={"n": "x"}, title="x")
    assert err.value.code == "invalid_params"
    with pytest.raises(QueueError) as err:
        queue.async_cancel("missing")
    assert err.value.code == "not_found"


async def test_secret_never_stored(
    hass: HomeAssistant, queue: ActionQueue, jobs: FakeJobs, hass_storage: dict
) -> None:
    """A password reaches the run but is never written to the store."""
    jobs.blocker = {"kind": "backup", "state": "create_backup"}
    item = queue.async_add(
        kind="fake_secret", params={}, title="Restore", secret="hunter2"
    )
    await queue._store.async_save(queue._data())
    assert "hunter2" not in str(hass_storage)
    assert item.has_secret
    jobs.blocker = None
    queue.async_process()
    await hass.async_block_till_done(wait_background_tasks=True)
    assert jobs.ran == [({"n": 0}, "hunter2")]


async def test_load_after_restart(
    hass: HomeAssistant, jobs: FakeJobs, queue: ActionQueue, hass_storage: dict
) -> None:
    """A restart settles running items and asks for a lost password again."""
    jobs.blocker = {"kind": "backup", "state": "create_backup"}
    waiting = queue.async_add(kind="fake", params={}, title="Wait")
    secret = queue.async_add(kind="fake_secret", params={}, title="Pw", secret="x")
    restarts = queue.async_add(kind="fake_restart", params={}, title="Reboot")
    plain = queue.async_add(kind="fake", params={}, title="Plain")
    await hass.async_block_till_done(wait_background_tasks=True)
    restarts.state = ItemState.RUNNING
    plain.state = ItemState.RUNNING
    await queue._store.async_save(queue._data())

    again = ActionQueue(hass)
    await again.async_load()
    states = {item.title: item for item in again.items}
    assert states["Wait"].state is ItemState.WAITING
    assert states["Pw"].state is ItemState.PAUSED
    assert states["Pw"].paused_because == {"kind": "needs_secret"}
    assert states["Reboot"].state is ItemState.DONE
    assert states["Plain"].state is ItemState.FAILED
    assert states["Plain"].error == "interrupted"
    assert waiting.id == states["Wait"].id

    with pytest.raises(QueueError):
        again.async_retry(secret.id)
    again.async_retry(secret.id, "x")
    assert states["Pw"].state is ItemState.WAITING


async def test_real_executors_are_listed() -> None:
    """Every blocked action the sweep found has an executor."""
    assert {
        "backup_create",
        "backup_create_automatic",
        "backup_restore",
        "app_start",
        "app_stop",
        "app_restart",
        "app_rebuild",
        "app_install",
        "app_update",
        "app_uninstall",
        "data_disk_move",
        "host_reboot",
        "host_shutdown",
        "zwave_rebuild_node_routes",
    } <= set(executors_module.EXECUTORS)


async def test_busy_refusal_words() -> None:
    """The Supervisor's busy answers are told apart from real failures."""
    from aiohasupervisor import (  # noqa: PLC0415
        SupervisorBadRequestError,
        SupervisorServiceUnavailableError,
    )

    assert executors_module.is_busy_refusal(SupervisorServiceUnavailableError("x"))
    assert executors_module.is_busy_refusal(
        SupervisorBadRequestError("Another job is running for job group addon_x")
    )
    assert not executors_module.is_busy_refusal(
        SupervisorBadRequestError("App is not installed")
    )


async def test_backup_executor_waits_for_the_end(hass: HomeAssistant) -> None:
    """A queued backup counts as done only when the backup manager says so."""
    from homeassistant.components.backup import (  # noqa: PLC0415
        BackupManagerError,
        CreateBackupEvent,
        CreateBackupState,
    )

    class FakeManager:
        def __init__(self, end: CreateBackupState, busy: bool = False) -> None:
            self.subs: list[Any] = []
            self.end = end
            self.busy = busy
            self.state = "idle"

        def async_subscribe_events(self, cb: Any) -> Any:
            self.subs.append(cb)
            return lambda: self.subs.remove(cb)

        async def async_initiate_backup(self, **kwargs: Any) -> None:
            if self.busy:
                self.state = "create_backup"
                raise BackupManagerError("Backup manager busy: create_backup")

            def _finish() -> None:
                for cb in list(self.subs):
                    cb(
                        CreateBackupEvent(
                            reason="disk full", stage=None, state=self.end
                        )
                    )

            hass.loop.call_soon(_finish)

    params = executors_module.BACKUP_CREATE_SCHEMA({"agent_ids": ["backup.local"]})
    run = executors_module.EXECUTORS["backup_create"].run
    target = "homeassistant.components.action_queue.executors.async_get_manager"
    with patch(target, return_value=FakeManager(CreateBackupState.COMPLETED)):
        await run(hass, params, "pw")
    with (
        patch(target, return_value=FakeManager(CreateBackupState.FAILED)),
        pytest.raises(HomeAssistantError, match="disk full"),
    ):
        await run(hass, params, None)
    with (
        patch(target, return_value=FakeManager(CreateBackupState.COMPLETED, True)),
        pytest.raises(Busy) as busy,
    ):
        await run(hass, params, None)
    assert busy.value.blocker == {"kind": "backup", "state": "create_backup"}

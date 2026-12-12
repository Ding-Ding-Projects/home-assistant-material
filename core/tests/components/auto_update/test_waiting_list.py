"""Tests for the updates that wait for a backup or another update.

These protect what the updates page promises: an update pressed while a backup
or another update runs is kept by the server, starts by itself once nothing has
run for a short while, one at a time in the order added, asks again when the
Supervisor is still busy, and leaves the list when it landed or was skipped.
"""

from datetime import timedelta
from types import SimpleNamespace
from typing import Any

from freezegun.api import FrozenDateTimeFactory
import pytest
from pytest_homeassistant.common import async_fire_time_changed
from pytest_homeassistant.typing import WebSocketGenerator

from homeassistant.components.auto_update import DOMAIN
from homeassistant.components.auto_update.waiting_list import (
    DATA_WAITING_LIST,
    STORAGE_KEY,
    WaitingList,
    is_busy_answer,
)
from homeassistant.components.update import DOMAIN as UPDATE_DOMAIN
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import HomeAssistantError
from homeassistant.setup import async_setup_component

OS = "update.home_assistant_operating_system_update"
APP = "update.studio_code_server_update"
APP2 = "update.mosquitto_broker_update"
INSTALL_AND_BACKUP = 1 | 8


def _set_update(
    hass: HomeAssistant,
    entity_id: str,
    state: str = "on",
    installed: str = "1.0",
    latest: str = "2.0",
    in_progress: bool = False,
    skipped: str | None = None,
    features: int = INSTALL_AND_BACKUP,
) -> None:
    hass.states.async_set(
        entity_id,
        state,
        {
            "installed_version": installed,
            "latest_version": latest,
            "skipped_version": skipped,
            "in_progress": in_progress,
            "supported_features": features,
            "friendly_name": entity_id.split(".")[1].replace("_", " "),
        },
    )


async def _setup(
    hass: HomeAssistant, refuse: list[str] | None = None
) -> tuple[WaitingList, list[ServiceCall]]:
    """Set up with an install that lands at once, or refuses with `refuse`."""
    assert await async_setup_component(hass, UPDATE_DOMAIN, {})
    calls: list[ServiceCall] = []
    answers = list(refuse or [])

    async def install(call: ServiceCall) -> None:
        calls.append(call)
        if answers:
            raise HomeAssistantError(answers.pop(0))
        _set_update(
            hass, call.data["entity_id"], state="off", installed="2.0", latest="2.0"
        )

    hass.services.async_register(UPDATE_DOMAIN, "install", install)
    assert await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()
    return hass.data[DATA_WAITING_LIST], calls


async def _pass(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory, seconds: float
) -> None:
    """Let time pass in the list's own steps."""
    for _ in range(int(seconds // 15) + 1):
        freezer.tick(timedelta(seconds=15))
        async_fire_time_changed(hass)
        await hass.async_block_till_done()


def _backup(hass: HomeAssistant, state: str) -> None:
    hass.data["backup"] = SimpleNamespace(state=state)


def test_busy_answers() -> None:
    """Only "not now" answers count as busy."""
    assert is_busy_answer("Another job is running")
    assert is_busy_answer("Backup manager busy: create_backup")
    assert is_busy_answer("The Supervisor is not ready, try again later")
    assert not is_busy_answer("The update could not be started")


async def test_waits_for_backup_then_starts(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """An update added during a backup starts by itself once it is over."""
    _backup(hass, "create_backup")
    _set_update(hass, OS)
    waiting, calls = await _setup(hass)

    entry = await waiting.async_add(OS, backup=True)
    assert entry["after"] == "backup"
    assert entry["state"] == "waiting"
    await _pass(hass, freezer, 120)
    assert calls == []
    assert waiting.async_info()["blocker"]["kind"] == "backup"

    _backup(hass, "idle")
    await _pass(hass, freezer, 15)
    assert calls == []  # it waits for a quiet moment first
    await _pass(hass, freezer, 30)
    assert len(calls) == 1
    assert calls[0].data == {"entity_id": OS, "backup": True}
    assert waiting.entries == []


async def test_waits_for_another_update(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """An update added while another installs starts right after it."""
    _set_update(hass, APP, in_progress=True)
    _set_update(hass, OS)
    waiting, calls = await _setup(hass)

    entry = await waiting.async_add(OS, backup=False)
    assert entry["after"] == "update"
    assert entry["after_name"] == "studio code server update"
    await _pass(hass, freezer, 90)
    assert calls == []

    _set_update(hass, APP, state="off", installed="2.0")
    await _pass(hass, freezer, 60)
    assert [call.data["entity_id"] for call in calls] == [OS]
    assert "backup" not in calls[0].data


async def test_one_at_a_time_in_order(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """Entries start in the order they were added, one after the other."""
    _backup(hass, "create_backup")
    for entity_id in (OS, APP, APP2):
        _set_update(hass, entity_id)
    waiting, calls = await _setup(hass)
    await waiting.async_add(APP2, backup=False)
    await waiting.async_add(OS, backup=False)
    await waiting.async_add(APP, backup=False)

    _backup(hass, "idle")
    await _pass(hass, freezer, 45)
    assert [call.data["entity_id"] for call in calls] == [APP2]
    await _pass(hass, freezer, 45)
    assert [call.data["entity_id"] for call in calls] == [APP2, OS]
    await _pass(hass, freezer, 45)
    assert [call.data["entity_id"] for call in calls] == [APP2, OS, APP]
    assert waiting.entries == []


async def test_busy_answer_tries_again(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """A busy Supervisor is asked again a minute later."""
    _set_update(hass, OS)
    waiting, calls = await _setup(hass, refuse=["Another job is running"])
    await waiting.async_add(OS, backup=False)

    await _pass(hass, freezer, 45)
    assert len(calls) == 1
    entry = waiting.get(OS)
    assert entry is not None
    assert entry["state"] == "waiting"
    assert entry["next_try"] is not None
    assert entry["error"] == "Another job is running"

    await _pass(hass, freezer, 15)
    assert len(calls) == 1  # not before its minute is up
    await _pass(hass, freezer, 60)
    assert len(calls) == 2
    assert waiting.entries == []


async def test_busy_for_an_hour_fails(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """After an hour of busy answers the entry shows as failed."""
    _set_update(hass, OS)
    waiting, calls = await _setup(hass, refuse=["Another job is running"] * 200)
    await waiting.async_add(OS, backup=False)

    await _pass(hass, freezer, 60 * 62)
    entry = waiting.get(OS)
    assert entry is not None
    assert entry["state"] == "failed"
    count = len(calls)
    assert 50 <= count <= 62
    await _pass(hass, freezer, 300)
    assert len(calls) == count  # a failed entry is not tried by itself


async def test_other_refusal_fails_and_can_be_added_again(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """A real refusal is kept with its words; adding again tries again."""
    _set_update(hass, OS)
    waiting, calls = await _setup(hass, refuse=["The update could not be started"])
    await waiting.async_add(OS, backup=False)
    await _pass(hass, freezer, 45)
    entry = waiting.get(OS)
    assert entry is not None
    assert entry["state"] == "failed"
    assert entry["error"] == "The update could not be started"

    again = await waiting.async_add(OS, backup=True)
    assert again["state"] == "waiting"
    assert again["error"] is None
    await _pass(hass, freezer, 45)
    assert len(calls) == 2
    assert calls[1].data["backup"] is True
    assert waiting.entries == []


async def test_leaves_the_list_when_done_elsewhere(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """An update installed or skipped elsewhere is not installed again."""
    _backup(hass, "create_backup")
    _set_update(hass, OS)
    _set_update(hass, APP)
    waiting, calls = await _setup(hass)
    await waiting.async_add(OS, backup=False)
    await waiting.async_add(APP, backup=False)

    _set_update(hass, OS, state="off", installed="2.0")
    _set_update(hass, APP, skipped="2.0")
    await _pass(hass, freezer, 15)
    assert waiting.entries == []
    _backup(hass, "idle")
    await _pass(hass, freezer, 60)
    assert calls == []


async def test_add_refuses_what_cannot_wait(hass: HomeAssistant) -> None:
    """Only an offered, installable update that is not installing is added."""
    _set_update(hass, OS, state="off")
    _set_update(hass, APP, in_progress=True)
    _set_update(hass, APP2, features=0)
    waiting, _calls = await _setup(hass)
    for entity_id, code in (
        ("light.kitchen", "not_found"),
        (OS, "up_to_date"),
        (APP, "installing"),
        (APP2, "not_installable"),
    ):
        with pytest.raises(Exception) as err:
            await waiting.async_add(entity_id, backup=False)
        assert getattr(err.value, "code", None) == code


async def test_restart_while_starting(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    hass_storage: dict[str, Any],
) -> None:
    """A start cut off by a restart is judged when Core is back."""
    base = {
        "version": "2.0",
        "backup": False,
        "queued_at": "2026-12-12T10:47:00+00:00",
        "after": "backup",
        "after_name": None,
        "started_at": "2026-12-12T10:52:30+00:00",
        "error": None,
        "busy_since": None,
        "next_try": None,
        "restarted": False,
    }
    hass_storage[STORAGE_KEY] = {
        "version": 1,
        "key": STORAGE_KEY,
        "data": {
            "entries": [
                {**base, "entity_id": OS, "name": "OS", "state": "starting"},
                {
                    **base,
                    "entity_id": APP,
                    "name": "App",
                    "state": "starting",
                    "restarts": 2,
                },
                {**base, "entity_id": APP2, "name": "Broker", "state": "starting"},
            ]
        },
    }
    _set_update(hass, OS, state="off", installed="2.0")  # it landed
    _set_update(hass, APP)  # third cut-off start
    _set_update(hass, APP2)
    _backup(hass, "create_backup")
    waiting, calls = await _setup(hass)
    await _pass(hass, freezer, 15)

    assert waiting.get(OS) is None
    app = waiting.get(APP)
    assert app is not None
    assert app["state"] == "failed"
    broker = waiting.get(APP2)
    assert broker is not None
    assert broker["state"] == "waiting"
    assert calls == []


async def test_websocket_commands(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """The page adds, removes, clears and follows the list."""
    _backup(hass, "create_backup")
    _set_update(hass, OS)
    _set_update(hass, APP)
    _waiting, calls = await _setup(hass)
    client = await hass_ws_client(hass)

    await client.send_json_auto_id({"type": "auto_update/waiting/subscribe"})
    assert (await client.receive_json())["success"]
    first = await client.receive_json()
    assert first["event"]["entries"] == []

    await client.send_json_auto_id(
        {"type": "auto_update/waiting/add", "entity_id": OS, "backup": True}
    )
    event = await client.receive_json()
    assert event["event"]["entries"][0]["entity_id"] == OS
    result = await client.receive_json()
    assert result["success"]
    assert result["result"]["after"] == "backup"

    await client.send_json_auto_id(
        {"type": "auto_update/waiting/add", "entity_id": "light.kitchen"}
    )
    result = await client.receive_json()
    assert not result["success"]
    assert result["error"]["code"] == "not_found"

    await client.send_json_auto_id(
        {"type": "auto_update/waiting/add", "entity_id": APP}
    )
    await client.receive_json()
    await client.receive_json()
    await client.send_json_auto_id(
        {"type": "auto_update/waiting/remove", "entity_id": OS}
    )
    event = await client.receive_json()
    assert [e["entity_id"] for e in event["event"]["entries"]] == [APP]
    result = await client.receive_json()
    assert result["result"] == {"removed": True}

    await client.send_json_auto_id({"type": "auto_update/waiting/clear"})
    event = await client.receive_json()
    assert event["event"]["entries"] == []
    assert (await client.receive_json())["success"]
    assert calls == []


async def test_websocket_needs_admin(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    """Only administrators can change the list."""
    _set_update(hass, OS)
    await _setup(hass)
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json_auto_id({"type": "auto_update/waiting/add", "entity_id": OS})
    result = await client.receive_json()
    assert not result["success"]
    assert result["error"]["code"] == "unauthorized"


async def test_subscribe_follows_what_holds_updates_back(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """The page hears when an update starts or ends, even with an empty list."""
    _set_update(hass, OS)
    _set_update(hass, APP)
    await _setup(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "auto_update/waiting/subscribe"})
    assert (await client.receive_json())["success"]
    assert (await client.receive_json())["event"]["blocker"] is None

    _set_update(hass, APP, in_progress=True)
    await hass.async_block_till_done()
    blocker = (await client.receive_json())["event"]["blocker"]
    assert blocker["kind"] == "update"
    assert blocker["entity_id"] == APP

    _set_update(hass, APP, state="off", installed="2.0")
    await hass.async_block_till_done()
    assert (await client.receive_json())["event"]["blocker"] is None

"""Tests for the action queue WebSocket API."""

from unittest.mock import patch

import pytest
from pytest_homeassistant.typing import WebSocketGenerator

from homeassistant.components.action_queue import async_setup
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.setup import async_setup_component


@pytest.fixture(autouse=True)
async def setup_queue(hass: HomeAssistant) -> None:
    """Set up the queue with a busy backup manager."""
    with (
        patch(
            "homeassistant.components.action_queue.manager.async_get_manager",
            side_effect=HomeAssistantError("no backup"),
        ),
        patch(
            "homeassistant.components.action_queue.executors.backup_blocker",
            return_value={"kind": "backup", "state": "create_backup"},
        ),
    ):
        assert await async_setup_component(hass, "websocket_api", {})
        assert await async_setup(hass, {})
        await hass.async_block_till_done()
        yield


async def test_add_list_move_cancel(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """Queue, list, move and cancel over the WebSocket API."""
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "action_queue/subscribe"})
    assert (await client.receive_json())["success"]
    first_event = await client.receive_json()
    assert first_event["event"]["items"] == []
    assert "backup_restore" in first_event["event"]["kinds"]

    await client.send_json_auto_id(
        {
            "type": "action_queue/add",
            "kind": "backup_create_automatic",
            "title": "Backup with automatic settings",
        }
    )
    added = await client.receive_json()
    while "result" not in added:
        added = await client.receive_json()
    assert added["success"], added
    first = added["result"]
    assert first["state"] == "waiting"

    await client.send_json_auto_id(
        {
            "type": "action_queue/add",
            "kind": "backup_restore",
            "title": "Restore 2026-12-11",
            "params": {"backup_id": "abc", "agent_id": "backup.local"},
            "secret": "pw",
        }
    )
    msg = await client.receive_json()
    while "result" not in msg:
        msg = await client.receive_json()
    second = msg["result"]
    assert second["has_secret"] is True
    assert "pw" not in str(second)

    await client.send_json_auto_id({"type": "action_queue/list"})
    msg = await client.receive_json()
    while "result" not in msg:
        msg = await client.receive_json()
    assert [item["id"] for item in msg["result"]["items"]] == [
        first["id"],
        second["id"],
    ]

    await client.send_json_auto_id(
        {"type": "action_queue/move", "item_id": second["id"], "direction": "up"}
    )
    msg = await client.receive_json()
    while "result" not in msg and msg.get("type") != "result":
        msg = await client.receive_json()
    assert msg["success"]

    await client.send_json_auto_id(
        {"type": "action_queue/move", "item_id": second["id"], "direction": "up"}
    )
    msg = await client.receive_json()
    while msg.get("type") != "result":
        msg = await client.receive_json()
    assert not msg["success"]
    assert msg["error"]["code"] == "invalid_state"

    await client.send_json_auto_id({"type": "action_queue/cancel_all"})
    msg = await client.receive_json()
    while msg.get("type") != "result":
        msg = await client.receive_json()
    assert msg["result"] == {"cancelled": 2}


async def test_admin_only(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_admin_user
) -> None:
    """Only admins may use the queue."""
    hass_admin_user.groups = []
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "action_queue/list"})
    msg = await client.receive_json()
    assert not msg["success"]
    assert msg["error"]["code"] == "unauthorized"


async def test_unknown_kind(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """A kind that cannot be queued is refused with a code."""
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(
        {
            "type": "action_queue/add",
            "kind": "app_restart",
            "title": "x",
            "params": {"app": "core_mosquitto"},
        }
    )
    msg = await client.receive_json()
    assert not msg["success"]
    # Without the Supervisor, app actions cannot be queued.
    assert msg["error"]["code"] == "unknown_kind"

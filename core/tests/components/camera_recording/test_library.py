"""Tests for the recordings browser: listing every recording and deleting chosen ones."""

from datetime import timedelta
import os
from pathlib import Path
from unittest.mock import patch

import pytest
from pytest_homeassistant.common import MockConfigEntry
from pytest_homeassistant.typing import WebSocketGenerator

from homeassistant.components.camera_recording.destination import DestinationError
from homeassistant.components.camera_recording.manager import remote_path
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from .conftest import CAMERA, MemorySession, write_segment
from .test_init import setup_entry
from .test_manager import name_at, start_manager


def finished(path: Path, minutes_ago: float) -> Path:
    """Mark a segment as finished some minutes ago."""
    os.utime(
        path,
        (
            path.stat().st_atime,
            (dt_util.utcnow() - timedelta(minutes=minutes_ago)).timestamp(),
        ),
    )
    return path


def window(days: float = 1) -> dict[str, str]:
    """A window that ends now."""
    now = dt_util.utcnow()
    return {
        "start_time": (now - timedelta(days=days)).isoformat(),
        "end_time": (now + timedelta(minutes=1)).isoformat(),
    }


@pytest.mark.usefixtures("no_ffmpeg")
async def test_library_lists_every_recording(
    hass: HomeAssistant,
    local_entry: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """The browser gets every recording newest first, with its place and file."""
    await setup_entry(hass, local_entry)
    manager = local_entry.runtime_data
    older = finished(write_segment(manager.folder(CAMERA), name_at(40), size=10), 35)
    newer = finished(write_segment(manager.folder(CAMERA), name_at(20), size=20), 15)
    await manager.async_copy()

    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "camera_recording/library", **window()})
    response = await client.receive_json()
    assert response["success"]
    result = response["result"]
    assert result["truncated"] is False
    assert result["places"] == [
        {
            "entry_id": local_entry.entry_id,
            "title": local_entry.title,
            "label": manager.destination.label,
            "destination": manager.destination.kind,
            "local": True,
        }
    ]
    assert result["cameras"] == [
        {"entity_id": CAMERA, "entry_id": local_entry.entry_id}
    ]
    assert [item["name"] for item in result["recordings"]] == [newer.name, older.name]
    first = result["recordings"][0]
    assert first["here"] is True
    assert first["away"] is False
    assert first["kind"] == "recording"
    assert first["size"] == 20
    assert first["path"] == str(newer)


@pytest.mark.usefixtures("no_ffmpeg")
async def test_library_rejects_long_or_backwards_windows(
    hass: HomeAssistant,
    local_entry: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """At most 92 days, and the start must come first."""
    await setup_entry(hass, local_entry)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "camera_recording/library", **window(93)})
    response = await client.receive_json()
    assert response["error"]["code"] == "invalid_time"
    now = dt_util.utcnow()
    await client.send_json_auto_id(
        {
            "type": "camera_recording/library",
            "start_time": now.isoformat(),
            "end_time": (now - timedelta(hours=1)).isoformat(),
        }
    )
    response = await client.receive_json()
    assert response["error"]["code"] == "invalid_time"


@pytest.mark.usefixtures("no_ffmpeg")
async def test_library_and_delete_need_an_administrator(
    hass: HomeAssistant,
    local_entry: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    """Someone who is not an administrator can neither list nor delete."""
    await setup_entry(hass, local_entry)
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json_auto_id({"type": "camera_recording/library", **window()})
    response = await client.receive_json()
    assert response["error"]["code"] == "unauthorized"
    await client.send_json_auto_id(
        {
            "type": "camera_recording/delete",
            "recordings": [
                {
                    "entry_id": local_entry.entry_id,
                    "entity_id": CAMERA,
                    "name": name_at(5),
                }
            ],
        }
    )
    response = await client.receive_json()
    assert response["error"]["code"] == "unauthorized"


@pytest.mark.usefixtures("no_ffmpeg")
async def test_delete_removes_files_and_reports_unknown_names(
    hass: HomeAssistant,
    local_entry: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """Deleting removes the file and the index entry; an unknown name is reported."""
    await setup_entry(hass, local_entry)
    manager = local_entry.runtime_data
    keep = finished(write_segment(manager.folder(CAMERA), name_at(40), size=10), 35)
    doomed = finished(write_segment(manager.folder(CAMERA), name_at(20), size=30), 15)
    await manager.async_copy()

    client = await hass_ws_client(hass)
    unknown = name_at(500)
    await client.send_json_auto_id(
        {
            "type": "camera_recording/delete",
            "recordings": [
                {"entry_id": local_entry.entry_id, "entity_id": CAMERA, "name": n}
                for n in (doomed.name, unknown)
            ]
            + [{"entry_id": "nowhere", "entity_id": CAMERA, "name": keep.name}],
        }
    )
    response = await client.receive_json()
    assert response["success"]
    result = response["result"]
    assert result["deleted"] == [
        {"entry_id": local_entry.entry_id, "entity_id": CAMERA, "name": doomed.name}
    ]
    assert result["freed"] == 30
    assert {item["name"] for item in result["failed"]} == {unknown, keep.name}
    assert not doomed.exists()
    assert keep.exists()
    assert doomed.name not in manager.segments[CAMERA]
    assert keep.name in manager.segments[CAMERA]


@pytest.mark.usefixtures("no_ffmpeg")
async def test_delete_removes_the_copy_at_the_destination(
    hass: HomeAssistant, remote_entry: MockConfigEntry, remote_store: dict[str, bytes]
) -> None:
    """A recording kept only at the destination is deleted there too."""
    remote_entry.add_to_hass(hass)
    manager = await start_manager(hass, remote_entry)
    old = finished(write_segment(manager.folder(CAMERA), name_at(180)), 175)
    await manager.async_copy()
    assert not old.exists()
    assert remote_path(CAMERA, old.name) in remote_store

    gone, missing = await manager.async_delete_segments(CAMERA, [old.name])
    assert gone == [old.name]
    assert missing == []
    assert remote_path(CAMERA, old.name) not in remote_store
    assert old.name not in manager.segments[CAMERA]
    await manager.async_stop()


@pytest.mark.usefixtures("no_ffmpeg")
async def test_delete_keeps_everything_when_the_destination_is_offline(
    hass: HomeAssistant, remote_entry: MockConfigEntry, remote_store: dict[str, bytes]
) -> None:
    """When the destination cannot be reached, nothing is deleted anywhere."""
    remote_entry.add_to_hass(hass)
    manager = await start_manager(hass, remote_entry)
    recent = finished(write_segment(manager.folder(CAMERA), name_at(10)), 5)
    await manager.async_copy()
    assert recent.exists()
    with patch.object(
        MemorySession,
        "delete",
        side_effect=DestinationError("The share is offline"),
        autospec=True,
    ):
        gone, missing = await manager.async_delete_segments(CAMERA, [recent.name])
    assert gone == []
    assert missing == [recent.name]
    assert recent.exists()
    assert recent.name in manager.segments[CAMERA]
    assert remote_path(CAMERA, recent.name) in remote_store
    await manager.async_stop()

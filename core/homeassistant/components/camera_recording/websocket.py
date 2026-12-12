"""WebSocket commands for the camera timeline and the recording status."""

from typing import Any

import probatio

from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import config_validation as cv
from homeassistant.util import dt as dt_util

from .const import (
    CONF_KEEP_DAYS,
    DOMAIN,
    MAX_CLIP_SECONDS_LIVE,
    MAX_CLIPS_PER_HOUR,
    MAX_KEEP_DAYS,
    MAX_POST_SECONDS,
    MAX_PRE_SECONDS,
    MIN_CLIP_SECONDS,
    MIN_CLIPS_PER_HOUR,
    MIN_KEEP_DAYS,
    MIN_POST_SECONDS,
    MIN_PRE_SECONDS,
    MODES,
)
from .manager import ModeError, RecordingManager
from .registry_place import annotate_segments

MAX_WINDOW_SECONDS = 8 * 86400
# The recordings browser may ask for a longer window than the timeline.
MAX_LIBRARY_SECONDS = 92 * 86400
# Most recordings the browser gets in one answer, newest first.
LIBRARY_LIMIT = 20000
# Most recordings deleted in one request.
DELETE_LIMIT = 5000


def _managers(hass: HomeAssistant) -> list[RecordingManager]:
    return [
        entry.runtime_data
        for entry in hass.config_entries.async_entries(DOMAIN)
        if entry.state is ConfigEntryState.LOADED
    ]


@callback
def async_register_websocket(hass: HomeAssistant) -> None:
    """Register the commands."""
    websocket_api.async_register_command(hass, ws_segments)
    websocket_api.async_register_command(hass, ws_status)
    websocket_api.async_register_command(hass, ws_pause)
    websocket_api.async_register_command(hass, ws_set_mode)
    websocket_api.async_register_command(hass, ws_set_live)
    websocket_api.async_register_command(hass, ws_test_clip)
    websocket_api.async_register_command(hass, ws_set_keep_days)
    websocket_api.async_register_command(hass, ws_library)
    websocket_api.async_register_command(hass, ws_delete)


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "camera_recording/segments",
        probatio.Required("entity_id"): cv.entity_id,
        probatio.Required("start_time"): str,
        probatio.Required("end_time"): str,
    }
)
@callback
def ws_segments(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Recorded segments of one camera between two times, from every destination."""
    entity_id = msg["entity_id"]
    if not connection.user.permissions.check_entity(entity_id, POLICY_READ):
        raise Unauthorized(entity_id=entity_id)
    start = dt_util.parse_datetime(msg["start_time"])
    end = dt_util.parse_datetime(msg["end_time"])
    if start is None or end is None or end <= start:
        connection.send_error(
            msg["id"], "invalid_time", "Give a start time before the end time"
        )
        return
    if (end - start).total_seconds() > MAX_WINDOW_SECONDS:
        connection.send_error(
            msg["id"], "invalid_time", "Ask for at most 8 days at a time"
        )
        return
    recorded = False
    segments: list[dict[str, Any]] = []
    for manager in _managers(hass):
        if entity_id not in manager.cameras:
            continue
        recorded = True
        segments.extend(
            {
                "entry_id": manager.entry.entry_id,
                "name": seg.name,
                "start": seg.start,
                "end": seg.end,
                "size": seg.size,
                "here": seg.local,
                "kind": seg.kind,
            }
            for seg in manager.segments_between(
                entity_id, start.timestamp(), end.timestamp()
            )
        )
    states = [
        manager.recorders[entity_id].state
        for manager in _managers(hass)
        if entity_id in manager.recorders
    ]
    segments = annotate_segments(
        hass, entity_id, segments, start.timestamp(), end.timestamp()
    )
    modes: list[dict[str, Any]] = []
    for manager in _managers(hass):
        if entity_id not in manager.cameras:
            continue
        rows = manager.mode_history.get(entity_id, [])
        before = [row for row in rows if row[0] <= start.timestamp()][-1:]
        inside = [row for row in rows if start.timestamp() < row[0] < end.timestamp()]
        modes.extend({"since": row[0], "mode": row[1]} for row in before + inside)
    events: list[dict[str, Any]] = []
    camera: dict[str, Any] | None = None
    for manager in _managers(hass):
        if entity_id not in manager.cameras:
            continue
        events.extend(
            manager.events_between(entity_id, start.timestamp(), end.timestamp())
        )
        camera = manager.camera_summary(entity_id)
    events.sort(key=lambda item: item["start"])
    connection.send_result(
        msg["id"],
        {
            "events": events,
            "camera": camera,
            "modes": modes,
            "recorded": recorded,
            "recording": any(state == "recording" for state in states),
            "states": states,
            "segments": segments,
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "camera_recording/status"})
@callback
def ws_status(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Every destination with its cameras, space and copy state."""
    connection.send_result(msg["id"], [manager.status() for manager in _managers(hass)])


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "camera_recording/pause",
        probatio.Required("entry_id"): str,
        probatio.Optional("entity_id"): cv.entity_id,
        probatio.Required("paused"): bool,
    }
)
@websocket_api.async_response
async def ws_pause(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Pause or resume one camera, or every camera of a destination."""
    manager = next(
        (m for m in _managers(hass) if m.entry.entry_id == msg["entry_id"]), None
    )
    if manager is None:
        connection.send_error(msg["id"], "not_found", "No such recording destination")
        return
    cameras = [msg["entity_id"]] if "entity_id" in msg else list(manager.cameras)
    if any(cam not in manager.recorders for cam in cameras):
        connection.send_error(
            msg["id"], "not_found", "That camera is not recorded here"
        )
        return
    for cam in cameras:
        await manager.async_set_paused(cam, msg["paused"])
    connection.send_result(msg["id"], manager.status())


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "camera_recording/set_mode",
        probatio.Required("entry_id"): str,
        probatio.Required("entity_id"): cv.entity_id,
        probatio.Required("mode"): probatio.In(MODES),
        probatio.Optional("pre"): probatio.All(
            int, probatio.Range(min=MIN_PRE_SECONDS, max=MAX_PRE_SECONDS)
        ),
        probatio.Optional("post"): probatio.All(
            int, probatio.Range(min=MIN_POST_SECONDS, max=MAX_POST_SECONDS)
        ),
        probatio.Optional("sources"): probatio.Any(None, [cv.string]),
    }
)
@websocket_api.async_response
async def ws_set_mode(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Choose how much of one camera is kept: all day, light, or off."""
    manager = next(
        (m for m in _managers(hass) if m.entry.entry_id == msg["entry_id"]), None
    )
    if manager is None or msg["entity_id"] not in manager.recorders:
        connection.send_error(
            msg["id"], "not_found", "That camera is not recorded here"
        )
        return
    try:
        await manager.async_set_mode(
            msg["entity_id"],
            msg["mode"],
            msg.get("pre"),
            msg.get("post"),
            msg.get("sources", False),
        )
    except ModeError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"], manager.status())


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "camera_recording/set_live",
        probatio.Required("entry_id"): str,
        probatio.Required("entity_id"): cv.entity_id,
        probatio.Optional("live"): probatio.Any(None, bool),
        probatio.Optional("clip_seconds"): probatio.All(
            int, probatio.Range(min=MIN_CLIP_SECONDS, max=MAX_CLIP_SECONDS_LIVE)
        ),
        probatio.Optional("clips_per_hour"): probatio.All(
            int, probatio.Range(min=MIN_CLIPS_PER_HOUR, max=MAX_CLIPS_PER_HOUR)
        ),
    }
)
@websocket_api.async_response
async def ws_set_live(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Choose whether live video is recorded around events, for how long and how often."""
    manager = next(
        (m for m in _managers(hass) if m.entry.entry_id == msg["entry_id"]), None
    )
    if manager is None or msg["entity_id"] not in manager.recorders:
        connection.send_error(
            msg["id"], "not_found", "That camera is not recorded here"
        )
        return
    await manager.async_set_live_options(
        msg["entity_id"],
        change_live="live" in msg,
        live=msg.get("live"),
        clip_seconds=msg.get("clip_seconds"),
        clips_per_hour=msg.get("clips_per_hour"),
    )
    connection.send_result(msg["id"], manager.status())


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "camera_recording/test_clip",
        probatio.Required("entry_id"): str,
        probatio.Required("entity_id"): cv.entity_id,
    }
)
@websocket_api.async_response
async def ws_test_clip(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Record a short live clip of one camera now and say how it went."""
    manager = next(
        (m for m in _managers(hass) if m.entry.entry_id == msg["entry_id"]), None
    )
    if manager is None or msg["entity_id"] not in manager.recorders:
        connection.send_error(
            msg["id"], "not_found", "That camera is not recorded here"
        )
        return
    result = await manager.async_test_clip(msg["entity_id"])
    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "camera_recording/set_keep_days",
        probatio.Required("entry_id"): str,
        probatio.Required("keep_days"): probatio.All(
            int, probatio.Range(min=MIN_KEEP_DAYS, max=MAX_KEEP_DAYS)
        ),
    }
)
@websocket_api.async_response
async def ws_set_keep_days(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Choose how many days recordings and event clips are kept. Recording does not stop."""
    manager = next(
        (m for m in _managers(hass) if m.entry.entry_id == msg["entry_id"]), None
    )
    if manager is None:
        connection.send_error(msg["id"], "not_found", "No such recording destination")
        return
    entry = manager.entry
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, CONF_KEEP_DAYS: msg["keep_days"]}
    )
    await manager.async_apply_options(entry.options)
    connection.send_result(msg["id"], manager.status())


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "camera_recording/library",
        probatio.Required("start_time"): str,
        probatio.Required("end_time"): str,
    }
)
@websocket_api.require_admin
@callback
def ws_library(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Every recording of every camera and place in a window, for the recordings browser."""
    start = dt_util.parse_datetime(msg["start_time"])
    end = dt_util.parse_datetime(msg["end_time"])
    if start is None or end is None or end <= start:
        connection.send_error(
            msg["id"], "invalid_time", "Give a start time before the end time"
        )
        return
    if (end - start).total_seconds() > MAX_LIBRARY_SECONDS:
        connection.send_error(
            msg["id"], "invalid_time", "Ask for at most 92 days at a time"
        )
        return
    begin, finish = start.timestamp(), end.timestamp()
    places: list[dict[str, Any]] = []
    cameras: list[dict[str, Any]] = []
    recordings: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    for manager in _managers(hass):
        entry_id = manager.entry.entry_id
        places.append(
            {
                "entry_id": entry_id,
                "title": manager.entry.title,
                "label": manager.destination.label,
                "destination": manager.destination.kind,
                "local": manager.destination.is_local,
            }
        )
        for entity_id in manager.cameras:
            cameras.append({"entity_id": entity_id, "entry_id": entry_id})
            folder = manager.folder(entity_id)
            recordings.extend(
                {
                    "entry_id": entry_id,
                    "entity_id": entity_id,
                    "name": seg.name,
                    "start": seg.start,
                    "end": seg.end,
                    "size": seg.size,
                    "here": seg.local,
                    "away": seg.remote and not manager.destination.is_local,
                    "kind": seg.kind,
                    "path": str(folder / seg.name) if seg.local else None,
                }
                for seg in manager.segments_between(entity_id, begin, finish)
            )
            events.extend(
                {
                    "entity_id": entity_id,
                    "start": record["start"],
                    "name": record.get("name"),
                }
                for record in manager.events_between(entity_id, begin, finish)
            )
    recordings.sort(key=lambda item: item["start"], reverse=True)
    truncated = len(recordings) > LIBRARY_LIMIT
    connection.send_result(
        msg["id"],
        {
            "places": places,
            "cameras": cameras,
            "recordings": recordings[:LIBRARY_LIMIT],
            "events": sorted(events, key=lambda item: item["start"]),
            "truncated": truncated,
        },
    )


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "camera_recording/delete",
        probatio.Required("recordings"): [
            {
                probatio.Required("entry_id"): str,
                probatio.Required("entity_id"): cv.entity_id,
                probatio.Required("name"): str,
            }
        ],
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Delete chosen recordings here and at their destination."""
    items = msg["recordings"]
    if len(items) > DELETE_LIMIT:
        connection.send_error(
            msg["id"],
            "too_many",
            f"Delete at most {DELETE_LIMIT} recordings at a time",
        )
        return
    managers = {manager.entry.entry_id: manager for manager in _managers(hass)}
    grouped: dict[tuple[str, str], list[str]] = {}
    failed: list[dict[str, str]] = []
    for item in items:
        if item["entry_id"] not in managers:
            failed.append(item)
            continue
        grouped.setdefault((item["entry_id"], item["entity_id"]), []).append(
            item["name"]
        )
    deleted: list[dict[str, str]] = []
    freed = 0
    for (entry_id, entity_id), names in grouped.items():
        manager = managers[entry_id]
        sizes = {
            name: seg.size
            for name, seg in manager.segments.get(entity_id, {}).items()
            if name in names
        }
        gone, missing = await manager.async_delete_segments(entity_id, names)
        freed += sum(sizes.get(name, 0) for name in gone)
        deleted.extend(
            {"entry_id": entry_id, "entity_id": entity_id, "name": name}
            for name in gone
        )
        failed.extend(
            {"entry_id": entry_id, "entity_id": entity_id, "name": name}
            for name in missing
        )
    connection.send_result(
        msg["id"], {"deleted": deleted, "failed": failed, "freed": freed}
    )

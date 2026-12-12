"""Tests for the small stills the recordings browser shows."""

from collections.abc import Generator
from datetime import timedelta
import os
from pathlib import Path
import shutil
import subprocess
from unittest.mock import MagicMock, patch

import pytest
from pytest_homeassistant.common import MockConfigEntry
from pytest_homeassistant.typing import ClientSessionGenerator

from homeassistant.components.camera_recording.previews import (
    async_make_still,
    still_command,
)
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from .conftest import CAMERA, write_segment
from .test_init import setup_entry
from .test_manager import name_at, start_manager

JPEG = b"\xff\xd8\xff\xe0still"


@pytest.fixture
def fake_still() -> Generator[list[tuple[Path, bytes]]]:
    """Make stills without ffmpeg, and note each source and what it held."""
    made: list[tuple[Path, bytes]] = []

    async def _make(binary: str, source: Path, target: Path) -> bool:
        made.append((source, source.read_bytes()))
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(JPEG)
        return True

    with (
        patch(
            "homeassistant.components.camera_recording.manager.async_make_still",
            side_effect=_make,
        ),
        patch(
            "homeassistant.components.camera_recording.manager.get_ffmpeg_manager",
            return_value=MagicMock(binary="ffmpeg"),
        ),
    ):
        yield made


def age(path: Path, minutes: float) -> None:
    """Mark a segment file as last written some minutes ago."""
    os.utime(
        path,
        (
            path.stat().st_atime,
            (dt_util.utcnow() - timedelta(minutes=minutes)).timestamp(),
        ),
    )


def test_still_command() -> None:
    """The command writes one small JPEG frame, a moment in when asked."""
    command = still_command("ffmpeg", Path("/in.mp4"), Path("/out.part"), 0.5)
    assert command[:2] == ["ffmpeg", "-hide_banner"]
    assert command[command.index("-ss") + 1] == "0.5"
    assert command[command.index("-frames:v") + 1] == "1"
    assert command[command.index("-f") + 1] == "mjpeg"
    assert command[-1] == "/out.part"
    assert "-ss" not in still_command("ffmpeg", Path("/in"), Path("/out"), 0)


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")
async def test_make_still_with_ffmpeg(tmp_path: Path) -> None:
    """A real still is a JPEG; a file that is not a video leaves nothing behind."""
    video = tmp_path / "clip.mp4"
    subprocess.run(  # noqa: ASYNC221
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc=duration=1:size=640x360:rate=10",
            "-pix_fmt",
            "yuv420p",
            str(video),
        ],
        check=True,
    )
    target = tmp_path / "stills" / "clip.mp4.jpg"

    assert await async_make_still("ffmpeg", video, target)
    assert target.read_bytes()[:2] == b"\xff\xd8"

    broken = tmp_path / "broken.mp4"
    broken.write_bytes(b"x" * 100)
    other = tmp_path / "stills" / "broken.mp4.jpg"
    assert not await async_make_still("ffmpeg", broken, other)
    assert not other.exists()
    assert sorted(p.name for p in target.parent.iterdir()) == ["clip.mp4.jpg"]


@pytest.mark.usefixtures("no_ffmpeg")
async def test_still_kept_before_the_copy_here_goes(
    hass: HomeAssistant,
    remote_entry: MockConfigEntry,
    remote_store: dict[str, bytes],
    fake_still: list[tuple[Path, bytes]],
) -> None:
    """A still is made from the file here before the copy here is trimmed."""
    remote_entry.add_to_hass(hass)
    hass.config_entries.async_update_entry(
        remote_entry, options={**remote_entry.options, "buffer_hours": 0}
    )
    manager = await start_manager(hass, remote_entry)
    segment = write_segment(manager.folder(CAMERA), name_at(30), size=42)
    age(segment, 25)

    await manager.async_copy()

    assert not segment.exists()
    assert fake_still == [(segment, b"x" * 42)]
    still = manager.still_path(CAMERA, segment.name)
    assert still.read_bytes() == JPEG
    # Asking again uses the kept still and fetches nothing.
    assert await manager.async_still(CAMERA, segment.name) == still
    assert len(fake_still) == 1
    await manager.async_stop()


@pytest.mark.usefixtures("no_ffmpeg")
async def test_still_made_from_the_destination_once(
    hass: HomeAssistant,
    remote_entry: MockConfigEntry,
    remote_store: dict[str, bytes],
    fake_still: list[tuple[Path, bytes]],
) -> None:
    """An older file kept only there is fetched once, and the fetched copy goes."""
    remote_entry.add_to_hass(hass)
    hass.config_entries.async_update_entry(
        remote_entry, options={**remote_entry.options, "buffer_hours": 0}
    )
    manager = await start_manager(hass, remote_entry)
    segment = write_segment(manager.folder(CAMERA), name_at(30), size=42)
    age(segment, 25)
    await manager.async_copy()
    # As if the file had gone before stills were kept.
    manager.still_path(CAMERA, segment.name).unlink()
    fake_still.clear()

    still = await manager.async_still(CAMERA, segment.name)

    assert still == manager.still_path(CAMERA, segment.name)
    assert still.read_bytes() == JPEG
    assert [content for _source, content in fake_still] == [b"x" * 42]
    assert not (manager.preview_root / ".work").exists()
    assert not segment.exists()
    assert await manager.async_still(CAMERA, "20200101T000000Z.mp4") is None
    await manager.async_stop()


@pytest.mark.usefixtures("no_ffmpeg")
async def test_still_goes_with_its_recording(
    hass: HomeAssistant,
    remote_entry: MockConfigEntry,
    remote_store: dict[str, bytes],
    fake_still: list[tuple[Path, bytes]],
) -> None:
    """Deleting a recording removes its still too."""
    remote_entry.add_to_hass(hass)
    manager = await start_manager(hass, remote_entry)
    segment = write_segment(manager.folder(CAMERA), name_at(30), size=42)
    age(segment, 25)
    await manager.async_copy()
    still = await manager.async_still(CAMERA, segment.name)
    assert still is not None and still.exists()

    deleted, failed = await manager.async_delete_segments(CAMERA, [segment.name])

    assert deleted == [segment.name]
    assert failed == []
    assert not still.exists()
    await manager.async_stop()


@pytest.mark.usefixtures("no_ffmpeg")
async def test_preview_view(
    hass: HomeAssistant,
    local_entry: MockConfigEntry,
    hass_client: ClientSessionGenerator,
    fake_still: list[tuple[Path, bytes]],
) -> None:
    """The preview address sends the still as a JPEG, and refuses what it should."""
    await setup_entry(hass, local_entry)
    manager = local_entry.runtime_data
    segment = write_segment(manager.folder(CAMERA), name_at(20), size=64)
    age(segment, 15)
    await manager.async_copy()

    http = await hass_client()
    url = (
        f"/api/camera_recording/preview/{local_entry.entry_id}/{CAMERA}/{segment.name}"
    )
    resp = await http.get(url)
    assert resp.status == 200
    assert resp.headers["Content-Type"] == "image/jpeg"
    assert await resp.read() == JPEG
    assert (
        await http.get(url.replace(segment.name, "20200101T000000Z.mp4"))
    ).status == 404
    assert (await http.get(url.replace(CAMERA, "camera.garden"))).status == 404
    assert (
        await http.get(url.replace(segment.name, "..%2F..%2Fsecrets.yaml"))
    ).status in (400, 404)

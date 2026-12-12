"""Tests for keeping camera recordings only in the cloud.

A recording on this system may be removed only after a cloud place that is on and
running holds it with the same size and checksum. Nothing else may remove it.
"""

from collections.abc import AsyncGenerator
from datetime import timedelta
import hashlib
from pathlib import Path
import time
from typing import Any
from unittest.mock import patch

from freezegun.api import FrozenDateTimeFactory
import pytest
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed
from pytest_homeassistant.typing import WebSocketGenerator

from homeassistant.components.camera_recording.cloud import (
    DRIVE_GOOGLE,
    DRIVE_ONEDRIVE,
    HASH_MD5,
    HASH_QUICKXOR,
    HASH_SHA256,
    REASON_CHECK_FAILED,
    REASON_DRIVE_ERROR,
    REASON_NO_CLOUD,
    DriveError,
    RemoteCheck,
    hash_file,
    same_hash,
)
from homeassistant.components.camera_recording.cloud_websocket import (
    async_register_cloud_websocket,
)
from homeassistant.components.camera_recording.const import SEGMENT_TIME_FORMAT
from homeassistant.components.camera_recording.events import ClipReason, ClipState
from homeassistant.components.camera_recording.manager import RecordingManager
from homeassistant.components.camera_recording.uploader import (
    BATCH_EVERY,
    DATA_UPLOADER,
    SEND_EVERYTHING,
    STORAGE_KEY,
    CloudUploader,
)
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from .conftest import CAMERA
from .test_uploader import FakeDrive


class CheckingDrive(FakeDrive):
    """A fake drive that also answers for what it holds, like a real one would."""

    def __init__(self, hass: HomeAssistant, domain: str) -> None:
        """Answer with SHA-256 by default."""
        super().__init__(hass, domain)
        self.algorithm: str | None = HASH_SHA256
        self.check_fails_with: str | None = None
        self.damaged: set[str] = set()
        self.wrong_size: set[str] = set()
        self.checks = 0

    async def check(self, file_id: str) -> RemoteCheck:
        """What the drive holds, fresh."""
        self.checks += 1
        if not self.is_loaded:
            raise DriveError("not_loaded")
        if self.check_fails_with:
            raise DriveError(self.check_fails_with)
        if file_id not in self.files:
            return RemoteCheck(present=False)
        data = self.files[file_id][2]
        if file_id in self.damaged:
            data = data[:-1] + b"?"
        size = len(data) + (1 if file_id in self.wrong_size else 0)
        if self.algorithm is None:
            return RemoteCheck(present=True, size=size)
        digest = hashlib.new(self.algorithm, data).hexdigest().upper()
        return RemoteCheck(present=True, size=size, hashes={self.algorithm: digest})


def segment_name(minutes_ago: float) -> str:
    """A segment file name that started some minutes ago."""
    start = dt_util.utcnow() - timedelta(minutes=minutes_ago)
    return start.strftime(SEGMENT_TIME_FORMAT) + ".mp4"


@pytest.fixture
async def place(
    hass: HomeAssistant, local_entry: MockConfigEntry, no_ffmpeg: None
) -> AsyncGenerator[
    tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager]
]:
    """A real recording manager on a local folder, and an uploader with two drives."""
    local_entry.add_to_hass(hass)
    manager = RecordingManager(hass, local_entry)
    await manager.async_start()
    one = CheckingDrive(hass, DRIVE_ONEDRIVE)
    google = CheckingDrive(hass, DRIVE_GOOGLE)
    uploader = CloudUploader(
        hass,
        {DRIVE_ONEDRIVE: one, DRIVE_GOOGLE: google},
        bytes_per_second=0,
        settle_seconds=0,
    )
    hass.data[DATA_UPLOADER] = uploader
    await uploader.async_load()
    uploader.async_attach(manager)
    yield uploader, one, google, manager
    await uploader.async_stop()
    await manager.async_stop()


def add_recording(
    manager: RecordingManager, minutes_ago: float, data: bytes
) -> tuple[str, Path]:
    """Write a finished recording and index it."""
    name = segment_name(minutes_ago)
    folder = manager.folder(CAMERA)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    path.write_bytes(data)
    return name, path


async def send_all(
    uploader: CloudUploader, manager: RecordingManager, domain: str
) -> None:
    """Turn a drive on for everything and send what is waiting."""
    await manager._async_scan()
    with patch.object(uploader, "_start_worker"):
        await uploader.async_set(domain, enabled=True, send=SEND_EVERYTHING)
    uploader.states[domain].settings.enabled_at = 0.0
    await uploader.async_scan(manager)
    while await uploader.async_send_next(domain):
        pass


async def cloud_only(uploader: CloudUploader) -> None:
    """Stop keeping recordings on this system."""
    await uploader.async_set_keep_local(False)


@pytest.mark.usefixtures("no_ffmpeg")
async def test_kept_here_by_default(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """By default nothing is removed, even when the cloud holds every recording."""
    uploader, one, _google, manager = place
    _name, path = add_recording(manager, 30, b"a" * 200)
    await send_all(uploader, manager, DRIVE_ONEDRIVE)
    assert one.files
    assert uploader.status()["this_system"]["keep"] is True
    assert await uploader.async_run_batch() is None
    assert path.is_file()
    assert one.checks == 0


@pytest.mark.usefixtures("no_ffmpeg")
async def test_checked_upload_is_removed_here(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """A recording the cloud holds with the same size and checksum leaves this system."""
    uploader, one, _google, manager = place
    name, path = add_recording(manager, 30, b"a" * 200)
    await send_all(uploader, manager, DRIVE_ONEDRIVE)
    await cloud_only(uploader)

    result = await uploader.async_run_batch()

    assert result is not None
    assert result["reason"] is None
    assert result["removed_files"] == 1
    assert result["removed_bytes"] == 200
    assert not path.exists()
    assert name not in manager.segments[CAMERA]
    # The cloud copy is untouched.
    assert len(one.files) == 1
    assert uploader.status()["this_system"]["last_batch"]["removed_files"] == 1


@pytest.mark.usefixtures("no_ffmpeg")
async def test_never_removed_without_an_upload(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """A recording that was never sent stays, even with a working cloud place on."""
    uploader, _one, _google, manager = place
    sent_name, sent_path = add_recording(manager, 40, b"s" * 100)
    await send_all(uploader, manager, DRIVE_ONEDRIVE)
    # Written after the drive was turned on and never sent.
    _late, late_path = add_recording(manager, 10, b"l" * 100)
    await manager._async_scan()
    await cloud_only(uploader)

    result = await uploader.async_run_batch()

    assert result is not None
    assert result["removed_files"] == 1
    assert result["kept_files"] == 1
    assert not sent_path.exists()
    assert late_path.is_file()
    assert sent_name not in manager.segments[CAMERA]


@pytest.mark.usefixtures("no_ffmpeg")
@pytest.mark.parametrize(
    ("setting", "detail"),
    [("damaged", "checksum"), ("wrong_size", "size"), ("no_hash", "no checksum")],
)
async def test_failed_check_keeps_the_file(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
    setting: str,
    detail: str,
) -> None:
    """A different checksum, a different size or no checksum at all keeps the file."""
    uploader, one, _google, manager = place
    _name, path = add_recording(manager, 30, b"a" * 200)
    await send_all(uploader, manager, DRIVE_ONEDRIVE)
    file_id = next(iter(one.files))
    if setting == "damaged":
        one.damaged.add(file_id)
    elif setting == "wrong_size":
        one.wrong_size.add(file_id)
    else:
        one.algorithm = None
    await cloud_only(uploader)

    result = await uploader.async_run_batch()

    assert result is not None, detail
    assert result["removed_files"] == 0
    assert result["failed_checks"] == 1
    assert result["reason"] == REASON_CHECK_FAILED
    assert path.is_file()


@pytest.mark.usefixtures("no_ffmpeg")
async def test_removed_from_the_cloud_keeps_the_file(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """A file that is no longer on the drive is not a checked upload."""
    uploader, one, _google, manager = place
    _name, path = add_recording(manager, 30, b"a" * 200)
    await send_all(uploader, manager, DRIVE_ONEDRIVE)
    one.files.clear()
    await cloud_only(uploader)

    result = await uploader.async_run_batch()

    assert result is not None
    assert result["removed_files"] == 0
    assert path.is_file()


@pytest.mark.usefixtures("no_ffmpeg")
@pytest.mark.parametrize("how", ["off", "not_running"])
async def test_nothing_removed_without_a_working_cloud_place(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
    how: str,
) -> None:
    """With no cloud place on and running, nothing is removed and the reason is shown."""
    uploader, one, _google, manager = place
    _name, path = add_recording(manager, 30, b"a" * 200)
    await send_all(uploader, manager, DRIVE_ONEDRIVE)
    if how == "off":
        await uploader.async_set(DRIVE_ONEDRIVE, enabled=False)
    else:
        one.is_loaded = False
    await cloud_only(uploader)

    result = await uploader.async_run_batch()

    assert result is not None
    assert result["reason"] == REASON_NO_CLOUD
    assert result["removed_files"] == 0
    assert path.is_file()
    status = uploader.status()["this_system"]
    assert status["cloud_ready"] is False
    assert status["last_batch"]["reason"] == REASON_NO_CLOUD
    assert one.checks == 0


@pytest.mark.usefixtures("no_ffmpeg")
async def test_failed_batch_removes_nothing(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """A cloud place that errors mid-batch stops it before anything is removed."""
    uploader, one, _google, manager = place
    paths = [add_recording(manager, 50 - i, bytes([65 + i]) * 100)[1] for i in range(3)]
    await send_all(uploader, manager, DRIVE_ONEDRIVE)
    await cloud_only(uploader)
    calls = 0
    real_check = one.check

    async def _fails_on_second(file_id: str) -> RemoteCheck:
        nonlocal calls
        calls += 1
        if calls == 2:
            raise DriveError(REASON_DRIVE_ERROR)
        return await real_check(file_id)

    with patch.object(one, "check", _fails_on_second):
        result = await uploader.async_run_batch()

    assert result is not None
    assert result["reason"] == REASON_DRIVE_ERROR
    assert result["drive"] == DRIVE_ONEDRIVE
    assert result["removed_files"] == 0
    assert all(path.is_file() for path in paths)
    assert (
        uploader.status()["drives"][0]["last_problem"]["reason"] == REASON_DRIVE_ERROR
    )

    # The next batch, with the drive answering again, removes them.
    result = await uploader.async_run_batch()
    assert result is not None
    assert result["removed_files"] == 3
    assert not any(path.exists() for path in paths)


@pytest.mark.usefixtures("no_ffmpeg")
async def test_file_changed_after_check_is_kept(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """The removal itself refuses a file whose size is not the size that was checked."""
    _uploader, _one, _google, manager = place
    name, path = add_recording(manager, 30, b"a" * 200)
    await manager._async_scan()
    assert await manager.async_remove_local(CAMERA, name, 199) is None
    assert path.is_file()
    assert await manager.async_remove_local(CAMERA, name, 200) == 200
    assert not path.exists()


@pytest.mark.usefixtures("no_ffmpeg")
async def test_saved_clip_record_says_in_cloud(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """An event whose clip now lives only in the cloud says so, not that it was lost."""
    _uploader, _one, _google, manager = place
    name, _path = add_recording(manager, 30, b"a" * 200)
    await manager._async_scan()
    record = manager._open_record(CAMERA, time.time())
    record.state = ClipState.SAVED
    record.name = name
    assert await manager.async_remove_local(CAMERA, name, 200) == 200
    assert record.state is ClipState.NONE
    assert record.reason is ClipReason.IN_CLOUD


@pytest.mark.usefixtures("no_ffmpeg")
async def test_turned_back_on_stops_removing(
    hass: HomeAssistant,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """Keeping recordings here again stops the batch before any removal."""
    uploader, one, _google, manager = place
    _name, path = add_recording(manager, 30, b"a" * 200)
    await send_all(uploader, manager, DRIVE_ONEDRIVE)
    await cloud_only(uploader)
    real_check = one.check

    async def _turn_back_on(file_id: str) -> RemoteCheck:
        uploader.this_system.keep = True
        return await real_check(file_id)

    with patch.object(one, "check", _turn_back_on):
        result = await uploader.async_run_batch()
    assert result is not None
    assert result["removed_files"] == 0
    assert path.is_file()


@pytest.mark.usefixtures("no_ffmpeg")
async def test_one_batch_an_hour(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """The batch runs on the hour timer, not when the switch is turned off."""
    uploader, _one, _google, manager = place
    _name, path = add_recording(manager, 30, b"a" * 200)
    await send_all(uploader, manager, DRIVE_ONEDRIVE)
    await cloud_only(uploader)
    await hass.async_block_till_done()
    assert path.is_file()
    assert uploader.status()["this_system"]["next_batch_at"] is not None

    freezer.tick(BATCH_EVERY - timedelta(minutes=1))
    async_fire_time_changed(hass)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert path.is_file()

    freezer.tick(timedelta(minutes=2))
    async_fire_time_changed(hass)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert not path.exists()


@pytest.mark.usefixtures("no_ffmpeg")
async def test_setting_is_stored(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """The choice and the last batch survive a restart; anything odd keeps files here."""
    uploader, _one, _google, _manager = place
    await cloud_only(uploader)
    await uploader.async_run_batch()
    await uploader.async_stop()
    stored = hass_storage[STORAGE_KEY]["data"]["this_system"]
    assert stored["keep"] is False
    assert stored["last_batch"]["reason"] == REASON_NO_CLOUD

    again = CloudUploader(hass, {}, bytes_per_second=0)
    await again.async_load()
    assert again.this_system.keep is False
    await again.async_stop()

    hass_storage[STORAGE_KEY]["data"]["this_system"] = {"keep": "maybe"}
    odd = CloudUploader(hass, {}, bytes_per_second=0)
    await odd.async_load()
    assert odd.this_system.keep is True
    await odd.async_stop()


@pytest.mark.usefixtures("no_ffmpeg")
async def test_websocket_needs_confirmation(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    place: tuple[CloudUploader, CheckingDrive, CheckingDrive, RecordingManager],
) -> None:
    """Turning keeping off needs the owner's confirmation; turning it on does not."""
    uploader, _one, _google, _manager = place
    async_register_cloud_websocket(hass)
    client = await hass_ws_client(hass)

    await client.send_json_auto_id(
        {"type": "camera_recording/cloud/this_system", "keep": False}
    )
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"]["code"] == "confirmation_required"
    assert uploader.this_system.keep is True

    await client.send_json_auto_id(
        {
            "type": "camera_recording/cloud/this_system",
            "keep": False,
            "only_in_cloud_confirmed": True,
        }
    )
    response = await client.receive_json()
    assert response["success"]
    assert response["result"]["this_system"]["keep"] is False
    assert response["result"]["this_system"]["cloud_ready"] is False

    await client.send_json_auto_id(
        {"type": "camera_recording/cloud/this_system", "keep": True}
    )
    response = await client.receive_json()
    assert response["success"]
    assert response["result"]["this_system"]["keep"] is True
    assert response["result"]["this_system"]["next_batch_at"] is None


def test_checksums_match_the_way_drives_report_them(tmp_path: Path) -> None:
    """Hex checksums ignore case; QuickXorHash, which is base64, does not."""
    path = tmp_path / "f.mp4"
    path.write_bytes(b"camera" * 1000)
    assert hash_file(path, HASH_SHA256) == hashlib.sha256(b"camera" * 1000).hexdigest()
    assert hash_file(path, HASH_MD5) == hashlib.md5(b"camera" * 1000).hexdigest()
    assert same_hash(HASH_SHA256, "ab", "AB")
    quick = hash_file(path, HASH_QUICKXOR)
    assert same_hash(HASH_QUICKXOR, quick, quick)
    assert not same_hash(HASH_QUICKXOR, quick, quick.swapcase())
    assert (
        RemoteCheck(True, 1, {HASH_MD5: "x", HASH_SHA256: "y"}).best_hash()
        == HASH_SHA256
    )
    assert RemoteCheck(True, 1, {}).best_hash() is None

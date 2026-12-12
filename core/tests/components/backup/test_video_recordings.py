"""Tests for putting video recordings in backups on their own."""

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from pytest_homeassistant.typing import WebSocketGenerator

from homeassistant.components.backup import DOMAIN, video_recordings
from homeassistant.components.backup.models import BackupManagerError, Folder
from homeassistant.components.backup.video_recordings import (
    EXTRA_KEY,
    OTHER_VIDEO_SOURCE,
    SETTINGS_LEFT_OUT_KEY,
    VideoRecordingsError,
    build_plan,
    decode_plan,
    encode_plan,
    list_recordings,
    plan_folders,
    settings_left_out,
    video_sources,
)
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component


class FakeManager:
    """Stands in for camera recording's manager."""

    def __init__(self, root: Path, cameras: list[str]) -> None:
        """Keep the root and the cameras."""
        self.root = root
        self.cameras = cameras

    def folder(self, entity_id: str) -> Path:
        """The camera's folder."""
        return self.root / entity_id.split(".", 1)[1]

    def buffer_folder(self, entity_id: str) -> Path:
        """The camera's rolling buffer."""
        return self.root / ".buffer" / entity_id.split(".", 1)[1]


def fake_hass(config_dir: Path, managers: list[FakeManager]) -> Any:
    """Return just enough of Home Assistant for the plan."""
    names = {"camera.front_door": "Front door"}
    return SimpleNamespace(
        config=SimpleNamespace(
            config_dir=str(config_dir),
            path=lambda *parts: str(config_dir.joinpath(*parts)),
        ),
        config_entries=SimpleNamespace(
            async_entries=lambda domain: [
                SimpleNamespace(
                    runtime_data=manager,
                    data={"destination": "local", "path": str(manager.root)},
                    options={},
                )
                for manager in managers
            ]
        ),
        states=SimpleNamespace(
            get=lambda entity_id: (
                SimpleNamespace(attributes={"friendly_name": names[entity_id]})
                if entity_id in names
                else None
            )
        ),
    )


@pytest.fixture
def folders(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> dict[str, Path]:
    """Make a configuration, media and share folder."""
    result = {name: tmp_path / name for name in ("config", "media", "share")}
    for folder in result.values():
        folder.mkdir()
    monkeypatch.setitem(video_recordings.SUPERVISOR_FOLDERS, "media", result["media"])
    monkeypatch.setitem(video_recordings.SUPERVISOR_FOLDERS, "share", result["share"])
    return result


def test_sources_list_cameras_then_other_video(folders: dict[str, Path]) -> None:
    """Every camera is listed by name, and the other video files come last."""
    hass = fake_hass(
        folders["config"],
        [FakeManager(folders["media"] / "cams", ["camera.front_door", "camera.yard"])],
    )
    sources = video_sources(hass)
    assert [source.id for source in sources] == [
        "camera.front_door",
        "camera.yard",
        OTHER_VIDEO_SOURCE,
    ]
    assert sources[0].name == "Front door"
    assert sources[1].name == "Yard"
    assert sources[0].as_dict(hass)["places"] == ["media", "media"]


def test_plan_takes_chosen_cameras_and_skips_the_rest(
    folders: dict[str, Path],
) -> None:
    """A chosen camera's folders are taken, the others are skipped."""
    hass = fake_hass(
        folders["config"],
        [
            FakeManager(
                folders["media"] / "cams", ["camera.front_door", "camera.yard"]
            ),
            FakeManager(folders["share"] / "nvr", ["camera.garage"]),
            FakeManager(folders["config"] / "camera_recording", ["camera.hall"]),
        ],
    )
    plan = build_plan(
        hass,
        sources=["camera.front_door", OTHER_VIDEO_SOURCE],
        files=None,
        whole_folders=set(),
    )
    assert plan is not None
    assert plan["media"]["folders"] == ["cams/front_door", "cams/.buffer/front_door"]
    assert plan["media"]["skip"] == ["cams/yard", "cams/.buffer/yard"]
    assert plan["media"]["video_files"] is True
    # The garage camera was not chosen, so Share has nothing to take.
    assert "share" not in plan
    assert plan_folders(plan) == [Folder.MEDIA]
    assert decode_plan(encode_plan(plan)) == plan


def test_plan_takes_every_camera_when_no_cameras_are_named(
    folders: dict[str, Path],
) -> None:
    """No list of sources takes every camera, but not the other video files."""
    hass = fake_hass(
        folders["config"],
        [FakeManager(folders["share"] / "nvr", ["camera.garage"])],
    )
    plan = build_plan(hass, sources=None, files=None, whole_folders=set())
    assert plan is not None
    assert plan["share"]["folders"] == ["nvr/garage", "nvr/.buffer/garage"]
    # Media is turned off and no camera records there, so none of it is taken.
    assert "media" not in plan
    assert plan_folders(plan) == [Folder.SHARE]


def test_media_off_all_cameras_takes_only_camera_folders(
    folders: dict[str, Path],
) -> None:
    """With Media off, all cameras takes the camera folders and nothing else."""
    hass = fake_hass(
        folders["config"],
        [FakeManager(folders["media"] / "cams", ["camera.front_door"])],
    )
    plan = build_plan(hass, sources=None, files=None, whole_folders=set())
    assert plan is not None
    assert plan["media"]["folders"] == ["cams/front_door", "cams/.buffer/front_door"]
    assert plan["media"]["video_files"] is False
    assert plan["media"]["files"] == []


def test_media_off_cameras_in_settings_adds_no_media(
    folders: dict[str, Path],
) -> None:
    """Cameras that record in the settings folder never pull Media in."""
    hass = fake_hass(
        folders["config"],
        [FakeManager(folders["config"] / "camera_recording", ["camera.hall"])],
    )
    assert build_plan(hass, sources=None, files=None, whole_folders=set()) is None


def _settings_hass(folders: dict[str, Path]) -> Any:
    return fake_hass(
        folders["config"],
        [
            FakeManager(
                folders["config"] / "recordings", ["camera.front_door", "camera.yard"]
            ),
            FakeManager(folders["media"] / "cams", ["camera.garage"]),
        ],
    )


def test_settings_recordings_off_leaves_them_all_out(
    folders: dict[str, Path],
) -> None:
    """With Video recordings off, no recording in the settings folder goes in."""
    hass = _settings_hass(folders)
    assert settings_left_out(hass, include=False, sources=None, files=None) == [
        "camera_recording",
        "recordings",
    ]
    # Chosen files from the Video recordings tab take nothing from settings.
    assert settings_left_out(
        hass, include=False, sources=None, files=["/media/a.mp4"]
    ) == ["camera_recording", "recordings"]


def test_settings_recordings_follow_the_cameras_chosen(
    folders: dict[str, Path],
) -> None:
    """All cameras takes every one; chosen cameras take only their own."""
    hass = _settings_hass(folders)
    assert settings_left_out(hass, include=True, sources=None, files=None) == []
    assert settings_left_out(
        hass, include=True, sources=["camera.front_door"], files=None
    ) == ["recordings/yard", "recordings/.buffer/yard"]


def test_plan_leaves_whole_folders_alone(folders: dict[str, Path]) -> None:
    """A folder already in the backup whole needs no plan."""
    hass = fake_hass(
        folders["config"],
        [FakeManager(folders["media"] / "cams", ["camera.front_door"])],
    )
    assert build_plan(hass, sources=None, files=None, whole_folders={"media"}) is None


def test_plan_for_chosen_files(folders: dict[str, Path]) -> None:
    """Chosen files are taken one by one, and must be in Media or Share."""
    hass = fake_hass(folders["config"], [])
    plan = build_plan(
        hass,
        sources=None,
        files=[
            str(folders["media"] / "cams" / "a.mp4"),
            str(folders["share"] / "b.mkv"),
            str(folders["media"] / "cams" / "a.mp4"),
        ],
        whole_folders=set(),
    )
    assert plan is not None
    assert plan["media"]["files"] == ["cams/a.mp4"]
    assert plan["share"]["files"] == ["b.mkv"]
    with pytest.raises(VideoRecordingsError):
        build_plan(
            hass,
            sources=None,
            files=[str(folders["config"] / "x.mp4")],
            whole_folders=set(),
        )


def test_list_recordings(folders: dict[str, Path]) -> None:
    """Recordings are listed by camera, other video files by themselves."""
    cams = folders["media"] / "cams"
    (cams / "front_door").mkdir(parents=True)
    (cams / "front_door" / "20261210T080000Z.mp4").write_bytes(b"x" * 10)
    (cams / "front_door" / "20261210T081500Z-event.mp4").write_bytes(b"x" * 5)
    (cams / "front_door" / "20261210T081500Z-event.jpg").write_bytes(b"x" * 2)
    (folders["media"] / "holiday").mkdir()
    (folders["media"] / "holiday" / "beach.MOV").write_bytes(b"x" * 7)
    (folders["media"] / "holiday" / "notes.txt").write_bytes(b"x")
    hass = fake_hass(folders["config"], [FakeManager(cams, ["camera.front_door"])])
    result = list_recordings(hass, video_sources(hass))
    kinds = {
        item["name"]: (item["source"], item["kind"]) for item in result["recordings"]
    }
    assert kinds == {
        "20261210T080000Z.mp4": ("camera.front_door", "recording"),
        "20261210T081500Z-event.mp4": ("camera.front_door", "event_clip"),
        "20261210T081500Z-event.jpg": ("camera.front_door", "event_image"),
        "beach.MOV": (OTHER_VIDEO_SOURCE, "video_file"),
    }
    assert result["totals"]["camera.front_door"] == {"count": 3, "size": 17}
    assert result["totals"][OTHER_VIDEO_SOURCE] == {"count": 1, "size": 7}
    assert result["truncated"] is False
    first = next(i for i in result["recordings"] if i["name"] == "20261210T080000Z.mp4")
    assert first["start"] == "2026-12-10T08:00:00+00:00"
    assert first["place"] == "media"


async def test_create_backup_with_video_recordings(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """Video recordings add Media to the folders and the plan to the extra data."""
    await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()
    manager = hass.data["backup"]
    plan = {"version": 1, "media": {"folders": ["cams/yard"]}}
    with (
        patch("homeassistant.components.backup.manager.is_hassio", return_value=True),
        patch(
            "homeassistant.components.backup.manager.build_video_plan",
            return_value=plan,
        ) as mock_plan,
        patch.object(
            manager._reader_writer,
            "async_create_backup",
            AsyncMock(side_effect=RuntimeError("stop")),
        ) as mock_create,
    ):
        client = await hass_ws_client(hass)
        await client.send_json_auto_id(
            {
                "type": "backup/generate",
                "agent_ids": ["backup.local"],
                "include_video_recordings": True,
                "video_recording_sources": ["camera.yard"],
            }
        )
        await client.receive_json()
    assert mock_plan.call_args.kwargs["sources"] == ["camera.yard"]
    kwargs = mock_create.call_args.kwargs
    assert kwargs["include_folders"] == [Folder.MEDIA]
    assert decode_plan(kwargs["extra_metadata"][EXTRA_KEY]) == plan


async def test_media_off_video_recordings_without_a_plan_adds_no_media(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """With Media off and nothing to take, Media is not added to the backup."""
    await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()
    manager = hass.data["backup"]
    with (
        patch("homeassistant.components.backup.manager.is_hassio", return_value=True),
        patch(
            "homeassistant.components.backup.manager.build_video_plan",
            return_value=None,
        ),
        patch.object(
            manager._reader_writer,
            "async_create_backup",
            AsyncMock(side_effect=RuntimeError("stop")),
        ) as mock_create,
    ):
        client = await hass_ws_client(hass)
        await client.send_json_auto_id(
            {
                "type": "backup/generate",
                "agent_ids": ["backup.local"],
                "include_folders": ["share"],
                "include_video_recordings": True,
            }
        )
        await client.receive_json()
    kwargs = mock_create.call_args.kwargs
    assert kwargs["include_folders"] == [Folder.SHARE]
    assert EXTRA_KEY not in kwargs["extra_metadata"]


@pytest.mark.parametrize(
    ("include", "expected"),
    [(False, ["recordings"]), (True, None)],
)
async def test_settings_recordings_follow_the_switch(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    include: bool,
    expected: list[str] | None,
) -> None:
    """Media and Video recordings off: settings-folder recordings stay out."""
    await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()
    manager = hass.data["backup"]
    with (
        patch("homeassistant.components.backup.manager.is_hassio", return_value=True),
        patch(
            "homeassistant.components.backup.manager.build_video_plan",
            return_value=None,
        ),
        patch(
            "homeassistant.components.backup.manager.settings_left_out",
            side_effect=lambda hass, *, include, sources, files: (
                [] if include else ["recordings"]
            ),
        ),
        patch.object(
            manager._reader_writer,
            "async_create_backup",
            AsyncMock(side_effect=RuntimeError("stop")),
        ) as mock_create,
    ):
        client = await hass_ws_client(hass)
        await client.send_json_auto_id(
            {
                "type": "backup/generate",
                "agent_ids": ["backup.local"],
                "include_homeassistant": True,
                "include_video_recordings": include,
            }
        )
        await client.receive_json()
    extra = mock_create.call_args.kwargs["extra_metadata"]
    if expected is None:
        assert SETTINGS_LEFT_OUT_KEY not in extra
    else:
        assert json.loads(extra[SETTINGS_LEFT_OUT_KEY]) == expected


async def test_video_recordings_need_the_supervisor(hass: HomeAssistant) -> None:
    """Chosen files cannot be backed up without the Supervisor."""
    await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()
    manager = hass.data["backup"]
    with pytest.raises(BackupManagerError):
        await manager.async_create_backup(
            agent_ids=["backup.local"],
            include_addons=None,
            include_all_addons=False,
            include_database=False,
            include_folders=None,
            include_homeassistant=False,
            name=None,
            password=None,
            video_recording_files=["/media/a.mp4"],
        )


async def test_stored_settings_keep_video_recordings(hass: HomeAssistant) -> None:
    """The choice is saved, and older settings without it read as off."""
    await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()
    manager = hass.data["backup"]
    assert (
        "include_video_recordings" not in manager.config.data.to_dict()["create_backup"]
    )
    manager.config.update(
        create_backup={
            "include_video_recordings": True,
            "video_recording_sources": ["camera.yard"],
        }
    )
    stored = manager.config.data.to_dict()["create_backup"]
    assert stored["include_video_recordings"] is True
    assert stored["video_recording_sources"] == ["camera.yard"]
    data = manager.config.data.from_dict(manager.config.data.to_dict())
    assert data.create_backup.include_video_recordings is True

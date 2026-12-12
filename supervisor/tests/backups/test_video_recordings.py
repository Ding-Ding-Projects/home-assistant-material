"""Test backing up only the video recordings in the media and share folders."""

import io
import json
from pathlib import Path, PurePath, PurePosixPath
import tarfile
from unittest.mock import patch

import pytest
from securetar import SecureTarArchive, SecureTarFile

from supervisor.backups.backup import Backup
from supervisor.backups.const import BackupType
from supervisor.backups.video_recordings import (
    DEFAULT_EXTENSIONS,
    EXTRA_KEY,
    LEFT_OUT_KEY,
    SETTINGS_LEFT_OUT_KEY,
    add_part,
    kept_recording_folders,
    plan_unreadable,
    read_plan,
)
from supervisor.const import Folder
from supervisor.coresys import CoreSys
from supervisor.homeassistant.module import RECORDING_EXCLUDES_FILE, HomeAssistant


def _extra(plan: dict) -> dict:
    return {EXTRA_KEY: json.dumps({"version": 1, **plan})}


def _write(path: Path, data: bytes = b"x") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def test_read_plan_keeps_only_plain_relative_paths() -> None:
    """Paths that climb out or are absolute are dropped."""
    plan = read_plan(
        _extra(
            {
                "media": {
                    "folders": ["cams/yard", "../etc", "/abs", ".", 5],
                    "files": ["a/b.mp4", "a/b.mp4", "a/../../c.mp4"],
                    "skip": ["cams/garage"],
                    "video_files": True,
                    "extensions": [".MKV", "mp4", ".toolongext", "./x"],
                },
                "share": "not a part",
                "config": {"folders": ["anything"]},
            }
        )
    )
    assert set(plan) == {"media"}
    part = plan["media"]
    assert part.folders == [PurePosixPath("cams/yard")]
    assert part.files == [PurePosixPath("a/b.mp4")]
    assert part.skip == [PurePosixPath("cams/garage")]
    assert part.video_files is True
    assert part.extensions == frozenset({".mkv"})


def test_read_plan_without_a_valid_plan() -> None:
    """No plan, a broken plan or another version reads as no parts."""
    assert read_plan({}) == {}
    assert read_plan(None) == {}
    assert read_plan({EXTRA_KEY: "{not json"}) == {}
    assert read_plan({EXTRA_KEY: json.dumps({"version": 2, "media": {}})}) == {}
    assert read_plan(_extra({"media": {}}))["media"].extensions == DEFAULT_EXTENSIONS


def test_plan_unreadable() -> None:
    """Only a plan that was asked for and can't be read counts as unreadable."""
    assert not plan_unreadable({})
    assert not plan_unreadable(None)
    assert not plan_unreadable(_extra({"media": {}}))
    assert plan_unreadable({EXTRA_KEY: "{not json"})
    assert plan_unreadable({EXTRA_KEY: 5})
    assert plan_unreadable({EXTRA_KEY: json.dumps({"version": 2, "media": {}})})


@pytest.mark.parametrize(
    "plan",
    ["{not json", json.dumps({"version": 2, "media": {"folders": ["cams"]}})],
)
async def test_unreadable_plan_leaves_media_out(
    coresys: CoreSys, tmp_supervisor_data: Path, tmp_path: Path, plan: str
) -> None:
    """Media turned off stays out of the backup when the plan can't be read."""
    media = coresys.config.path_media
    _write(media / "cams" / "yard" / "20261210T080000Z.mp4", b"video")
    _write(media / "music" / "song.mp3", b"song")

    backup = Backup(coresys, tmp_path / "my_backup.tar", "test", None)
    backup.new(
        "test",
        "2026-12-12T00:00:00.000000+00:00",
        BackupType.PARTIAL,
        extra={EXTRA_KEY: plan},
    )
    async with backup.create():
        await backup.store_folders([Folder.MEDIA])

    assert Folder.MEDIA not in backup.folders
    with tarfile.open(tmp_path / "my_backup.tar") as outer:
        assert not [name for name in outer.getnames() if "media" in name]


async def test_plan_without_media_part_takes_no_other_media(
    coresys: CoreSys, tmp_supervisor_data: Path, tmp_path: Path
) -> None:
    """A plan that only takes chosen camera folders leaves other media out."""
    media = coresys.config.path_media
    _write(media / "cams" / "yard" / "20261210T080000Z.mp4", b"video")
    _write(media / "music" / "song.mp3", b"song")
    _write(media / "films" / "holiday.mp4", b"film")

    backup = Backup(coresys, tmp_path / "my_backup.tar", "test", None)
    backup.new(
        "test",
        "2026-12-12T00:00:00.000000+00:00",
        BackupType.PARTIAL,
        extra=_extra({"media": {"folders": ["cams/yard"]}}),
    )
    async with backup.create():
        await backup.store_folders([Folder.MEDIA])

    (media / "music" / "song.mp3").unlink()
    (media / "films" / "holiday.mp4").unlink()
    (media / "cams" / "yard" / "20261210T080000Z.mp4").unlink()
    async with backup.open(None):
        await backup.restore_folders([Folder.MEDIA])

    assert (media / "cams" / "yard" / "20261210T080000Z.mp4").read_bytes() == b"video"
    assert not (media / "music" / "song.mp3").exists()
    assert not (media / "films" / "holiday.mp4").exists()


def test_add_part_takes_only_the_chosen_parts(tmp_path: Path) -> None:
    """Chosen folders, chosen files and video files go in, nothing else."""
    media = tmp_path / "media"
    _write(media / "cams" / "yard" / "20261210T080000Z.mp4")
    _write(media / "cams" / "yard" / "20261210T080000Z-event.jpg")
    _write(media / "cams" / "garage" / "20261210T080000Z.mp4")
    _write(media / "holiday" / "beach.MOV")
    _write(media / "holiday" / "notes.txt")
    _write(media / "photos" / "cat.jpg")
    _write(media / "mount" / "remote.mp4")
    plan = read_plan(
        _extra(
            {
                "media": {
                    "folders": ["cams/yard"],
                    "files": ["photos/cat.jpg"],
                    "skip": ["cams/garage"],
                    "video_files": True,
                }
            }
        )
    )["media"]

    def is_excluded(arcpath: PurePath) -> bool:
        return PurePath(arcpath) == PurePath("mount")

    archive = tmp_path / "media.tar"
    with tarfile.open(archive, "w") as tar_file:
        add_part(tar_file, media, plan, is_excluded)
    with tarfile.open(archive) as tar_file:
        files = sorted(
            member.name.removeprefix("./")
            for member in tar_file.getmembers()
            if member.isfile()
        )
    assert files == [
        "cams/yard/20261210T080000Z-event.jpg",
        "cams/yard/20261210T080000Z.mp4",
        "holiday/beach.MOV",
        "photos/cat.jpg",
    ]


async def test_backup_and_restore_only_video_recordings(
    coresys: CoreSys, tmp_supervisor_data: Path, tmp_path: Path
) -> None:
    """A partial media backup restores without removing other media files."""
    media = coresys.config.path_media
    _write(media / "cams" / "yard" / "20261210T080000Z.mp4", b"video")
    _write(media / "music" / "song.mp3", b"song")

    backup = Backup(coresys, tmp_path / "my_backup.tar", "test", None)
    backup.new(
        "test",
        "2026-12-12T00:00:00.000000+00:00",
        BackupType.PARTIAL,
        extra=_extra({"media": {"folders": ["cams"]}}),
    )
    async with backup.create():
        await backup.store_folders([Folder.MEDIA])
    assert Folder.MEDIA in backup.folders

    # Recording deleted, a new file added since the backup.
    (media / "cams" / "yard" / "20261210T080000Z.mp4").unlink()
    _write(media / "new.txt", b"new")

    async with backup.open(None):
        await backup.restore_folders([Folder.MEDIA])

    assert (media / "cams" / "yard" / "20261210T080000Z.mp4").read_bytes() == b"video"
    assert (media / "music" / "song.mp3").read_bytes() == b"song"
    assert (media / "new.txt").read_bytes() == b"new"


async def test_whole_folder_restore_still_replaces(
    coresys: CoreSys, tmp_supervisor_data: Path, tmp_path: Path
) -> None:
    """Without a plan the folder is backed up and restored whole, as before."""
    media = coresys.config.path_media
    _write(media / "music" / "song.mp3", b"song")

    backup = Backup(coresys, tmp_path / "my_backup.tar", "test", None)
    backup.new("test", "2026-12-12T00:00:00.000000+00:00", BackupType.PARTIAL)
    async with backup.create():
        await backup.store_folders([Folder.MEDIA])

    _write(media / "new.txt", b"new")
    async with backup.open(None):
        await backup.restore_folders([Folder.MEDIA])

    assert (media / "music" / "song.mp3").is_file()
    assert not (media / "new.txt").exists()


def _leave_out_recordings(coresys: CoreSys, media: list[str]) -> None:
    """Ask every backup to leave these media folders out, as Core does."""
    path = coresys.config.path_homeassistant / RECORDING_EXCLUDES_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"config": [], "media": media, "share": []}))


def _include_recordings(coresys: CoreSys) -> None:
    (coresys.config.path_homeassistant / RECORDING_EXCLUDES_FILE).unlink()


def test_kept_recording_folders() -> None:
    """Noted and current folders are joined once, and unsafe paths dropped."""
    extra = {LEFT_OUT_KEY: {"media": ["cams/yard", "../etc"]}}
    assert kept_recording_folders(extra, "media", ["cams/yard", "cams/door"]) == [
        PurePosixPath("cams/yard"),
        PurePosixPath("cams/door"),
    ]
    assert kept_recording_folders({}, "share", []) == []
    assert kept_recording_folders({LEFT_OUT_KEY: "bad"}, "media", []) == []


@pytest.mark.parametrize("password", [None, "backup_password"])
async def test_restore_keeps_recordings_the_backup_left_out(
    coresys: CoreSys,
    tmp_supervisor_data: Path,
    tmp_path: Path,
    password: str | None,
) -> None:
    """Recordings left out of a backup stay on the machine after a restore."""
    media = coresys.config.path_media
    _leave_out_recordings(coresys, ["cams/yard"])
    _write(media / "cams" / "yard" / "old.mp4", b"old")
    _write(media / "music" / "song.mp3", b"song")

    backup = Backup(coresys, tmp_path / "my_backup.tar", "test", None)
    backup.new(
        "test",
        "2026-12-12T00:00:00.000000+00:00",
        BackupType.PARTIAL,
        password=password,
    )
    async with backup.create():
        await backup.store_folders([Folder.MEDIA])
    assert backup.extra[LEFT_OUT_KEY] == {"media": ["cams/yard"]}

    # New recordings since the backup, the setting turned off again, and a
    # file the restore removes.
    _write(media / "cams" / "yard" / "new.mp4", b"new")
    _write(media / "added.txt", b"added")
    (media / "music" / "song.mp3").unlink()
    _include_recordings(coresys)

    async with backup.open(None):
        await backup.restore_folders([Folder.MEDIA])

    assert (media / "cams" / "yard" / "old.mp4").read_bytes() == b"old"
    assert (media / "cams" / "yard" / "new.mp4").read_bytes() == b"new"
    assert (media / "music" / "song.mp3").read_bytes() == b"song"
    assert not (media / "added.txt").exists()


@pytest.mark.parametrize("password", [None, "backup_password"])
async def test_restore_replaces_recordings_the_backup_holds(
    coresys: CoreSys,
    tmp_supervisor_data: Path,
    tmp_path: Path,
    password: str | None,
) -> None:
    """A backup that holds the recordings still replaces them on restore."""
    media = coresys.config.path_media
    _write(media / "cams" / "yard" / "old.mp4", b"old")
    _write(media / "cams" / "door" / "door.mp4", b"door")

    backup = Backup(coresys, tmp_path / "my_backup.tar", "test", None)
    backup.new(
        "test",
        "2026-12-12T00:00:00.000000+00:00",
        BackupType.PARTIAL,
        password=password,
    )
    async with backup.create():
        await backup.store_folders([Folder.MEDIA])
    assert LEFT_OUT_KEY not in backup.extra

    # Recordings are left out of backups only after this backup was made.
    _leave_out_recordings(coresys, ["cams/yard", "cams/door", "cams/garage"])
    _write(media / "cams" / "yard" / "new.mp4", b"new")
    _write(media / "cams" / "garage" / "garage.mp4", b"garage")

    async with backup.open(None):
        await backup.restore_folders([Folder.MEDIA])

    assert (media / "cams" / "yard" / "old.mp4").read_bytes() == b"old"
    assert not (media / "cams" / "yard" / "new.mp4").exists()
    assert (media / "cams" / "door" / "door.mp4").read_bytes() == b"door"
    # The backup has nothing for this camera, so its recordings stay.
    assert (media / "cams" / "garage" / "garage.mp4").read_bytes() == b"garage"


async def test_settings_recordings_left_out_of_one_backup(
    coresys: CoreSys, tmp_supervisor_data: Path, tmp_path: Path
) -> None:
    """Recordings the Video recordings choice does not take stay out."""
    config = coresys.config.path_homeassistant
    _write(config / "configuration.yaml", b"conf")
    _write(config / "recordings" / "front" / "20261210T080000Z.mp4", b"front")
    _write(config / "recordings" / "yard" / "20261210T080000Z.mp4", b"yard")

    backup = Backup(coresys, tmp_path / "my_backup.tar", "test", None)
    backup.new(
        "test",
        "2026-12-12T00:00:00.000000+00:00",
        BackupType.PARTIAL,
        extra={SETTINGS_LEFT_OUT_KEY: json.dumps(["recordings/front", "../etc"])},
    )
    async with backup.create():
        with (
            patch.object(HomeAssistant, "begin_backup"),
            patch.object(HomeAssistant, "end_backup"),
        ):
            await backup.store_homeassistant()

    assert backup.extra[LEFT_OUT_KEY] == {"config": ["recordings/front"]}
    with tarfile.open(tmp_path / "my_backup.tar") as outer:
        name = next(n for n in outer.getnames() if "homeassistant.tar" in n)
        inner = outer.extractfile(name)
        assert inner is not None
        with tarfile.open(fileobj=inner, mode="r:*") as tar_file:
            names = tar_file.getnames()
    assert "data/configuration.yaml" in names
    assert "data/recordings/yard/20261210T080000Z.mp4" in names
    assert not [name for name in names if "front" in name]


async def test_settings_recordings_without_a_choice_are_kept(
    coresys: CoreSys, tmp_supervisor_data: Path, tmp_path: Path
) -> None:
    """A backup made outside Core's choice takes the settings folder as before."""
    config = coresys.config.path_homeassistant
    _write(config / "recordings" / "front" / "20261210T080000Z.mp4", b"front")

    backup = Backup(coresys, tmp_path / "my_backup.tar", "test", None)
    backup.new("test", "2026-12-12T00:00:00.000000+00:00", BackupType.PARTIAL)
    async with backup.create():
        with (
            patch.object(HomeAssistant, "begin_backup"),
            patch.object(HomeAssistant, "end_backup"),
        ):
            await backup.store_homeassistant()

    assert LEFT_OUT_KEY not in backup.extra
    with tarfile.open(tmp_path / "my_backup.tar") as outer:
        name = next(n for n in outer.getnames() if "homeassistant.tar" in n)
        inner = outer.extractfile(name)
        assert inner is not None
        with tarfile.open(fileobj=inner, mode="r:*") as tar_file:
            assert "data/recordings/front/20261210T080000Z.mp4" in tar_file.getnames()


@pytest.mark.parametrize("exclude_database", [False, True])
async def test_settings_restore_keeps_left_out_recordings(
    coresys: CoreSys, tmp_supervisor_data: Path, exclude_database: bool
) -> None:
    """Restoring settings never removes the recordings the backup left out."""
    config = coresys.config.path_homeassistant
    _write(config / "configuration.yaml", b"new")
    _write(config / "stray.yaml", b"stray")
    _write(config / "home-assistant_v2.db", b"db")
    _write(config / "recordings" / "front" / "20261212T080000Z.mp4", b"front")
    _write(config / "recordings" / "yard" / "20261212T080000Z.mp4", b"yard new")

    backup_file = tmp_supervisor_data / "backup.tar"
    with (
        SecureTarArchive(backup_file, "w") as archive,
        archive.create_tar("./homeassistant.tar.gz") as inner_tar,
    ):
        for name, data in (
            ("data/configuration.yaml", b"old"),
            ("data/recordings/yard/20261210T080000Z.mp4", b"yard old"),
        ):
            info = tarfile.TarInfo(name)
            info.size = len(data)
            inner_tar.addfile(info, io.BytesIO(data))

    with tarfile.open(backup_file, "r:") as outer_tar:
        tar_file = SecureTarFile(
            fileobj=outer_tar.extractfile(outer_tar.getmembers()[0]), gzip=True
        )
        await coresys.homeassistant.restore(
            tar_file,
            exclude_database,
            keep_folders=[PurePosixPath("recordings/front")],
        )

    assert (config / "configuration.yaml").read_bytes() == b"old"
    assert not (config / "stray.yaml").exists()
    assert (
        config / "recordings" / "front" / "20261212T080000Z.mp4"
    ).read_bytes() == b"front"
    # A camera the backup holds is replaced by what the backup holds.
    assert not (config / "recordings" / "yard" / "20261212T080000Z.mp4").exists()
    assert (
        config / "recordings" / "yard" / "20261210T080000Z.mp4"
    ).read_bytes() == b"yard old"
    assert (config / "home-assistant_v2.db").exists() is exclude_database

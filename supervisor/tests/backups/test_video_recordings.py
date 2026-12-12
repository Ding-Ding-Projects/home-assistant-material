"""Test backing up only the video recordings in the media and share folders."""

import json
from pathlib import Path, PurePath, PurePosixPath
import tarfile

from supervisor.backups.backup import Backup
from supervisor.backups.const import BackupType
from supervisor.backups.video_recordings import (
    DEFAULT_EXTENSIONS,
    EXTRA_KEY,
    add_part,
    read_plan,
)
from supervisor.const import Folder
from supervisor.coresys import CoreSys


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
    """No plan, a broken plan or another version backs up whole folders."""
    assert read_plan({}) == {}
    assert read_plan(None) == {}
    assert read_plan({EXTRA_KEY: "{not json"}) == {}
    assert read_plan({EXTRA_KEY: json.dumps({"version": 2, "media": {}})}) == {}
    assert read_plan(_extra({"media": {}}))["media"].extensions == DEFAULT_EXTENSIONS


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

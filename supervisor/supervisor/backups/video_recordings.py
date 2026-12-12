"""Back up only the video recordings in the media and share folders.

Core can ask for a backup that holds the video recordings of chosen cameras, or
chosen video files, without the rest of the media and share folders. It sends
which parts to take in the backup's extra data under ``backup.video_recordings``
as a JSON string::

    {
        "version": 1,
        "media": {"folders": [...], "files": [...], "skip": [...],
                  "video_files": true, "extensions": [...]},
        "share": {...}
    }

Paths are relative to the folder. ``folders`` are archived whole, ``files`` one
by one, and ``video_files`` adds every file with one of ``extensions`` except
under ``skip``. A folder archived this way is only part of the folder, so a
restore adds its files back without removing anything else there.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
import json
import logging
from pathlib import Path, PurePath, PurePosixPath
import tarfile
from typing import Any

from securetar import atomic_contents_add

_LOGGER: logging.Logger = logging.getLogger(__name__)

EXTRA_KEY = "backup.video_recordings"
PLACES = ("media", "share")
# Camera recording folders inside the Home Assistant settings folder that one
# backup leaves out, because its Video recordings choice does not take them.
SETTINGS_LEFT_OUT_KEY = "backup.settings_recordings_left_out"

DEFAULT_EXTENSIONS = frozenset(
    {
        ".mp4",
        ".mkv",
        ".mov",
        ".avi",
        ".m4v",
        ".webm",
        ".ts",
        ".mts",
        ".m2ts",
        ".wmv",
        ".flv",
        ".3gp",
        ".mpg",
        ".mpeg",
        ".ogv",
        ".vob",
    }
)


@dataclass(slots=True)
class FolderPart:
    """Which parts of one folder a backup takes."""

    folders: list[PurePosixPath] = field(default_factory=list)
    files: list[PurePosixPath] = field(default_factory=list)
    skip: list[PurePosixPath] = field(default_factory=list)
    video_files: bool = False
    extensions: frozenset[str] = DEFAULT_EXTENSIONS


def _clean_paths(values: Any) -> list[PurePosixPath]:
    """Keep only plain relative paths, never one that climbs out."""
    if not isinstance(values, list):
        return []
    result: list[PurePosixPath] = []
    for value in values:
        if not isinstance(value, str) or not value or "\x00" in value:
            continue
        path = PurePosixPath(value)
        if path.is_absolute() or ".." in path.parts or path == PurePosixPath("."):
            continue
        if path not in result:
            result.append(path)
    return result


def _clean_extensions(values: Any) -> frozenset[str]:
    if not isinstance(values, list):
        return DEFAULT_EXTENSIONS
    result = {
        value.lower()
        for value in values
        if isinstance(value, str)
        and value.startswith(".")
        and 1 < len(value) <= 8
        and value[1:].isalnum()
    }
    return frozenset(result) or DEFAULT_EXTENSIONS


def plan_unreadable(extra: Any) -> bool:
    """Say whether a backup asks for a plan that cannot be read.

    Core only writes a plan when the Media or Share switch is off and video
    recordings are taken on their own. Backing such a folder up whole would
    put the very files the person left out in the backup, so a plan that
    cannot be read leaves the folder out instead.
    """
    if not isinstance(extra, dict) or EXTRA_KEY not in extra:
        return False
    raw = extra[EXTRA_KEY]
    if not isinstance(raw, str):
        return True
    try:
        data = json.loads(raw)
    except ValueError:
        return True
    return not isinstance(data, dict) or data.get("version") != 1


def read_plan(extra: Any) -> dict[str, FolderPart]:
    """Read which parts of the media and share folders a backup takes.

    Returns nothing for a backup that takes whole folders, and for a plan that
    is not valid. Check plan_unreadable first: a folder whose plan cannot be
    read is left out of the backup, not taken whole.
    """
    if not isinstance(extra, dict) or not isinstance(raw := extra.get(EXTRA_KEY), str):
        return {}
    try:
        data = json.loads(raw)
    except ValueError:
        _LOGGER.warning("Can't read which video recordings to back up")
        return {}
    if not isinstance(data, dict) or data.get("version") != 1:
        return {}
    result: dict[str, FolderPart] = {}
    for place in PLACES:
        if not isinstance(part := data.get(place), dict):
            continue
        result[place] = FolderPart(
            folders=_clean_paths(part.get("folders")),
            files=_clean_paths(part.get("files")),
            skip=_clean_paths(part.get("skip")),
            video_files=part.get("video_files") is True,
            extensions=_clean_extensions(part.get("extensions")),
        )
    return result


def _under(path: PurePosixPath, folders: list[PurePosixPath]) -> bool:
    return any(path == folder or folder in path.parents for folder in folders)


def add_part(
    tar_file: tarfile.TarFile,
    origin_dir: Path,
    part: FolderPart,
    is_excluded: Callable[[PurePath], bool],
) -> int:
    """Add only the parts of a folder a backup takes, and their parent folders.

    ``is_excluded`` is the filter the whole folder would use. It applies to the
    folders and video files, but not to files chosen one by one, which the
    person picked on purpose. Returns how many folders and files were added.
    """
    added: set[PurePosixPath] = set()
    count = 0

    def add_parents(rel: PurePosixPath) -> None:
        for parent in reversed(rel.parents):
            if parent in added or parent == PurePosixPath("."):
                continue
            tar_file.add(
                (origin_dir / parent).as_posix(),
                arcname=f"./{parent.as_posix()}",
                recursive=False,
            )
            added.add(parent)

    root = PurePosixPath(".")
    tar_file.add(origin_dir.as_posix(), arcname=".", recursive=False)
    added.add(root)

    def is_plain_file(path: Path) -> bool:
        return path.is_file() and not path.is_symlink()

    for rel in part.folders:
        full = origin_dir / rel
        if not full.is_dir() or full.is_symlink():
            continue
        if is_excluded(PurePath(".", *rel.parts)):
            continue
        add_parents(rel)
        atomic_contents_add(
            tar_file, full, file_filter=is_excluded, arcname=f"./{rel.as_posix()}"
        )
        added.add(rel)
        count += 1

    for rel in part.files:
        if _under(rel, part.folders) or rel in added:
            continue
        full = origin_dir / rel
        if not is_plain_file(full):
            _LOGGER.warning("Can't find %s to back up", full)
            continue
        add_parents(rel)
        tar_file.add(full.as_posix(), arcname=f"./{rel.as_posix()}", recursive=False)
        added.add(rel)
        count += 1

    if part.video_files:
        stack = [origin_dir]
        while stack:
            folder = stack.pop()
            try:
                children = list(folder.iterdir())
            except OSError as err:
                _LOGGER.warning("Can't list %s: %s", folder, err)
                continue
            for child in children:
                rel = PurePosixPath(*child.relative_to(origin_dir).parts)
                if _under(rel, part.skip) or _under(rel, part.folders):
                    continue
                if is_excluded(PurePath(".", *rel.parts)):
                    continue
                if child.is_dir() and not child.is_symlink():
                    stack.append(child)
                elif (
                    is_plain_file(child)
                    and child.suffix.lower() in part.extensions
                    and rel not in added
                ):
                    add_parents(rel)
                    tar_file.add(
                        child.as_posix(),
                        arcname=f"./{rel.as_posix()}",
                        recursive=False,
                    )
                    added.add(rel)
                    count += 1

    return count


# Camera recording folders a backup left out because Core asked every backup
# to leave them out. Kept in the backup's extra data so a restore knows them
# even after the setting changes.
LEFT_OUT_KEY = "supervisor.recordings_left_out"


def record_left_out(extra: dict[str, Any], place: str, folders: list[str]) -> None:
    """Note in a backup's extra data which recording folders it left out."""
    cleaned = [path.as_posix() for path in _clean_paths(folders)]
    if not cleaned:
        return
    left_out = extra.get(LEFT_OUT_KEY)
    if not isinstance(left_out, dict):
        left_out = {}
    left_out[place] = cleaned
    extra[LEFT_OUT_KEY] = left_out


def read_left_out(extra: Any, place: str) -> list[PurePosixPath]:
    """Return the recording folders a backup noted it left out of a folder."""
    if not isinstance(extra, dict):
        return []
    left_out = extra.get(LEFT_OUT_KEY)
    if not isinstance(left_out, dict):
        return []
    return _clean_paths(left_out.get(place))


def kept_recording_folders(
    extra: Any, place: str, left_out_now: list[str]
) -> list[PurePosixPath]:
    """Return the recording folders a restore of a folder keeps.

    These are the folders the backup noted it left out, and the folders every
    backup leaves out now, for backups made before the note was kept.
    """
    return list(
        dict.fromkeys([*read_left_out(extra, place), *_clean_paths(left_out_now)])
    )


def clear_folder_keeping(
    origin_dir: Path,
    keep: list[PurePosixPath],
    remove_folder: Callable[[Path], None],
) -> None:
    """Remove everything in a folder except the folders in ``keep``.

    ``remove_folder`` removes one folder and what is in it.
    """

    def clear(folder: Path, rel: PurePosixPath) -> None:
        try:
            children = list(folder.iterdir())
        except OSError as err:
            _LOGGER.warning("Can't list %s: %s", folder, err)
            return
        for child in children:
            child_rel = rel / child.name
            if child_rel in keep:
                continue
            is_dir = child.is_dir() and not child.is_symlink()
            if is_dir and any(child_rel in path.parents for path in keep):
                clear(child, child_rel)
            elif is_dir:
                remove_folder(child)
            else:
                try:
                    child.unlink()
                except OSError as err:
                    _LOGGER.warning("Can't remove %s: %s", child, err)

    clear(origin_dir, PurePosixPath())


def members_clearing_kept(
    tar_file: tarfile.TarFile,
    origin_dir: Path,
    kept: list[PurePosixPath],
    clear_folder: Callable[[Path], None],
) -> Iterator[tarfile.TarInfo]:
    """Yield the archive's members, clearing a kept folder the archive holds.

    A kept folder that the archive also holds is emptied just before its first
    member is extracted, so the restore still replaces it. Works on archives
    that can only be read once from start to end.
    """
    pending = list(kept)
    for member in tar_file:
        if pending:
            name = PurePosixPath(member.name)
            if name.parts and name.parts[0] == ".":
                name = PurePosixPath(*name.parts[1:])
            for folder in [p for p in pending if p == name or p in name.parents]:
                pending.remove(folder)
                target = origin_dir / folder
                if target.is_dir() and not target.is_symlink():
                    _LOGGER.info("The backup holds %s, so it is replaced", folder)
                    clear_folder(target)
        yield member


def read_settings_left_out(extra: Any) -> list[PurePosixPath]:
    """Return the settings-folder recording folders a backup asks to leave out."""
    if not isinstance(extra, dict) or not isinstance(
        raw := extra.get(SETTINGS_LEFT_OUT_KEY), str
    ):
        return []
    try:
        return _clean_paths(json.loads(raw))
    except ValueError:
        _LOGGER.warning("Can't read which camera recordings to leave out")
        return []


def pattern_folder(pattern: str) -> str | None:
    """Turn an exclude pattern such as ``recordings/**`` into its folder."""
    if not pattern.endswith("/**"):
        return None
    folder = pattern[: -len("/**")]
    return folder if folder and not any(ch in folder for ch in "*?[") else None


def keep_with_files(
    origin_dir: Path, keep: list[PurePosixPath], patterns: list[str]
) -> list[PurePosixPath]:
    """Add the top level files matching ``patterns`` to the folders to keep."""
    result = list(keep)
    try:
        children = list(origin_dir.iterdir())
    except OSError:
        return result
    for child in children:
        if any(child.match(pattern) for pattern in patterns):
            rel = PurePosixPath(child.name)
            if rel not in result:
                result.append(rel)
    return result

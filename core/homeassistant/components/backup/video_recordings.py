"""Put video recordings in a backup on their own, without the rest of Media.

A backup can take the video recordings of chosen cameras, the other video
files in Media, or a list of chosen files, while the Media and Share folders
themselves are left out. Core works out which folders and files that means and
sends the result to the Supervisor in the backup's extra data, under
``backup.video_recordings``. The Supervisor archives only those parts of Media
and Share, and when it restores such a backup it adds the files back without
removing anything else in those folders.

The extra data is a JSON string::

    {
        "version": 1,
        "media": {"folders": [...], "files": [...], "skip": [...],
                  "video_files": true, "extensions": [...]},
        "share": {...}
    }

Paths are relative to the Media or Share folder. ``folders`` are archived
whole, ``files`` one by one, and ``video_files`` adds every video file in the
folder except under ``skip``.

Recordings camera recording keeps in the configuration folder are always part
of the Home Assistant settings, so they need nothing here.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
import json
import os
from pathlib import Path, PurePosixPath
import re
from typing import Any

from homeassistant.core import HomeAssistant

from .const import LOGGER
from .models import Folder
from .recording_excludes import CAMERA_RECORDING_DOMAIN, recording_folders

EXTRA_KEY = "backup.video_recordings"
# Camera recording folders in the settings folder that one backup leaves out,
# because its Video recordings choice does not take them.
SETTINGS_LEFT_OUT_KEY = "backup.settings_recordings_left_out"
PLAN_VERSION = 1

# Where the Supervisor mounts the media and share folders inside Core.
SUPERVISOR_FOLDERS: dict[str, Path] = {"media": Path("/media"), "share": Path("/share")}
FOLDER_FOR_PLACE = {"media": Folder.MEDIA, "share": Folder.SHARE}

OTHER_VIDEO_SOURCE = "media_video_files"

VIDEO_EXTENSIONS = (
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
)

# The most recordings one list returns, so a huge Media folder stays quick.
LIST_LIMIT = 5000

_SEGMENT_NAME = re.compile(r"^(\d{8}T\d{6}Z)(-event)?\.(mp4|jpg)$")


class VideoRecordingsError(Exception):
    """A video recordings request that cannot be done."""


@dataclass(slots=True)
class VideoSource:
    """A camera, or the other video files in Media."""

    id: str
    name: str
    roots: list[Path]

    def as_dict(self, hass: HomeAssistant) -> dict[str, Any]:
        """Describe the source for the frontend."""
        places = [where(hass, root) for root in self.roots]
        return {
            "id": self.id,
            "name": self.name,
            "folders": [str(root) for root in self.roots],
            "places": [place for place, _rel in places],
            "in_settings": all(place == "config" for place, _rel in places),
        }


def where(hass: HomeAssistant, path: Path) -> tuple[str, str | None]:
    """Say whether a path is in the configuration, Media or Share folder.

    Returns the place and the path relative to it.
    """
    bases = {"config": Path(hass.config.config_dir), **SUPERVISOR_FOLDERS}
    for place, base in bases.items():
        try:
            rel = path.resolve(strict=False).relative_to(base.resolve(strict=False))
        except ValueError:
            continue
        text = PurePosixPath(*rel.parts).as_posix()
        return place, (text if text not in ("", ".") else None)
    return "other", None


def _camera_name(hass: HomeAssistant, entity_id: str) -> str:
    if (state := hass.states.get(entity_id)) is not None:
        if name := state.attributes.get("friendly_name"):
            return str(name)
    return entity_id.split(".", 1)[-1].replace("_", " ").capitalize()


def video_sources(hass: HomeAssistant) -> list[VideoSource]:
    """Return every camera camera recording saves, and the other video files."""
    sources: dict[str, VideoSource] = {}
    for entry in hass.config_entries.async_entries(CAMERA_RECORDING_DOMAIN):
        manager = getattr(entry, "runtime_data", None)
        if manager is None or not hasattr(manager, "folder"):
            continue
        for entity_id in getattr(manager, "cameras", []):
            roots = [Path(manager.folder(entity_id))]
            if hasattr(manager, "buffer_folder"):
                roots.append(Path(manager.buffer_folder(entity_id)))
            if (source := sources.get(entity_id)) is not None:
                source.roots.extend(root for root in roots if root not in source.roots)
                continue
            sources[entity_id] = VideoSource(
                entity_id, _camera_name(hass, entity_id), roots
            )
    result = sorted(sources.values(), key=lambda source: source.name.lower())
    result.append(
        VideoSource(
            OTHER_VIDEO_SOURCE,
            "Other video files in Media",
            [SUPERVISOR_FOLDERS["media"]],
        )
    )
    return result


def _empty_part() -> dict[str, Any]:
    return {
        "folders": [],
        "files": [],
        "skip": [],
        "video_files": False,
        "extensions": list(VIDEO_EXTENSIONS),
    }


def build_plan(
    hass: HomeAssistant,
    *,
    sources: list[str] | None,
    files: list[str] | None,
    whole_folders: set[str],
) -> dict[str, Any] | None:
    """Work out which parts of Media and Share a backup takes.

    ``sources`` are the cameras to take, plus ``media_video_files`` for the
    other video files in Media. None takes every camera but not the other
    video files: those are the person's own Media, which stays out of the
    backup while the Media switch is off unless they pick it by name.
    ``files`` is a list of chosen files instead. Folders already in the backup whole are left alone.
    Returns None when there is nothing to add.
    """
    parts: dict[str, dict[str, Any]] = {
        place: _empty_part() for place in SUPERVISOR_FOLDERS
    }
    if files is not None:
        for name in files:
            place, rel = where(hass, Path(name))
            if place not in SUPERVISOR_FOLDERS or rel is None:
                raise VideoRecordingsError(
                    f"{name} is not in the media or share folder"
                )
            if ".." in PurePosixPath(rel).parts:
                raise VideoRecordingsError(f"{name} is not a plain path")
            if rel not in parts[place]["files"]:
                parts[place]["files"].append(rel)
    else:
        all_sources = video_sources(hass)
        wanted = (
            {source.id for source in all_sources if source.id != OTHER_VIDEO_SOURCE}
            if sources is None
            else set(sources)
        )
        for source in all_sources:
            if source.id == OTHER_VIDEO_SOURCE:
                if source.id in wanted:
                    parts["media"]["video_files"] = True
                continue
            for root in source.roots:
                place, rel = where(hass, root)
                if place not in SUPERVISOR_FOLDERS or rel is None:
                    continue
                key = "folders" if source.id in wanted else "skip"
                if rel not in parts[place][key]:
                    parts[place][key].append(rel)
        # Folders of cameras that are taken never need skipping.
        for part in parts.values():
            part["skip"] = [
                rel
                for rel in part["skip"]
                if not any(
                    rel == taken or rel.startswith(f"{taken}/")
                    for taken in part["folders"]
                )
            ]
    plan: dict[str, Any] = {"version": PLAN_VERSION}
    for place, part in parts.items():
        if place in whole_folders:
            continue
        if part["folders"] or part["files"] or part["video_files"]:
            plan[place] = part
    return plan if len(plan) > 1 else None


def plan_folders(plan: dict[str, Any]) -> list[Folder]:
    """Return the Supervisor folders a plan needs."""
    return [FOLDER_FOR_PLACE[place] for place in SUPERVISOR_FOLDERS if place in plan]


def encode_plan(plan: dict[str, Any]) -> str:
    """Return the plan as the string kept in the backup's extra data."""
    return json.dumps(plan, separators=(",", ":"))


def decode_plan(value: Any) -> dict[str, Any] | None:
    """Read a plan from a backup's extra data, or None when it has none."""
    if not isinstance(value, str):
        return None
    try:
        plan = json.loads(value)
    except ValueError:
        return None
    return plan if isinstance(plan, dict) else None


def _kind(name: str) -> str:
    if (match := _SEGMENT_NAME.match(name)) is None:
        return "video_file"
    if match.group(2) is None:
        return "recording"
    return "event_clip" if match.group(3) == "mp4" else "event_image"


def _start(name: str, mtime: float) -> str:
    if (match := _SEGMENT_NAME.match(name)) is not None:
        try:
            return (
                datetime.strptime(match.group(1), "%Y%m%dT%H%M%SZ")
                .replace(tzinfo=UTC)
                .isoformat()
            )
        except ValueError:
            pass
    return datetime.fromtimestamp(mtime, UTC).isoformat()


def _walk(root: Path, skip: list[Path], only_video: bool) -> list[os.DirEntry[str]]:
    found: list[os.DirEntry[str]] = []
    stack = [root]
    while stack:
        folder = stack.pop()
        if any(folder == s or s in folder.parents for s in skip):
            continue
        try:
            with os.scandir(folder) as entries:
                for entry in entries:
                    if entry.is_dir(follow_symlinks=False):
                        stack.append(Path(entry.path))
                    elif entry.is_file(follow_symlinks=False):
                        lower = entry.name.lower()
                        if only_video and not lower.endswith(VIDEO_EXTENSIONS):
                            continue
                        if not only_video and not (
                            lower.endswith(VIDEO_EXTENSIONS)
                            or _SEGMENT_NAME.match(entry.name)
                        ):
                            continue
                        found.append(entry)
        except OSError as err:
            LOGGER.debug("Cannot list %s: %s", folder, err)
    return found


def list_recordings(
    hass: HomeAssistant, sources: list[VideoSource], limit: int = LIST_LIMIT
) -> dict[str, Any]:
    """List the recordings and video files the backups can take.

    Runs in the executor: it reads the disk.
    """
    recordings: list[dict[str, Any]] = []
    totals: dict[str, dict[str, int]] = {}
    camera_roots = [
        root
        for source in sources
        if source.id != OTHER_VIDEO_SOURCE
        for root in source.roots
    ]
    truncated = False
    seen: set[str] = set()
    for source in sources:
        other = source.id == OTHER_VIDEO_SOURCE
        total = totals.setdefault(source.id, {"count": 0, "size": 0})
        for root in source.roots:
            entries = _walk(root, camera_roots if other else [], other)
            for entry in entries:
                if entry.path in seen:
                    continue
                seen.add(entry.path)
                try:
                    stat = entry.stat(follow_symlinks=False)
                except OSError:
                    continue
                total["count"] += 1
                total["size"] += stat.st_size
                if len(recordings) >= limit:
                    truncated = limit > 0
                    continue
                place, _rel = where(hass, Path(entry.path))
                recordings.append(
                    {
                        "path": entry.path,
                        "name": entry.name,
                        "source": source.id,
                        "kind": _kind(entry.name),
                        "start": _start(entry.name, stat.st_mtime),
                        "size": stat.st_size,
                        "place": place,
                    }
                )
    recordings.sort(key=lambda item: item["start"], reverse=True)
    return {
        "recordings": recordings,
        "totals": totals,
        "truncated": truncated,
    }


def settings_left_out(
    hass: HomeAssistant,
    *,
    include: bool,
    sources: list[str] | None,
    files: list[str] | None,
) -> list[str]:
    """Return the settings-folder recording folders a backup leaves out.

    Camera recording saves inside the settings folder by default, so without
    this its recordings went into every backup with the Home Assistant
    settings, even with Media and Video recordings both off. The Video
    recordings choice covers them now: off leaves them all out, All cameras
    takes them all, and chosen cameras take only their own folders.
    Paths are relative to the settings folder.
    """
    config_dir = Path(hass.config.config_dir)
    if include and files is None and sources is None:
        return []
    if not include or files is not None:
        folders = list(recording_folders(hass))
        folders.extend(root for source in video_sources(hass) for root in source.roots)
    else:
        wanted = set(sources or [])
        folders = [
            root
            for source in video_sources(hass)
            if source.id != OTHER_VIDEO_SOURCE and source.id not in wanted
            for root in source.roots
        ]
    result: list[str] = []
    for folder in folders:
        place, rel = where(hass, folder)
        if place != "config" or rel is None or rel in result:
            continue
        result.append(rel)
    # A folder inside another one that is left out needs no line of its own.
    result = [
        rel
        for rel in result
        if not any(rel.startswith(f"{other}/") for other in result if other != rel)
    ]
    # Never leave out the whole settings folder or its storage.
    return [
        rel
        for rel in result
        if rel != ".storage"
        and not rel.startswith(".storage/")
        and Path(config_dir, rel) != config_dir
    ]

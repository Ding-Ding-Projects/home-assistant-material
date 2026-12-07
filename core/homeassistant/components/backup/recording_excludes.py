"""Leave camera recordings out of backups.

Camera recordings can be many gigabytes, so the person can choose not to save
them in backups. The choice is kept in ``.storage/backup.camera_recordings``.

When recordings are left out, the folders that hold them are written to
``.storage/backup.recording_excludes`` as a small JSON file. Core reads it when
it writes a backup itself, and the Supervisor reads the same file when it backs
up the configuration folder and the media and share folders, so both kinds of
installation leave the same folders out. When recordings are saved again, the
file is removed.

The file lists:
- ``config``: glob patterns relative to the configuration folder;
- ``media`` and ``share``: folders relative to those folders.
"""

from __future__ import annotations

from pathlib import Path, PurePosixPath
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import save_json
from homeassistant.helpers.storage import STORAGE_DIR, Store

from .const import LOGGER

RECORDING_EXCLUDES_FILE = "backup.recording_excludes"
RECORDING_EXCLUDES_VERSION = 1
SETTING_STORE_KEY = "backup.camera_recordings"
SETTING_STORE_VERSION = 1

CAMERA_RECORDING_DOMAIN = "camera_recording"
# Destinations that write to a folder this machine can back up.
_FOLDER_DESTINATIONS = ("local", "external_disk")
# How the Supervisor names the media and share folders inside Core.
_SUPERVISOR_FOLDERS = {"media": Path("/media"), "share": Path("/share")}


def _relative(path: Path, base: Path) -> str | None:
    """Return the path relative to base, or None when it is not under base."""
    try:
        rel = path.resolve(strict=False).relative_to(base.resolve(strict=False))
    except ValueError:
        return None
    text = PurePosixPath(*rel.parts).as_posix()
    return text if text not in ("", ".") else None


def recording_folders(hass: HomeAssistant) -> list[Path]:
    """Return the folders camera recording writes to on this machine."""
    folders = [Path(hass.config.path(CAMERA_RECORDING_DOMAIN))]
    for entry in hass.config_entries.async_entries(CAMERA_RECORDING_DOMAIN):
        data = {**entry.data, **entry.options}
        if data.get("destination") in _FOLDER_DESTINATIONS and isinstance(
            data.get("path"), str
        ):
            folders.append(Path(data["path"]))
    return folders


def build_excludes(
    folders: list[Path], config_dir: Path, supervisor_folders: dict[str, Path]
) -> dict[str, list[str]]:
    """Turn recording folders into the patterns of the exclude file."""
    result: dict[str, list[str]] = {"config": [], "media": [], "share": []}
    for folder in folders:
        if (rel := _relative(folder, config_dir)) is not None:
            pattern = f"{rel}/**"
            if pattern not in result["config"]:
                result["config"].append(pattern)
            continue
        for name, base in supervisor_folders.items():
            if (rel := _relative(folder, base)) is not None:
                if rel not in result[name]:
                    result[name].append(rel)
                break
    return result


class RecordingExcludes:
    """Hold the choice to save camera recordings in backups."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize."""
        self._hass = hass
        self._store: Store[dict[str, Any]] = Store(
            hass, SETTING_STORE_VERSION, SETTING_STORE_KEY
        )
        self._path = Path(hass.config.path(STORAGE_DIR, RECORDING_EXCLUDES_FILE))
        self.include_recordings = True
        self.config_patterns: list[str] = []

    async def async_load(self) -> None:
        """Load the choice and refresh the exclude file."""
        data = await self._store.async_load()
        if isinstance(data, dict) and isinstance(data.get("include"), bool):
            self.include_recordings = data["include"]
        await self.async_refresh()

    async def async_set(self, include: bool) -> None:
        """Save the choice and refresh the exclude file."""
        self.include_recordings = include
        await self._store.async_save({"include": include})
        await self.async_refresh()

    def describe(self) -> dict[str, Any]:
        """Return the choice and the folders it covers."""
        excludes = build_excludes(
            recording_folders(self._hass),
            Path(self._hass.config.config_dir),
            _SUPERVISOR_FOLDERS,
        )
        return {"include_camera_recordings": self.include_recordings, **excludes}

    async def async_refresh(self) -> None:
        """Write or remove the exclude file, before every backup too."""
        if self.include_recordings:
            self.config_patterns = []
            await self._hass.async_add_executor_job(self._remove)
            return
        excludes = build_excludes(
            recording_folders(self._hass),
            Path(self._hass.config.config_dir),
            _SUPERVISOR_FOLDERS,
        )
        self.config_patterns = excludes["config"]
        await self._hass.async_add_executor_job(
            self._write, {"version": RECORDING_EXCLUDES_VERSION, **excludes}
        )

    def _write(self, data: dict[str, Any]) -> None:
        try:
            save_json(str(self._path), data)
        except OSError as err:
            LOGGER.warning("Could not write %s: %s", self._path, err)

    def _remove(self) -> None:
        try:
            self._path.unlink(missing_ok=True)
        except OSError as err:
            LOGGER.warning("Could not remove %s: %s", self._path, err)

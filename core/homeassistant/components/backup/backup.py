"""Local backup support for Core and Container installations."""

import asyncio
from collections.abc import AsyncIterator, Callable, Coroutine
import json
from pathlib import Path
from tarfile import TarError
from typing import Any, override

from homeassistant.core import HomeAssistant
from homeassistant.helpers.hassio import is_hassio

from .agent import BackupAgent, LocalBackupAgent, OnProgressCallback
from .const import DOMAIN, LOGGER
from .models import AgentBackup, BackupAgentError, BackupNotFound, InvalidBackupFilename
from .util import (
    hash_file,
    move_file_no_replace_with_retry,
    read_backup,
    suggested_filename,
)


async def async_get_backup_agents(
    hass: HomeAssistant,
    **kwargs: Any,
) -> list[BackupAgent]:
    """Return the local backup agent."""
    if is_hassio(hass):
        return []
    return [CoreLocalBackupAgent(hass)]


class CoreLocalBackupAgent(LocalBackupAgent):
    """Local backup agent for Core and Container installations."""

    domain = DOMAIN
    name = "local"
    unique_id = "local"

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize the backup agent."""
        super().__init__()
        self._hass = hass
        self._backup_dir = Path(hass.config.path("backups"))
        self._backups: dict[str, tuple[AgentBackup, Path]] = {}
        self._loaded_backups = False
        self._backup_lock = asyncio.Lock()

    async def _load_backups(self) -> None:
        """Load data of stored backup files."""
        async with self._backup_lock:
            if self._loaded_backups:
                return
            backups = await self._hass.async_add_executor_job(self._read_backups)
            LOGGER.debug("Loaded %s local backups", len(backups))
            self._backups = backups
            self._loaded_backups = True

    def _read_backups(self) -> dict[str, tuple[AgentBackup, Path]]:
        """Read backups from disk."""
        backups: dict[str, tuple[AgentBackup, Path]] = {}
        for backup_path in self._backup_dir.glob("*.tar"):
            try:
                backup = read_backup(backup_path)
                backups[backup.backup_id] = (backup, backup_path)
            except (
                OSError,
                TarError,
                json.JSONDecodeError,
                KeyError,
                InvalidBackupFilename,
            ) as err:
                LOGGER.warning("Unable to read backup %s: %s", backup_path, err)
        return backups

    @override
    async def async_download_backup(
        self,
        backup_id: str,
        **kwargs: Any,
    ) -> AsyncIterator[bytes]:
        """Download a backup file."""
        raise NotImplementedError

    @override
    async def async_upload_backup(
        self,
        *,
        open_stream: Callable[[], Coroutine[Any, Any, AsyncIterator[bytes]]],
        backup: AgentBackup,
        on_progress: OnProgressCallback,
        **kwargs: Any,
    ) -> None:
        """Upload a backup."""
        backup_path = self.get_new_backup_path(backup)
        async with self._backup_lock:
            self._register_backup(backup, backup_path)

    @override
    async def async_store_backup(
        self,
        source: Path,
        backup: AgentBackup,
        *,
        expected_size: int | None = None,
        expected_sha256: str | None = None,
    ) -> Path:
        """Move a complete archive into place and register it without replacing."""
        if (expected_size is None) != (expected_sha256 is None):
            raise ValueError("Expected size and SHA-256 must be provided together")
        backup_path = self.get_new_backup_path(backup)
        async with self._backup_lock:
            try:
                await self._hass.async_add_executor_job(
                    move_file_no_replace_with_retry, source, backup_path
                )
            except FileExistsError:
                if expected_size is None:
                    raise
                size, sha256 = await self._hass.async_add_executor_job(
                    hash_file, backup_path
                )
                if size != expected_size or sha256 != expected_sha256:
                    raise
                await self._hass.async_add_executor_job(source.unlink, True)
            self._register_backup(backup, backup_path)
        return backup_path

    def _register_backup(self, backup: AgentBackup, backup_path: Path) -> None:
        """Register a backup, removing stale mappings for the same path."""
        for existing_id, (_, existing_path) in tuple(self._backups.items()):
            if existing_id != backup.backup_id and existing_path == backup_path:
                self._backups.pop(existing_id)
        self._backups[backup.backup_id] = (backup, backup_path)

    @override
    async def async_list_backups(self, **kwargs: Any) -> list[AgentBackup]:
        """List backups."""
        if not self._loaded_backups:
            await self._load_backups()
        async with self._backup_lock:
            return [backup for backup, _ in self._backups.values()]

    @override
    async def async_get_backup(
        self,
        backup_id: str,
        **kwargs: Any,
    ) -> AgentBackup:
        """Return a backup."""
        if not self._loaded_backups:
            await self._load_backups()

        async with self._backup_lock:
            if backup_id not in self._backups:
                raise BackupNotFound(f"Backup {backup_id} not found")

            backup_path = self._backups[backup_id][1]
            try:
                backup = await self._hass.async_add_executor_job(
                    read_backup, backup_path
                )
            except (
                OSError,
                TarError,
                json.JSONDecodeError,
                KeyError,
                InvalidBackupFilename,
            ) as err:
                LOGGER.debug(
                    "Removing stale backup mapping for %s at %s",
                    backup_id,
                    backup_path,
                )
                self._backups.pop(backup_id)
                raise BackupNotFound(f"Backup {backup_id} not found") from err
            if backup.backup_id != backup_id:
                LOGGER.debug(
                    "Removing stale backup mapping for %s at %s",
                    backup_id,
                    backup_path,
                )
                self._backups.pop(backup_id)
                raise BackupNotFound(f"Backup {backup_id} not found")

            self._backups[backup_id] = (backup, backup_path)
            return backup

    @override
    def get_backup_path(self, backup_id: str) -> Path:
        """Return the local path to an existing backup.

        Raises BackupAgentError if the backup does not exist.
        """
        try:
            return self._backups[backup_id][1]
        except KeyError as err:
            raise BackupNotFound(f"Backup {backup_id} does not exist") from err

    @override
    def get_new_backup_path(self, backup: AgentBackup) -> Path:
        """Return the local path to a new backup."""
        candidate = self._backup_dir / suggested_filename(backup)
        # suggested_filename does not strip separators; refuse paths that would
        # land outside the backup directory.
        if candidate.parent != self._backup_dir:
            raise InvalidBackupFilename(
                f"Refusing to write outside {self._backup_dir}: {candidate}"
            )
        return candidate

    @override
    async def async_delete_backup(
        self,
        backup_id: str,
        *,
        expected_size: int | None = None,
        expected_sha256: str | None = None,
        **kwargs: Any,
    ) -> None:
        """Delete a backup file."""
        if (expected_size is None) != (expected_sha256 is None):
            raise ValueError("Expected size and SHA-256 must be provided together")
        if not self._loaded_backups:
            await self._load_backups()

        async with self._backup_lock:
            backup_path = self.get_backup_path(backup_id)
            try:
                backup = await self._hass.async_add_executor_job(
                    read_backup, backup_path
                )
            except (
                OSError,
                TarError,
                json.JSONDecodeError,
                KeyError,
                InvalidBackupFilename,
            ) as err:
                self._backups.pop(backup_id, None)
                raise BackupNotFound(f"Backup {backup_id} not found") from err
            if backup.backup_id != backup_id:
                self._backups.pop(backup_id, None)
                raise BackupNotFound(f"Backup {backup_id} not found")
            if expected_size is not None:
                size, sha256 = await self._hass.async_add_executor_job(
                    hash_file, backup_path
                )
                if size != expected_size or sha256 != expected_sha256:
                    raise BackupAgentError(
                        f"Backup {backup_id} changed before local removal"
                    )
            await self._hass.async_add_executor_job(backup_path.unlink, True)
            LOGGER.debug("Deleted backup located at %s", backup_path)
            if self._backups.get(backup_id, (None, None))[1] == backup_path:
                self._backups.pop(backup_id)

    @override
    async def async_delete_backup_if_matches(
        self,
        backup_id: str,
        *,
        expected_size: int,
        expected_sha256: str,
    ) -> None:
        """Delete a backup only when it still matches the verified copy."""
        await self.async_delete_backup(
            backup_id,
            expected_size=expected_size,
            expected_sha256=expected_sha256,
        )

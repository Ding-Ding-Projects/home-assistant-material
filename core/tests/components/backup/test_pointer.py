"""Tests for reading remote backup copies before replacing local archives."""

from hashlib import sha256
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, call

from homeassistant.components.backup.models import BackupNotFound
from homeassistant.components.backup.pointer import (
    CHECK_MISSING,
    CHECK_OK,
    RemoteCopyCheck,
    async_check_remote_backup_present,
    async_read_remote_backup,
)


async def test_read_remote_backup_hashes_all_chunks_and_closes_stream() -> None:
    """The readback checks the complete stream and releases its iterator."""
    chunks = (b"first chunk", b"second chunk")
    contents = b"".join(chunks)
    closed = False

    async def stream():
        nonlocal closed
        try:
            for chunk in chunks:
                yield chunk
        finally:
            closed = True

    backup_id = "backup-1"
    agent = SimpleNamespace(
        async_get_backup=AsyncMock(return_value=SimpleNamespace(size=len(contents))),
        async_download_backup=AsyncMock(return_value=stream()),
    )
    progress = Mock()

    result = await async_read_remote_backup(agent, backup_id, on_progress=progress)

    assert result == RemoteCopyCheck(
        state=CHECK_OK,
        size=len(contents),
        sha256=sha256(contents).hexdigest(),
    )
    assert agent.async_get_backup.await_count == 1
    agent.async_download_backup.assert_awaited_once_with(backup_id)
    assert progress.call_args_list == [
        call(len(chunks[0]), len(contents), 0, 0),
        call(len(contents), len(contents), 0, 0),
    ]
    assert closed


async def test_read_remote_backup_missing_does_not_download() -> None:
    """A missing listing entry returns missing without opening a stream."""
    backup_id = "backup-missing"
    agent = SimpleNamespace(
        async_get_backup=AsyncMock(side_effect=BackupNotFound()),
        async_download_backup=AsyncMock(),
    )

    result = await async_read_remote_backup(agent, backup_id)

    assert result == RemoteCopyCheck(state=CHECK_MISSING)
    agent.async_download_backup.assert_not_awaited()


async def test_check_remote_backup_present_uses_listing() -> None:
    """The daily presence check asks for fresh remote metadata only."""
    backup_id = "backup-listed"
    agent = SimpleNamespace(
        async_get_backup=AsyncMock(return_value=SimpleNamespace(size=100)),
    )

    result = await async_check_remote_backup_present(agent, backup_id)

    assert result == RemoteCopyCheck(state=CHECK_OK)
    agent.async_get_backup.assert_awaited_once_with(backup_id)


async def test_check_remote_backup_present_missing() -> None:
    """A missing remote listing entry stays distinguishable from an outage."""
    backup_id = "backup-missing"
    agent = SimpleNamespace(
        async_get_backup=AsyncMock(side_effect=BackupNotFound()),
    )

    result = await async_check_remote_backup_present(agent, backup_id)

    assert result == RemoteCopyCheck(state=CHECK_MISSING)

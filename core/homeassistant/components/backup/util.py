"""Local backup support for Core and Container installations."""

import asyncio
from collections.abc import AsyncIterator, Callable, Coroutine
import copy
from dataclasses import dataclass, replace
import errno
import hashlib
from io import BytesIO
import json
import os
from pathlib import Path, PurePath, PureWindowsPath
from queue import SimpleQueue
import re
import shutil
import tarfile
import threading
import time
from typing import IO, Any, cast

import aiohttp
from securetar import (
    InvalidPasswordError,
    SecureTarArchive,
    SecureTarError,
    SecureTarFile,
    SecureTarReadError,
    SecureTarRootKeyContext,
    get_archive_max_ciphertext_size,
)

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.util import dt as dt_util
from homeassistant.util.async_iterator import (
    Abort,
    AsyncIteratorReader,
    AsyncIteratorWriter,
)
from homeassistant.util.json import JsonObjectType, json_loads_object

from .const import BUF_SIZE, LOGGER, SECURETAR_CREATE_VERSION
from .models import AddonInfo, AgentBackup, Folder, InvalidBackupFilename


class DecryptError(HomeAssistantError):
    """Error during decryption."""

    _message = "Unexpected error during decryption."


class EncryptError(HomeAssistantError):
    """Error during encryption."""

    _message = "Unexpected error during encryption."


class UnsupportedSecureTarVersion(DecryptError):
    """Unsupported securetar version."""

    _message = "Unsupported securetar version."


class IncorrectPassword(DecryptError):
    """Invalid password or corrupted backup."""

    _message = "Invalid password or corrupted backup."


class BackupEmpty(DecryptError):
    """No tar files found in the backup."""

    _message = "No tar files found in the backup."


class NoHomeAssistantArchive(DecryptError):
    """The backup has no Home Assistant core archive."""

    _message = "The backup does not contain a Home Assistant core archive."


def make_backup_dir(path: Path) -> None:
    """Create a backup directory if it does not exist."""
    path.mkdir(exist_ok=True)


_MAX_BACKUP_NAME_LENGTH = 200


def _is_safe_backup_name(name: str) -> bool:
    """Return True if the name cannot escape the backup directory."""
    return PureWindowsPath(name).name == name and name not in ("", ".", "..")


def _sanitize_backup_name(name: str) -> str:
    """Return a display name that is safe to use in the on-disk filename.

    Older releases allowed free text, so names such as "Before upgrade 2026/01/02"
    exist in real backups. The name is used to derive the on-disk filename via
    suggested_filename, so it is rewritten rather than the backup being refused.
    """
    if _is_safe_backup_name(name) and len(name) <= _MAX_BACKUP_NAME_LENGTH:
        return name
    cleaned = re.sub(r"[\\/]+", "-", name)
    if not _is_safe_backup_name(cleaned):
        cleaned = cleaned.replace(":", "-")
    cleaned = cleaned.strip()[:_MAX_BACKUP_NAME_LENGTH].strip()
    if not cleaned or cleaned.strip(".") == "":
        cleaned = "Backup"
    if not _is_safe_backup_name(cleaned):
        raise InvalidBackupFilename(f"Invalid backup name: {name!r}")
    return cleaned


def _extract_outer_member(tar: tarfile.TarFile, name: str) -> IO[bytes] | None:
    """Extract a member of the outer backup tar, with or without a leading './'.

    Older Supervisor releases write "./backup.json" and "./homeassistant.tar.gz",
    newer ones and manually repacked archives write the bare names.
    Raises KeyError if no spelling of the name exists.
    """
    for candidate in (name, f"./{name}"):
        try:
            return tar.extractfile(candidate)
        except KeyError:
            continue
    raise KeyError(name)


def read_backup(backup_path: Path) -> AgentBackup:
    """Read a backup from disk."""

    with tarfile.open(backup_path, "r:", bufsize=BUF_SIZE) as backup_file:
        if not (data_file := _extract_outer_member(backup_file, "backup.json")):
            raise KeyError("backup.json not found in tar file")
        data = json_loads_object(data_file.read())
        addons = [
            AddonInfo(
                name=cast(str, addon["name"]),
                slug=cast(str, addon["slug"]),
                version=cast(str, addon["version"]),
            )
            for addon in cast(list[JsonObjectType], data.get("addons", []))
        ]

        folders = [
            Folder(folder)
            for folder in cast(list[str], data.get("folders", []))
            if folder != "homeassistant"
        ]

        homeassistant_included = False
        homeassistant_version: str | None = None
        database_included = False
        if (
            homeassistant := cast(JsonObjectType, data.get("homeassistant"))
        ) and "version" in homeassistant:
            homeassistant_included = True
            homeassistant_version = cast(str, homeassistant["version"])
            database_included = not cast(
                bool, homeassistant.get("exclude_database", False)
            )

        extra_metadata = cast(dict[str, bool | str], data.get("extra", {}))
        date = extra_metadata.get("supervisor.backup_request_date", data["date"])

        name = _sanitize_backup_name(cast(str, data["name"]))

        return AgentBackup(
            addons=addons,
            backup_id=cast(str, data["slug"]),
            database_included=database_included,
            date=cast(str, date),
            extra_metadata=extra_metadata,
            folders=folders,
            homeassistant_included=homeassistant_included,
            homeassistant_version=homeassistant_version,
            name=name,
            protected=cast(bool, data.get("protected", False)),
            size=backup_path.stat().st_size,
        )


def suggested_filename_from_name_date(name: str, date_str: str) -> str:
    """Suggest a filename for the backup."""
    date = dt_util.parse_datetime(date_str, raise_on_error=True)
    return "_".join(f"{name} {date.strftime('%Y-%m-%d %H.%M %S%f')}.tar".split())


def suggested_filename(backup: AgentBackup) -> str:
    """Suggest a filename for the backup."""
    return suggested_filename_from_name_date(backup.name, backup.date)


def move_file_no_replace(source: Path, target: Path) -> None:
    """Move a complete file into place without replacing an existing target."""
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.link(source, target)
    except OSError as err:
        unsupported_link_errnos = {
            errno.EXDEV,
            errno.EACCES,
            errno.EPERM,
            getattr(errno, "ENOTSUP", errno.EPERM),
            getattr(errno, "EOPNOTSUPP", errno.EPERM),
        }
        if err.errno == errno.EEXIST or err.errno not in unsupported_link_errnos:
            raise
        file_mode = source.stat().st_mode & 0o777
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0)
        target_fd = os.open(target, flags, file_mode)
        target_stat = os.fstat(target_fd)
        try:
            with os.fdopen(target_fd, "wb") as target_file:
                with source.open("rb") as source_file:
                    shutil.copyfileobj(source_file, target_file, length=BUF_SIZE)
        except BaseException:
            try:
                current_stat = target.stat()
                if (
                    current_stat.st_dev == target_stat.st_dev
                    and current_stat.st_ino == target_stat.st_ino
                ):
                    target.unlink()
            except OSError:
                pass
            raise
    source.unlink()


def move_file_no_replace_with_retry(source: Path, target: Path) -> None:
    """Retry short-lived filesystem refusals without replacing the target."""
    disk_refused_errnos = {errno.EACCES, errno.EPERM, errno.EROFS, errno.EBUSY, errno.ETXTBSY}
    for attempt in range(4):
        try:
            move_file_no_replace(source, target)
        except FileExistsError:
            raise
        except OSError as err:
            if err.errno not in disk_refused_errnos or attempt == 3:
                raise
            time.sleep(0.5)
        else:
            return


def hash_file(path: Path) -> tuple[int, str]:
    """Return a file's byte count and SHA-256 digest."""
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as handle:
        while chunk := handle.read(BUF_SIZE):
            digest.update(chunk)
            size += len(chunk)
    return size, digest.hexdigest()


def validate_password(path: Path, password: str | None) -> bool:
    """Validate the password.

    This assumes every inner tar is encrypted with the same secure tar version and
    same password.
    """
    with SecureTarArchive(
        path, "r", bufsize=BUF_SIZE, password=password
    ) as backup_file:
        compressed = False
        try:
            ha_tar = _extract_outer_member(backup_file.tar, "homeassistant.tar")
        except KeyError:
            compressed = True
            try:
                ha_tar = _extract_outer_member(backup_file.tar, "homeassistant.tar.gz")
            except KeyError as err:
                LOGGER.error("No homeassistant.tar or homeassistant.tar.gz found")
                raise NoHomeAssistantArchive from err
        try:
            with SecureTarFile(
                path,  # Not used
                gzip=compressed,
                password=password,
                fileobj=ha_tar,
            ):
                # If we can read the tar file, the password is correct
                return True
        except tarfile.ReadError, InvalidPasswordError, SecureTarReadError:
            LOGGER.debug("Invalid password")
            return False
        except Exception:  # noqa: BLE001
            LOGGER.exception("Unexpected error validating password")
    return False


def validate_password_stream(
    input_stream: IO[bytes],
    password: str | None,
) -> None:
    """Validate the password.

    This assumes every inner tar is encrypted with the same secure tar version and
    same password.
    """
    with SecureTarArchive(
        fileobj=input_stream,
        mode="r",
        bufsize=BUF_SIZE,
        streaming=True,
        password=password,
    ) as input_archive:
        for obj in input_archive.tar:
            if not obj.name.endswith((".tar", ".tgz", ".tar.gz")):
                continue
            try:
                with input_archive.extract_tar(obj) as decrypted:
                    if decrypted.plaintext_size is None:
                        raise UnsupportedSecureTarVersion
                    decrypted.read(1)  # Read a single byte to trigger the decryption
            except (InvalidPasswordError, SecureTarReadError) as err:
                raise IncorrectPassword from err
            else:
                return
    raise BackupEmpty


def _copy_tar_info(tar_info: tarfile.TarInfo, size: int) -> tarfile.TarInfo:
    """Copy a tar member header and set a new size.

    Members larger than 8 GiB store their size in a PAX "size" record, which
    tarfile keeps in pax_headers when reading. TarInfo.tobuf gives an existing
    PAX record priority over the size attribute, so drop it to make sure the
    new size is written.
    """
    new_tar_info = copy.deepcopy(tar_info)
    new_tar_info.size = size
    new_tar_info.pax_headers = {
        key: value for key, value in tar_info.pax_headers.items() if key != "size"
    }
    return new_tar_info


def _get_expected_archives(backup: AgentBackup) -> set[str]:
    """Get the expected archives in the backup."""
    # Supervisor specific config, not in the metadata (since Supervisor 2026.03.3)
    expected_archives = {"supervisor"}
    if backup.homeassistant_included:
        expected_archives.add("homeassistant")
    for addon in backup.addons:
        expected_archives.add(addon.slug)
    for folder in backup.folders:
        expected_archives.add(folder.value.replace("/", "_"))
        if folder is Folder.ADDONS:
            # Newer Supervisors name this archive apps_local
            expected_archives.add("apps_local")
    return expected_archives


def decrypt_backup(
    backup: AgentBackup,
    input_stream: IO[bytes],
    output_stream: IO[bytes],
    password: str | None,
    on_done: Callable[[Exception | None], None],
    minimum_size: int,
    key_context: SecureTarRootKeyContext,
) -> None:
    """Decrypt a backup."""
    error: Exception | None = None
    try:
        try:
            with (
                SecureTarArchive(
                    fileobj=input_stream,
                    mode="r",
                    bufsize=BUF_SIZE,
                    streaming=True,
                    password=password,
                ) as input_archive,
                tarfile.open(
                    fileobj=output_stream, mode="w|", bufsize=BUF_SIZE
                ) as output_tar,
            ):
                _decrypt_backup(backup, input_archive, output_tar)
        except (DecryptError, SecureTarError, tarfile.TarError) as err:
            LOGGER.warning("Error decrypting backup: %s", err)
            error = err
        except Abort:
            raise
        except Exception as err:  # noqa: BLE001
            LOGGER.exception("Unexpected error when decrypting backup: %s", err)
            error = err
        else:
            # Pad the output stream to the requested minimum size
            padding = max(minimum_size - output_stream.tell(), 0)
            output_stream.write(b"\0" * padding)
        finally:
            # Write an empty chunk to signal the end of the stream
            output_stream.write(b"")
    except Abort:
        LOGGER.debug("Cipher operation aborted")
    finally:
        on_done(error)


def _decrypt_backup(
    backup: AgentBackup,
    input_archive: SecureTarArchive,
    output_tar: tarfile.TarFile,
) -> None:
    """Decrypt a backup."""
    expected_archives = _get_expected_archives(backup)
    for obj in input_archive.tar:
        # We compare with PurePath to avoid issues with different path separators,
        # for example when backup.json is added as "./backup.json"
        object_path = PurePath(obj.name)
        if object_path == PurePath("backup.json"):
            # Rewrite the backup.json file to indicate that the backup is decrypted
            if not (reader := input_archive.tar.extractfile(obj)):
                raise DecryptError
            metadata = json_loads_object(reader.read())
            metadata["protected"] = False
            updated_metadata_b = json.dumps(metadata).encode()
            metadata_obj = _copy_tar_info(obj, len(updated_metadata_b))
            output_tar.addfile(metadata_obj, BytesIO(updated_metadata_b))
            continue
        prefix, _, suffix = object_path.name.partition(".")
        if suffix not in ("tar", "tgz", "tar.gz"):
            LOGGER.debug("Unknown file %s will not be decrypted", obj.name)
            output_tar.addfile(obj, input_archive.tar.extractfile(obj))
            continue
        if prefix not in expected_archives:
            LOGGER.debug("Unknown inner tar file %s will not be decrypted", obj.name)
            output_tar.addfile(obj, input_archive.tar.extractfile(obj))
            continue
        with input_archive.extract_tar(obj) as decrypted:
            # Guard against SecureTar v1 which doesn't store plaintext size
            if (plaintext_size := decrypted.plaintext_size) is None:
                raise UnsupportedSecureTarVersion
            decrypted_obj = _copy_tar_info(obj, plaintext_size)
            output_tar.addfile(decrypted_obj, decrypted)


def encrypt_backup(
    backup: AgentBackup,
    input_stream: IO[bytes],
    output_stream: IO[bytes],
    password: str | None,
    on_done: Callable[[Exception | None], None],
    minimum_size: int,
    key_context: SecureTarRootKeyContext,
) -> None:
    """Encrypt a backup."""
    error: Exception | None = None
    try:
        try:
            with (
                tarfile.open(
                    fileobj=input_stream, mode="r|", bufsize=BUF_SIZE
                ) as input_tar,
                SecureTarArchive(
                    fileobj=output_stream,
                    mode="w",
                    bufsize=BUF_SIZE,
                    streaming=True,
                    root_key_context=key_context,
                    create_version=SECURETAR_CREATE_VERSION,
                ) as output_archive,
            ):
                _encrypt_backup(backup, input_tar, output_archive)
        except (EncryptError, SecureTarError, tarfile.TarError) as err:
            LOGGER.warning("Error encrypting backup: %s", err)
            error = err
        except Abort:
            raise
        except Exception as err:  # noqa: BLE001
            LOGGER.exception("Unexpected error when encrypting backup: %s", err)
            error = err
        else:
            # Pad the output stream to the requested minimum size
            padding = max(minimum_size - output_stream.tell(), 0)
            output_stream.write(b"\0" * padding)
        finally:
            # Write an empty chunk to signal the end of the stream
            output_stream.write(b"")
    except Abort:
        LOGGER.debug("Cipher operation aborted")
    finally:
        on_done(error)


def _encrypt_backup(
    backup: AgentBackup,
    input_tar: tarfile.TarFile,
    output_archive: SecureTarArchive,
) -> None:
    """Encrypt a backup."""
    inner_tar_idx = 0
    expected_archives = _get_expected_archives(backup)
    for obj in input_tar:
        # We compare with PurePath to avoid issues with different path separators,
        # for example when backup.json is added as "./backup.json"
        object_path = PurePath(obj.name)
        if object_path == PurePath("backup.json"):
            # Rewrite the backup.json file to indicate that the backup is encrypted
            if not (reader := input_tar.extractfile(obj)):
                raise EncryptError
            metadata = json_loads_object(reader.read())
            metadata["protected"] = True
            updated_metadata_b = json.dumps(metadata).encode()
            metadata_obj = _copy_tar_info(obj, len(updated_metadata_b))
            output_archive.tar.addfile(metadata_obj, BytesIO(updated_metadata_b))
            continue
        prefix, _, suffix = object_path.name.partition(".")
        if suffix not in ("tar", "tgz", "tar.gz"):
            LOGGER.debug("Unknown file %s will not be encrypted", obj.name)
            output_archive.tar.addfile(obj, input_tar.extractfile(obj))
            continue
        if prefix not in expected_archives:
            LOGGER.debug("Unknown inner tar file %s will not be encrypted", obj.name)
            continue
        if (fileobj := input_tar.extractfile(obj)) is None:
            LOGGER.debug(
                "Non regular inner tar file %s will not be encrypted", obj.name
            )
            continue
        output_archive.import_tar(fileobj, obj, derived_key_id=inner_tar_idx)
        inner_tar_idx += 1


@dataclass(kw_only=True)
class _CipherWorkerStatus:
    done: asyncio.Event
    error: Exception | None = None
    reader: AsyncIteratorReader
    thread: threading.Thread
    writer: AsyncIteratorWriter


class _CipherBackupStreamer:
    """Encrypt or decrypt a backup."""

    _cipher_func: Callable[
        [
            AgentBackup,
            IO[bytes],
            IO[bytes],
            str | None,
            Callable[[Exception | None], None],
            int,
            SecureTarRootKeyContext,
        ],
        None,
    ]

    def __init__(
        self,
        hass: HomeAssistant,
        backup: AgentBackup,
        open_stream: Callable[[], Coroutine[Any, Any, AsyncIterator[bytes]]],
        password: str,
    ) -> None:
        """Initialize."""
        self._workers: list[_CipherWorkerStatus] = []
        self._backup = backup
        self._hass = hass
        self._open_stream = open_stream
        self._password = password
        self._key_context = SecureTarRootKeyContext(password)

    def size(self) -> int:
        """Return the maximum size of the decrypted or encrypted backup."""
        return get_archive_max_ciphertext_size(
            self._backup.size, SECURETAR_CREATE_VERSION, self._num_tar_files()
        )

    def _num_tar_files(self) -> int:
        """Return the number of inner tar files."""
        b = self._backup
        return len(b.addons) + len(b.folders) + b.homeassistant_included + 1

    async def open_stream(self) -> AsyncIterator[bytes]:
        """Open a stream."""

        def on_done(error: Exception | None) -> None:
            """Call by the worker thread when it's done."""
            worker_status.error = error
            self._hass.loop.call_soon_threadsafe(worker_status.done.set)

        stream = await self._open_stream()
        reader = AsyncIteratorReader(self._hass.loop, stream)
        writer = AsyncIteratorWriter(self._hass.loop)
        worker = threading.Thread(
            target=self._cipher_func,
            args=[
                self._backup,
                reader,
                writer,
                self._password,
                on_done,
                self.size(),
                self._key_context,
            ],
        )
        worker_status = _CipherWorkerStatus(
            done=asyncio.Event(), reader=reader, thread=worker, writer=writer
        )
        self._workers.append(worker_status)
        worker.start()
        return writer

    async def wait(self) -> None:
        """Stop the worker threads, wait for them to finish and close the streams.

        This must be called also when the stream is not fully consumed, or a
        worker thread may be blocked forever.
        """
        for worker in self._workers:
            worker.reader.abort()
            worker.writer.abort()
        await asyncio.gather(*(worker.done.wait() for worker in self._workers))
        await asyncio.gather(*(worker.reader.aclose() for worker in self._workers))
        await self._hass.async_add_executor_job(self._join_workers)

    def _join_workers(self) -> None:
        """Wait for the worker threads to finish."""
        for worker in self._workers:
            if worker.thread.is_alive():
                worker.thread.join()


class DecryptedBackupStreamer(_CipherBackupStreamer):
    """Decrypt a backup."""

    _cipher_func = staticmethod(decrypt_backup)

    def backup(self) -> AgentBackup:
        """Return the decrypted backup."""
        return replace(self._backup, protected=False, size=self.size())


class EncryptedBackupStreamer(_CipherBackupStreamer):
    """Encrypt a backup."""

    _cipher_func = staticmethod(encrypt_backup)

    def backup(self) -> AgentBackup:
        """Return the encrypted backup."""
        return replace(self._backup, protected=True, size=self.size())


async def iter_upload_chunks(contents: aiohttp.BodyPartReader) -> AsyncIterator[bytes]:
    """Yield chunks of an uploaded file.

    Iterating a BodyPartReader reads the whole part into memory and enforces the
    request's client_max_size limit; reading it in chunks does neither.
    """
    while chunk := await contents.read_chunk(BUF_SIZE):
        yield chunk


async def receive_file(
    hass: HomeAssistant, stream: AsyncIterator[bytes], path: Path
) -> None:
    """Receive a file from a stream and write it to a file."""
    queue: SimpleQueue[tuple[bytes, asyncio.Future[None] | None] | None] = SimpleQueue()

    def _sync_queue_consumer() -> None:
        with path.open("wb") as file_handle:
            while True:
                if (_chunk_future := queue.get()) is None:
                    break
                _chunk, _future = _chunk_future
                if _future is not None:
                    hass.loop.call_soon_threadsafe(_future.set_result, None)
                file_handle.write(_chunk)

    fut: asyncio.Future[None] | None = None
    try:
        fut = hass.async_add_executor_job(_sync_queue_consumer)
        chunks_sent = 0
        async for chunk in stream:
            chunks_sent += 1
            if chunks_sent % 5 != 0:
                queue.put_nowait((chunk, None))
                continue

            chunk_future = hass.loop.create_future()
            queue.put_nowait((chunk, chunk_future))
            await asyncio.wait(
                (fut, chunk_future),
                return_when=asyncio.FIRST_COMPLETED,
            )
            if fut.done():
                # The executor job failed
                break
    finally:
        # Always terminate the queue consumer, also if the stream raised or the
        # task was cancelled.
        queue.put_nowait(None)
        if fut is not None:
            await fut

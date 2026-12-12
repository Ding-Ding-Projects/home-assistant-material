"""What each kind of queued action does, and what it has to wait for.

Every executor has a check that says what the action is waiting for right
now (or None when it can run), and a run coroutine. A run that is refused
because another job started in the meantime raises Busy, and the item goes
back to waiting instead of failing.
"""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import probatio

from homeassistant.components.backup import (
    BackupManagerError,
    CreateBackupEvent,
    CreateBackupState,
    Folder,
    async_get_manager,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from .const import Lane

type Blocker = dict[str, Any]

# Supervisor job names that hold the system. Other jobs (stats, checks,
# reloads) run all the time and never block an action.
_HOLDING_JOB_WORDS = (
    "backup",
    "restore",
    "update",
    "install",
    "uninstall",
    "rebuild",
    "datadisk",
    "migrate",
)
# Words the Supervisor uses when it refuses because another job is running.
_BUSY_WORDS = (
    "another job is running",
    "not ready",
    "try again later",
    "is busy",
    "in progress",
)


class Busy(HomeAssistantError):
    """The action was refused because something else is running."""

    def __init__(self, blocker: Blocker) -> None:
        """Remember what the action has to wait for."""
        super().__init__(f"Waiting for {blocker}")
        self.blocker = blocker


@dataclass(frozen=True, slots=True, kw_only=True)
class Executor:
    """One kind of queued action."""

    kind: str
    lane: Lane
    schema: probatio.Schema
    check: Callable[[HomeAssistant, dict[str, Any]], Awaitable[Blocker | None]]
    run: Callable[[HomeAssistant, dict[str, Any], str | None], Awaitable[None]]
    # The action takes a password that is kept in memory only, never stored.
    takes_secret: bool = False
    # A restart or a reboot is the expected end of a successful run.
    restarts: bool = False
    # Only works with the Supervisor.
    needs_supervisor: bool = False


# Backups


def backup_blocker(hass: HomeAssistant) -> Blocker | None:
    """Return what the backup manager is doing, or None when it is idle."""
    try:
        manager = async_get_manager(hass)
    except HomeAssistantError:
        return {"kind": "starting"}
    state = str(manager.state)
    if state == "idle":
        return None
    return {"kind": "backup", "state": state}


async def _check_backup(hass: HomeAssistant, params: dict[str, Any]) -> Blocker | None:
    return backup_blocker(hass)


async def _run_backup(
    hass: HomeAssistant, start: Callable[[Any], Awaitable[Any]]
) -> None:
    """Start a backup and wait until the backup manager says how it ended."""
    manager = async_get_manager(hass)
    ended: asyncio.Future[CreateBackupEvent] = hass.loop.create_future()

    def _on_event(event: Any) -> None:
        if (
            isinstance(event, CreateBackupEvent)
            and event.state in (CreateBackupState.COMPLETED, CreateBackupState.FAILED)
            and not ended.done()
        ):
            ended.set_result(event)

    unsubscribe = manager.async_subscribe_events(_on_event)
    try:
        try:
            await start(manager)
        except BackupManagerError as err:
            if "busy" in str(err).lower():
                raise Busy(backup_blocker(hass) or {"kind": "backup"}) from err
            raise
        event = await ended
    finally:
        unsubscribe()
    if event.state is CreateBackupState.FAILED:
        raise HomeAssistantError(event.reason or "The backup failed")


async def _run_backup_create(
    hass: HomeAssistant, params: dict[str, Any], secret: str | None
) -> None:
    async def _start(manager: Any) -> Any:
        return await manager.async_initiate_backup(
            agent_ids=params["agent_ids"],
            include_addons=params.get("include_addons"),
            include_all_addons=params["include_all_addons"],
            include_database=params["include_database"],
            include_folders=params.get("include_folders"),
            include_homeassistant=params["include_homeassistant"],
            name=params.get("name"),
            password=secret,
            include_video_recordings=params["include_video_recordings"],
            video_recording_sources=params.get("video_recording_sources"),
            video_recording_files=params.get("video_recording_files"),
        )

    await _run_backup(hass, _start)


async def _run_backup_create_automatic(
    hass: HomeAssistant, params: dict[str, Any], secret: str | None
) -> None:
    async def _start(manager: Any) -> Any:
        config = manager.config.data.create_backup
        return await manager.async_initiate_backup(
            agent_ids=config.agent_ids,
            include_addons=config.include_addons,
            include_all_addons=config.include_all_addons,
            include_database=config.include_database,
            include_folders=config.include_folders,
            include_homeassistant=True,
            name=config.name,
            password=config.password,
            with_automatic_settings=True,
            include_video_recordings=config.include_video_recordings,
            video_recording_sources=config.video_recording_sources,
        )

    await _run_backup(hass, _start)


async def _run_backup_restore(
    hass: HomeAssistant, params: dict[str, Any], secret: str | None
) -> None:
    manager = async_get_manager(hass)
    try:
        await manager.async_restore_backup(
            params["backup_id"],
            agent_id=params["agent_id"],
            password=secret,
            restore_addons=params.get("restore_addons"),
            restore_database=params["restore_database"],
            restore_folders=params.get("restore_folders"),
            restore_homeassistant=params["restore_homeassistant"],
        )
    except BackupManagerError as err:
        if "busy" in str(err).lower():
            raise Busy(backup_blocker(hass) or {"kind": "backup"}) from err
        raise


_FOLDERS = [probatio.Coerce(Folder)]

BACKUP_CREATE_SCHEMA = probatio.Schema(
    {
        probatio.Required("agent_ids"): [str],
        probatio.Optional("include_addons"): [str],
        probatio.Optional("include_all_addons", default=False): bool,
        probatio.Optional("include_database", default=True): bool,
        probatio.Optional("include_folders"): _FOLDERS,
        probatio.Optional("include_homeassistant", default=True): bool,
        probatio.Optional("include_video_recordings", default=False): bool,
        probatio.Optional("video_recording_sources"): [str],
        probatio.Optional("video_recording_files"): [str],
        probatio.Optional("name"): str,
    }
)
BACKUP_RESTORE_SCHEMA = probatio.Schema(
    {
        probatio.Required("backup_id"): str,
        probatio.Required("agent_id"): str,
        probatio.Optional("restore_addons"): [str],
        probatio.Optional("restore_database", default=True): bool,
        probatio.Optional("restore_folders"): _FOLDERS,
        probatio.Optional("restore_homeassistant", default=True): bool,
    }
)
EMPTY_SCHEMA = probatio.Schema({})


# Supervisor: apps, data disk and host


def _supervisor_client(hass: HomeAssistant) -> Any:
    # pylint: disable-next=home-assistant-component-root-import
    from homeassistant.components.hassio.handler import get_supervisor_client  # noqa: PLC0415

    return get_supervisor_client(hass)


def supervisor_job_blocker(hass: HomeAssistant) -> Blocker | None:
    """Return the Supervisor job that holds the system, if one runs."""
    # pylint: disable-next=home-assistant-component-root-import
    from homeassistant.components.hassio.const import JOBS_COORDINATOR  # noqa: PLC0415

    coordinator = hass.data.get(JOBS_COORDINATOR)
    if coordinator is None:
        return {"kind": "starting"}
    for job in coordinator.current_jobs:
        name = job.name or ""
        if job.done is False and any(word in name for word in _HOLDING_JOB_WORDS):
            return {
                "kind": "supervisor_job",
                "name": name,
                "reference": job.reference,
                "uuid": str(job.uuid),
            }
    return None


async def _check_supervisor(
    hass: HomeAssistant, params: dict[str, Any]
) -> Blocker | None:
    return backup_blocker(hass) or supervisor_job_blocker(hass)


def is_busy_refusal(err: Exception) -> bool:
    """Return if the Supervisor refused because it is busy with another job."""
    # pylint: disable-next=home-assistant-component-root-import
    from aiohasupervisor import SupervisorServiceUnavailableError  # noqa: PLC0415

    if isinstance(err, SupervisorServiceUnavailableError):
        return True
    text = str(err).lower()
    return any(word in text for word in _BUSY_WORDS)


def _supervisor_action(
    call: Callable[[Any, dict[str, Any]], Awaitable[Any]],
) -> Callable[[HomeAssistant, dict[str, Any], str | None], Awaitable[None]]:
    async def _run(
        hass: HomeAssistant, params: dict[str, Any], secret: str | None
    ) -> None:
        # pylint: disable-next=home-assistant-component-root-import
        from aiohasupervisor import SupervisorError  # noqa: PLC0415

        try:
            await call(_supervisor_client(hass), params)
        except SupervisorError as err:
            if is_busy_refusal(err):
                raise Busy(
                    supervisor_job_blocker(hass)
                    or {"kind": "supervisor", "message": str(err)}
                ) from err
            raise HomeAssistantError(str(err) or type(err).__name__) from err

    return _run


async def _app_start(client: Any, params: dict[str, Any]) -> None:
    await client.addons.start_addon(params["app"])


async def _app_stop(client: Any, params: dict[str, Any]) -> None:
    await client.addons.stop_addon(params["app"])


async def _app_restart(client: Any, params: dict[str, Any]) -> None:
    await client.addons.restart_addon(params["app"])


async def _app_rebuild(client: Any, params: dict[str, Any]) -> None:
    await client.addons.rebuild_addon(params["app"])


async def _app_install(client: Any, params: dict[str, Any]) -> None:
    await client.store.install_addon(params["app"])


async def _app_update(client: Any, params: dict[str, Any]) -> None:
    from aiohasupervisor.models import StoreAddonUpdate  # noqa: PLC0415

    await client.store.update_addon(
        params["app"], StoreAddonUpdate(backup=params["backup"])
    )


async def _app_uninstall(client: Any, params: dict[str, Any]) -> None:
    from aiohasupervisor.models import AddonsUninstall  # noqa: PLC0415

    await client.addons.uninstall_addon(
        params["app"], AddonsUninstall(remove_config=params["remove_config"])
    )


async def _data_disk_move(client: Any, params: dict[str, Any]) -> None:
    from aiohasupervisor.models import MigrateDataOptions  # noqa: PLC0415

    await client.os.migrate_data(MigrateDataOptions(device=params["device"]))


async def _host_reboot(client: Any, params: dict[str, Any]) -> None:
    from aiohasupervisor.models import RebootOptions  # noqa: PLC0415

    await client.host.reboot(RebootOptions(force=params["force"]))


async def _host_shutdown(client: Any, params: dict[str, Any]) -> None:
    from aiohasupervisor.models import ShutdownOptions  # noqa: PLC0415

    await client.host.shutdown(ShutdownOptions(force=params["force"]))


APP_SCHEMA = probatio.Schema({probatio.Required("app"): str})
APP_UPDATE_SCHEMA = probatio.Schema(
    {
        probatio.Required("app"): str,
        probatio.Optional("backup", default=False): bool,
    }
)
APP_UNINSTALL_SCHEMA = probatio.Schema(
    {
        probatio.Required("app"): str,
        probatio.Optional("remove_config", default=False): bool,
    }
)
DATA_DISK_SCHEMA = probatio.Schema({probatio.Required("device"): str})
HOST_SCHEMA = probatio.Schema({probatio.Optional("force", default=False): bool})


# Z-Wave


def _zwave_controller(hass: HomeAssistant, device_id: str) -> tuple[Any, Any]:
    # pylint: disable-next=home-assistant-component-root-import
    from homeassistant.components.zwave_js.helpers import async_get_node_from_device_id  # noqa: PLC0415

    try:
        node = async_get_node_from_device_id(hass, device_id)
    except ValueError as err:
        raise HomeAssistantError(str(err)) from err
    driver = node.client.driver
    if driver is None:
        raise HomeAssistantError("The Z-Wave driver is not ready")
    return driver.controller, node


async def _check_zwave(hass: HomeAssistant, params: dict[str, Any]) -> Blocker | None:
    try:
        controller, _node = _zwave_controller(hass, params["device_id"])
    except HomeAssistantError:
        # The network is not up yet; wait for it.
        return {"kind": "zwave_starting"}
    if controller.is_rebuilding_routes:
        return {"kind": "zwave_rebuild"}
    return None


async def _run_zwave_rebuild_node_routes(
    hass: HomeAssistant, params: dict[str, Any], secret: str | None
) -> None:
    controller, node = _zwave_controller(hass, params["device_id"])
    if controller.is_rebuilding_routes:
        raise Busy({"kind": "zwave_rebuild"})
    if not await controller.async_rebuild_node_routes(node):
        raise HomeAssistantError("The device's routes were not rebuilt")


ZWAVE_SCHEMA = probatio.Schema({probatio.Required("device_id"): str})


def _supervisor(kind: str, schema: probatio.Schema, call: Any, **kw: Any) -> Executor:
    return Executor(
        kind=kind,
        lane=Lane.SYSTEM,
        schema=schema,
        check=_check_supervisor,
        run=_supervisor_action(call),
        needs_supervisor=True,
        **kw,
    )


EXECUTORS: dict[str, Executor] = {
    executor.kind: executor
    for executor in (
        Executor(
            kind="backup_create",
            lane=Lane.SYSTEM,
            schema=BACKUP_CREATE_SCHEMA,
            check=_check_backup,
            run=_run_backup_create,
            takes_secret=True,
        ),
        Executor(
            kind="backup_create_automatic",
            lane=Lane.SYSTEM,
            schema=EMPTY_SCHEMA,
            check=_check_backup,
            run=_run_backup_create_automatic,
        ),
        Executor(
            kind="backup_restore",
            lane=Lane.SYSTEM,
            schema=BACKUP_RESTORE_SCHEMA,
            check=_check_backup,
            run=_run_backup_restore,
            takes_secret=True,
            restarts=True,
        ),
        _supervisor("app_start", APP_SCHEMA, _app_start),
        _supervisor("app_stop", APP_SCHEMA, _app_stop),
        _supervisor("app_restart", APP_SCHEMA, _app_restart),
        _supervisor("app_rebuild", APP_SCHEMA, _app_rebuild),
        _supervisor("app_install", APP_SCHEMA, _app_install),
        _supervisor("app_update", APP_UPDATE_SCHEMA, _app_update),
        _supervisor("app_uninstall", APP_UNINSTALL_SCHEMA, _app_uninstall),
        _supervisor("data_disk_move", DATA_DISK_SCHEMA, _data_disk_move, restarts=True),
        _supervisor("host_reboot", HOST_SCHEMA, _host_reboot, restarts=True),
        _supervisor("host_shutdown", HOST_SCHEMA, _host_shutdown, restarts=True),
        Executor(
            kind="zwave_rebuild_node_routes",
            lane=Lane.ZWAVE,
            schema=ZWAVE_SCHEMA,
            check=_check_zwave,
            run=_run_zwave_rebuild_node_routes,
        ),
    )
}

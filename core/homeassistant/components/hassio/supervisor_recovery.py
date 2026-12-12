"""Reach the machine without the Supervisor, for when it is not answering.

Restarting Home Assistant, the Supervisor or the machine normally goes
through the Supervisor. Right after its own update the Supervisor restarts
itself, and if it does not come back nothing on the page can help. Home
Assistant runs with the host's system bus mounted at ``/run/dbus``, so it can
ask the service manager (systemd) directly to restart the Supervisor service
or to reboot the machine. That is all this module does.
"""

import asyncio
from dataclasses import dataclass
import logging
from pathlib import Path
from typing import Any

from aiohasupervisor import SupervisorError
from dbus_fast import BusType, Message, MessageType
from dbus_fast.aio import MessageBus
from dbus_fast.errors import DBusFastError

from homeassistant.core import HomeAssistant

from . import handler

_LOGGER = logging.getLogger(__name__)

SYSTEM_BUS_SOCKET = Path("/run/dbus/system_bus_socket")
SYSTEM_BUS_ADDRESS = f"unix:path={SYSTEM_BUS_SOCKET}"

SYSTEMD_NAME = "org.freedesktop.systemd1"
SYSTEMD_PATH = "/org/freedesktop/systemd1"
SYSTEMD_MANAGER = "org.freedesktop.systemd1.Manager"
SYSTEMD_UNIT = "org.freedesktop.systemd1.Unit"
LOGIND_NAME = "org.freedesktop.login1"
LOGIND_PATH = "/org/freedesktop/login1"
LOGIND_MANAGER = "org.freedesktop.login1.Manager"
PROPERTIES = "org.freedesktop.DBus.Properties"

# Home Assistant OS calls the unit hassos-supervisor, a supervised install on
# another Linux calls it hassio-supervisor.
SUPERVISOR_UNITS = ("hassos-supervisor.service", "hassio-supervisor.service")

PING_TIMEOUT = 5
BUS_TIMEOUT = 10


class RecoveryError(Exception):
    """The machine could not be asked."""

    def __init__(self, code: str, message: str) -> None:
        """Keep a short code for the page next to the message."""
        super().__init__(message)
        self.code = code


@dataclass(slots=True)
class RecoveryInfo:
    """What Home Assistant can reach right now."""

    answers: bool
    host_bus: bool
    unit: str | None

    def as_dict(self) -> dict[str, Any]:
        """Return the answer for the page."""
        return {
            "answers": self.answers,
            "host_bus": self.host_bus,
            "unit": self.unit,
            "force_restart": self.unit is not None,
            "reboot": self.host_bus,
        }


async def async_supervisor_answers(hass: HomeAssistant) -> bool:
    """Return whether the Supervisor answers a ping within a few seconds."""
    try:
        async with asyncio.timeout(PING_TIMEOUT):
            await handler.get_supervisor_client(hass).supervisor.ping()
    except SupervisorError, TimeoutError, OSError:
        return False
    return True


def _bus_socket_exists() -> bool:
    """Return whether the host's system bus is mounted here."""
    try:
        return SYSTEM_BUS_SOCKET.is_socket()
    except OSError:
        return False


async def _connect() -> MessageBus:
    """Connect to the host's system bus."""
    try:
        async with asyncio.timeout(BUS_TIMEOUT):
            return await MessageBus(
                bus_address=SYSTEM_BUS_ADDRESS, bus_type=BusType.SYSTEM
            ).connect()
    except (OSError, TimeoutError, DBusFastError) as err:
        raise RecoveryError(
            "no_host_bus", f"Cannot reach the machine's system bus: {err}"
        ) from err


async def _call(
    bus: MessageBus,
    destination: str,
    path: str,
    interface: str,
    member: str,
    signature: str = "",
    body: list[Any] | None = None,
) -> list[Any]:
    """Call one method on the bus and return the reply body."""
    async with asyncio.timeout(BUS_TIMEOUT):
        reply = await bus.call(
            Message(
                destination=destination,
                path=path,
                interface=interface,
                member=member,
                signature=signature,
                body=body or [],
            )
        )
    if reply is None:
        return []
    if reply.message_type == MessageType.ERROR:
        detail = reply.body[0] if reply.body else ""
        raise RecoveryError("refused", f"{reply.error_name}: {detail}".rstrip(": "))
    return list(reply.body)


async def _find_unit(bus: MessageBus) -> str | None:
    """Return the Supervisor's systemd unit, if this machine has one."""
    for unit in SUPERVISOR_UNITS:
        try:
            (path,) = await _call(
                bus,
                SYSTEMD_NAME,
                SYSTEMD_PATH,
                SYSTEMD_MANAGER,
                "LoadUnit",
                "s",
                [unit],
            )
            (state,) = await _call(
                bus,
                SYSTEMD_NAME,
                path,
                PROPERTIES,
                "Get",
                "ss",
                [SYSTEMD_UNIT, "LoadState"],
            )
        except (RecoveryError, TimeoutError, DBusFastError, ValueError) as err:
            # A unit this machine does not have answers with an error.
            _LOGGER.debug("Unit %s not usable: %s", unit, err)
            continue
        if getattr(state, "value", state) == "loaded":
            return unit
    return None


async def async_recovery_info(hass: HomeAssistant) -> RecoveryInfo:
    """Return whether the Supervisor answers and what can be asked without it."""
    answers = await async_supervisor_answers(hass)
    if not _bus_socket_exists():
        return RecoveryInfo(answers=answers, host_bus=False, unit=None)
    try:
        bus = await _connect()
    except RecoveryError:
        return RecoveryInfo(answers=answers, host_bus=False, unit=None)
    try:
        unit = await _find_unit(bus)
    finally:
        bus.disconnect()
    return RecoveryInfo(answers=answers, host_bus=True, unit=unit)


async def async_force_restart_supervisor(hass: HomeAssistant) -> str:
    """Ask the service manager to restart the Supervisor service.

    Returns the unit that was restarted.
    """
    if not _bus_socket_exists():
        raise RecoveryError(
            "no_host_bus", "The machine's system bus is not mounted here"
        )
    bus = await _connect()
    try:
        unit = await _find_unit(bus)
        if unit is None:
            raise RecoveryError(
                "no_unit", "This machine has no Supervisor service to restart"
            )
        _LOGGER.warning("Force restarting %s through the service manager", unit)
        await _call(
            bus,
            SYSTEMD_NAME,
            SYSTEMD_PATH,
            SYSTEMD_MANAGER,
            "RestartUnit",
            "ss",
            [unit, "replace"],
        )
    finally:
        bus.disconnect()
    return unit


async def async_reboot_host(hass: HomeAssistant) -> None:
    """Ask the machine to reboot without going through the Supervisor."""
    if not _bus_socket_exists():
        raise RecoveryError(
            "no_host_bus", "The machine's system bus is not mounted here"
        )
    bus = await _connect()
    try:
        _LOGGER.warning("Rebooting the machine through the service manager")
        try:
            await _call(
                bus, LOGIND_NAME, LOGIND_PATH, LOGIND_MANAGER, "Reboot", "b", [False]
            )
        except TimeoutError:
            # The machine may already be going down before it answers.
            _LOGGER.debug("No answer to the reboot request, it may be going down")
    finally:
        bus.disconnect()

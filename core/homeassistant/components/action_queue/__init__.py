"""Queue actions that would have to wait for another job.

A backup, a restore, an app action, a data disk move, a reboot or a Z-Wave
route rebuild that is refused while a backup, an update or another job runs
can be queued instead. Home Assistant runs the queue itself, in order, so no
page has to stay open, and the queue survives a restart. Passwords are kept
in memory only.
"""

from homeassistant.const import EVENT_HOMEASSISTANT_FINAL_WRITE
from homeassistant.core import Event, HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN
from .manager import ActionQueue
from .websocket import async_register_commands

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up the action queue."""
    queue = ActionQueue(hass)
    await queue.async_load()
    hass.data[DOMAIN] = queue
    async_register_commands(hass)

    async def _async_stop(_: Event) -> None:
        await queue.async_stop()

    hass.bus.async_listen_once(EVENT_HOMEASSISTANT_FINAL_WRITE, _async_stop)
    queue.async_start()
    return True

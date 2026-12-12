"""Printer door: door state and print status of a Bambu Lab printer over its LAN."""

from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from .const import DOMAIN
from .coordinator import PrinterDoorConfigEntry, PrinterDoorCoordinator
from .discovery import async_acquire, async_release, moved_issue_id

PLATFORMS = [Platform.BINARY_SENSOR, Platform.EVENT, Platform.SENSOR]


async def async_setup_entry(hass: HomeAssistant, entry: PrinterDoorConfigEntry) -> None:
    """Connect to the printer. Entities stay unavailable until it answers."""
    coordinator = PrinterDoorCoordinator(hass, entry)
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await coordinator.async_start()
    entry.async_on_unload(coordinator.async_stop)
    await async_acquire(hass, entry.entry_id)
    entry.async_on_unload(lambda: async_release(hass, entry.entry_id))


async def async_unload_entry(
    hass: HomeAssistant, entry: PrinterDoorConfigEntry
) -> None:
    """Unload a config entry."""
    await hass.config_entries.async_unload_platforms_or_raise(entry, PLATFORMS)


async def async_remove_entry(
    hass: HomeAssistant, entry: PrinterDoorConfigEntry
) -> None:
    """Drop the moved message of a printer that is removed."""
    ir.async_delete_issue(hass, DOMAIN, moved_issue_id(entry.entry_id))

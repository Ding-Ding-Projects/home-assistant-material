"""Constants for the Home Assistant alerts integration."""

from datetime import timedelta

import aiohttp

COMPONENT_LOADED_COOLDOWN = 30
DOMAIN = "homeassistant_alerts"
UPDATE_INTERVAL = timedelta(hours=3)

REQUEST_TIMEOUT = aiohttp.ClientTimeout(total=30)

# Issue ids of urgent notifications raised with the show_urgent action. Alert
# refreshes leave them alone; only clear_urgent or the user removes them.
URGENT_PREFIX = "urgent_"
URGENT_NOTIFICATION_PREFIX = "error.urgent_"

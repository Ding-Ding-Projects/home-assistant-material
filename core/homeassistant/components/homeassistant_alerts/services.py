"""Actions for the Home Assistant alerts integration.

Urgent notifications are critical repairs that sit at the top of Settings and
the notification centre until they are cleared. An automation or script raises
one with show_urgent, for example when a security update is available, and
removes it again with clear_urgent. check_now fetches the published alerts at
once instead of waiting for the next three-hourly check.
"""

from typing import TYPE_CHECKING

import probatio

from homeassistant.components import persistent_notification
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.issue_registry import (
    IssueSeverity,
    async_create_issue,
    async_delete_issue,
    async_get as async_get_issue_registry,
)
from homeassistant.helpers.service import async_register_admin_service
from homeassistant.util import slugify

from .const import DOMAIN, URGENT_NOTIFICATION_PREFIX, URGENT_PREFIX

if TYPE_CHECKING:
    from .coordinator import AlertUpdateCoordinator

SERVICE_SHOW_URGENT = "show_urgent"
SERVICE_CLEAR_URGENT = "clear_urgent"
SERVICE_CHECK_NOW = "check_now"

ATTR_TITLE = "title"
ATTR_MESSAGE = "message"
ATTR_URGENT_ID = "urgent_id"
ATTR_LEARN_MORE_URL = "learn_more_url"
ATTR_ALSO_NOTIFY = "also_notify"

SHOW_URGENT_SCHEMA = probatio.Schema(
    {
        probatio.Required(ATTR_TITLE): probatio.All(
            cv.string, probatio.Length(min=1, max=120)
        ),
        probatio.Required(ATTR_MESSAGE): probatio.All(
            cv.string, probatio.Length(min=1, max=4000)
        ),
        probatio.Optional(ATTR_URGENT_ID): cv.string,
        probatio.Optional(ATTR_LEARN_MORE_URL): cv.url,
        probatio.Optional(ATTR_ALSO_NOTIFY, default=True): cv.boolean,
    }
)

CLEAR_URGENT_SCHEMA = probatio.Schema({probatio.Optional(ATTR_URGENT_ID): cv.string})


def urgent_key(call_data: dict, *, title_fallback: bool) -> str:
    """The short id shared by the repair and the notification."""
    raw = call_data.get(ATTR_URGENT_ID) or (
        call_data.get(ATTR_TITLE) if title_fallback else None
    )
    # slugify turns text without letters or digits into "unknown", which would
    # make unrelated notifications share one id.
    if not raw or not any(char.isalnum() for char in raw):
        raise ServiceValidationError(
            translation_domain=DOMAIN, translation_key="urgent_id_missing"
        )
    return slugify(raw)


@callback
def async_setup_services(
    hass: HomeAssistant, coordinator: AlertUpdateCoordinator
) -> None:
    """Register the alert actions."""

    async def show_urgent(call: ServiceCall) -> None:
        key = urgent_key(call.data, title_fallback=True)
        title: str = call.data[ATTR_TITLE]
        message: str = call.data[ATTR_MESSAGE]
        url = call.data.get(ATTR_LEARN_MORE_URL)
        async_create_issue(
            hass,
            DOMAIN,
            f"{URGENT_PREFIX}{key}",
            is_fixable=False,
            is_persistent=True,
            learn_more_url=url,
            severity=IssueSeverity.CRITICAL,
            translation_key="urgent",
            translation_placeholders={"title": title, "description": message},
        )
        if call.data[ATTR_ALSO_NOTIFY]:
            body = f"{message}\n\n[Learn more]({url})" if url else message
            persistent_notification.async_create(
                hass, body, title=title, notification_id=_notification_id(key)
            )

    async def clear_urgent(call: ServiceCall) -> None:
        if ATTR_URGENT_ID in call.data:
            keys = [urgent_key(call.data, title_fallback=False)]
        else:
            registry = async_get_issue_registry(hass)
            keys = [
                issue_id.removeprefix(URGENT_PREFIX)
                for domain, issue_id in list(registry.issues)
                if domain == DOMAIN and issue_id.startswith(URGENT_PREFIX)
            ]
        for key in keys:
            async_delete_issue(hass, DOMAIN, f"{URGENT_PREFIX}{key}")
            persistent_notification.async_dismiss(hass, _notification_id(key))

    async def check_now(call: ServiceCall) -> None:
        await coordinator.async_refresh()

    async_register_admin_service(
        hass, DOMAIN, SERVICE_SHOW_URGENT, show_urgent, schema=SHOW_URGENT_SCHEMA
    )
    async_register_admin_service(
        hass, DOMAIN, SERVICE_CLEAR_URGENT, clear_urgent, schema=CLEAR_URGENT_SCHEMA
    )
    hass.services.async_register(DOMAIN, SERVICE_CHECK_NOW, check_now)


def _notification_id(key: str) -> str:
    return f"{URGENT_NOTIFICATION_PREFIX}{key}"

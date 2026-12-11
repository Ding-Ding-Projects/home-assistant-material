"""Test the urgent notification actions of the alerts integration."""

from unittest.mock import patch

import pytest
from pytest_homeassistant.test_util.aiohttp import AiohttpClientMocker

from homeassistant.components import persistent_notification
from homeassistant.components.homeassistant_alerts.const import DOMAIN
from homeassistant.components.repairs import DOMAIN as REPAIRS_DOMAIN
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import issue_registry as ir
from homeassistant.setup import async_setup_component

ALERTS_URL = "https://alerts.home-assistant.io/alerts.json"

ORJSON_ALERT = {
    "id": "orjson",
    "filename": "orjson.markdown",
    "title": "Update Home Assistant Core to address orjson vulnerabilities",
    "created": "2026-12-11T00:06:59Z",
    "integrations": [{"package": "homeassistant"}],
    "homeassistant": {"resolved_in_version": "2026.12.2"},
}


@pytest.fixture(autouse=True)
async def setup_alerts(
    hass: HomeAssistant, aioclient_mock: AiohttpClientMocker
) -> None:
    """Set up repairs and the alerts integration with no published alerts."""
    aioclient_mock.get(ALERTS_URL, json=[])
    hass.config.components.add("homeassistant")
    assert await async_setup_component(hass, REPAIRS_DOMAIN, {REPAIRS_DOMAIN: {}})
    with patch(
        "homeassistant.components.homeassistant_alerts.coordinator.__version__",
        "2026.12.1",
    ):
        assert await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()


async def test_show_urgent_creates_critical_repair_and_notification(
    hass: HomeAssistant, issue_registry: ir.IssueRegistry
) -> None:
    """Showing an urgent notification raises a critical repair and an error notice."""
    await hass.services.async_call(
        DOMAIN,
        "show_urgent",
        {
            "title": "Update Home Assistant now",
            "message": "A security update is ready.",
            "urgent_id": "security_update",
            "learn_more_url": "https://alerts.home-assistant.io/alerts/orjson/",
        },
        blocking=True,
    )

    issue = issue_registry.async_get_issue(DOMAIN, "urgent_security_update")
    assert issue is not None
    assert issue.severity is ir.IssueSeverity.CRITICAL
    assert issue.is_persistent
    assert issue.learn_more_url == "https://alerts.home-assistant.io/alerts/orjson/"
    assert issue.translation_placeholders == {
        "title": "Update Home Assistant now",
        "description": "A security update is ready.",
    }
    notifications = persistent_notification._async_get_or_create_notifications(hass)
    assert "error.urgent_security_update" in notifications


async def test_show_urgent_id_from_title_and_no_notification(
    hass: HomeAssistant, issue_registry: ir.IssueRegistry
) -> None:
    """Without an ID the title gives it; also_notify off skips the notice."""
    await hass.services.async_call(
        DOMAIN,
        "show_urgent",
        {"title": "Water leak", "message": "Kitchen sensor.", "also_notify": False},
        blocking=True,
    )

    assert issue_registry.async_get_issue(DOMAIN, "urgent_water_leak") is not None
    notifications = persistent_notification._async_get_or_create_notifications(hass)
    assert "error.urgent_water_leak" not in notifications


async def test_show_urgent_rejects_title_without_letters(hass: HomeAssistant) -> None:
    """A title that makes no ID is refused instead of creating a blank issue."""
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(
            DOMAIN, "show_urgent", {"title": "!!!", "message": "x"}, blocking=True
        )


@pytest.mark.parametrize(
    ("clear_data", "remaining"),
    [
        pytest.param({"urgent_id": "first"}, {"urgent_second"}, id="one"),
        pytest.param({}, set(), id="all"),
    ],
)
async def test_clear_urgent(
    hass: HomeAssistant,
    issue_registry: ir.IssueRegistry,
    clear_data: dict[str, str],
    remaining: set[str],
) -> None:
    """Clearing removes one urgent notification, or every one without an ID."""
    for key in ("first", "second"):
        await hass.services.async_call(
            DOMAIN,
            "show_urgent",
            {"title": key, "message": "m", "urgent_id": key},
            blocking=True,
        )

    await hass.services.async_call(DOMAIN, "clear_urgent", clear_data, blocking=True)

    left = {issue_id for domain, issue_id in issue_registry.issues if domain == DOMAIN}
    assert left == remaining
    notifications = persistent_notification._async_get_or_create_notifications(hass)
    assert "error.urgent_first" not in notifications


async def test_refresh_keeps_urgent_and_marks_core_alert_critical(
    hass: HomeAssistant,
    issue_registry: ir.IssueRegistry,
    aioclient_mock: AiohttpClientMocker,
) -> None:
    """A refresh never removes urgent notifications, and a core fix alert is critical."""
    await hass.services.async_call(
        DOMAIN,
        "show_urgent",
        {"title": "Kept", "message": "m", "urgent_id": "kept"},
        blocking=True,
    )
    aioclient_mock.clear_requests()
    aioclient_mock.get(ALERTS_URL, json=[ORJSON_ALERT])
    aioclient_mock.get(
        "https://alerts.home-assistant.io/alerts/orjson.json",
        json={"title": ORJSON_ALERT["title"], "content": "Update to 2026.12.2."},
    )

    await hass.services.async_call(DOMAIN, "check_now", {}, blocking=True)
    await hass.async_block_till_done()

    assert issue_registry.async_get_issue(DOMAIN, "urgent_kept") is not None
    alert = issue_registry.async_get_issue(DOMAIN, "orjson.markdown_homeassistant")
    assert alert is not None
    assert alert.severity is ir.IssueSeverity.CRITICAL
    assert alert.translation_key == "urgent_update"

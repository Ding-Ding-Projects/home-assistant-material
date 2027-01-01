"""WebSocket commands for packages installed from a file or repository."""

from typing import Any
import zipfile

from aiohttp import ClientError
import probatio

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv

from ..base import MarketplaceManager
from ..github_packages import GitHubPackage, async_resolve, repository_from_link
from ..package_updates import PackageRecord
from ..upload_archive import UploadError
from .decorators import marketplace_command, send_translated_error


def _describe(record: PackageRecord) -> dict[str, Any]:
    return {
        "key": record.key,
        "kind": record.kind,
        "name": record.name,
        "title": record.title,
        "version": record.version,
        "latest_version": record.latest_version if record.update_available else None,
        "notes": record.notes if record.update_available else None,
        "auto_update": record.auto_update,
        "state": record.state,
        "error": record.error,
        "update_url": record.update_url,
        "checked_at": record.checked_at.isoformat() if record.checked_at else None,
    }


def _not_found(connection: websocket_api.ActiveConnection, msg_id: int) -> None:
    connection.send_error(msg_id, websocket_api.ERR_NOT_FOUND, "Package not found")


@websocket_api.websocket_command(
    {probatio.Required("type"): "marketplace/packages/list"}
)
@websocket_api.require_admin
@websocket_api.async_response
@marketplace_command()
async def marketplace_packages_list(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    marketplace: MarketplaceManager,
) -> None:
    """List the installed packages that can be updated."""
    connection.send_result(
        msg["id"],
        [_describe(record) for record in marketplace.package_updates.records.values()],
    )


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "marketplace/packages/auto_update",
        probatio.Required("key"): cv.string,
        probatio.Required("enabled"): cv.boolean,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@marketplace_command()
async def marketplace_packages_auto_update(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    marketplace: MarketplaceManager,
) -> None:
    """Turn automatic updates of a package on or off."""
    if msg["key"] not in marketplace.package_updates.records:
        _not_found(connection, msg["id"])
        return
    await marketplace.package_updates.async_set_auto_update(msg["key"], msg["enabled"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "marketplace/packages/check",
        probatio.Required("key"): cv.string,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@marketplace_command()
async def marketplace_packages_check(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    marketplace: MarketplaceManager,
) -> None:
    """Look for an update of a package now."""
    updates = marketplace.package_updates
    if msg["key"] not in updates.records:
        _not_found(connection, msg["id"])
        return
    await updates.async_check(msg["key"])
    connection.send_result(msg["id"], _describe(updates.records[msg["key"]]))


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "marketplace/packages/update",
        probatio.Required("key"): cv.string,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@marketplace_command()
async def marketplace_packages_update(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    marketplace: MarketplaceManager,
) -> None:
    """Install the version on offer now."""
    updates = marketplace.package_updates
    if msg["key"] not in updates.records:
        _not_found(connection, msg["id"])
        return
    await updates.async_install(msg["key"])
    connection.send_result(msg["id"], _describe(updates.records[msg["key"]]))


def _check_warning(
    marketplace: MarketplaceManager,
    connection: websocket_api.ActiveConnection,
    msg_id: int,
) -> bool:
    if marketplace.warning_accepted(connection.user.id):
        return True
    code = "package_link_warning_required"
    send_translated_error(connection, msg_id, code, code)
    return False


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "marketplace/packages/resolve",
        probatio.Required("url"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@marketplace_command()
async def marketplace_packages_resolve(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    marketplace: MarketplaceManager,
) -> None:
    """Show the integration packages offered by a repository."""
    if not _check_warning(marketplace, connection, msg["id"]):
        return
    try:
        packages = await async_resolve(marketplace, repository_from_link(msg["url"]))
    except UploadError as error:
        send_translated_error(
            connection, msg["id"], error.key, error.key, error.placeholders
        )
        return
    connection.send_result(
        msg["id"], {"packages": [offer.preview() for offer in packages.values()]}
    )


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "marketplace/packages/install_link",
        probatio.Required("url"): str,
        probatio.Required("kind"): "integration",
        probatio.Required("name"): str,
        probatio.Required("version"): str,
        probatio.Required("sha256"): str,
        probatio.Required("confirmed"): bool,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@marketplace_command()
async def marketplace_packages_install_link(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    marketplace: MarketplaceManager,
) -> None:
    """Recheck the selected offer before installing the exact reviewed bytes."""
    if not _check_warning(marketplace, connection, msg["id"]):
        return
    try:
        offer = await _confirmed_offer(marketplace, msg)
        result = await marketplace.package_updates.async_install_link(offer)
    except UploadError as error:
        send_translated_error(
            connection, msg["id"], error.key, error.key, error.placeholders
        )
        return
    except ClientError, OSError, TimeoutError, ValueError, zipfile.BadZipFile:
        code = "package_link_install_failed"
        send_translated_error(connection, msg["id"], code, code)
        return
    connection.send_result(msg["id"], result)


async def _confirmed_offer(
    marketplace: MarketplaceManager, msg: dict[str, Any]
) -> GitHubPackage:
    if msg["confirmed"] is not True:
        raise UploadError("package_link_confirmation_required")
    packages = await async_resolve(marketplace, repository_from_link(msg["url"]))
    offer = packages.get(msg["name"])
    if (
        offer is None
        or offer.version != msg["version"]
        or offer.sha256 != msg["sha256"]
    ):
        raise UploadError("package_link_mismatch")
    return offer

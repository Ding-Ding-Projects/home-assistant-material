"""WebSocket commands for the registry manager: accounts, repositories, making and deleting them.

Every command is for administrators only. No command carries or returns a password or a
token: signing in only happens in the config flow, and the token stays in the entry.
"""

from typing import Any, Final

import probatio

from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .client import valid_repository
from .const import (
    CONF_ADDRESS,
    CONF_BACKUPS_REPOSITORY,
    CONF_CAMERA_REPOSITORIES,
    CONF_REGISTRY,
    CONF_REPOSITORY,
    CONF_TOKEN,
    CONF_USERNAME,
    DOMAIN,
    RegistryKind,
)
from .errors import Reason, RegistryError, RegistryStorageError
from .hub import (
    DESCRIPTION_MAX,
    HubClient,
    RepositoryInfo,
    hub_for,
    token_page,
    valid_account,
    valid_name_part,
)
from .store import RegistryStore

PREFIX: Final = f"{DOMAIN}/manager"
PURPOSES: Final = ("backups", "camera")


@callback
def async_register_websocket(hass: HomeAssistant) -> None:
    """Register the manager's commands."""
    for command in MANAGER_COMMANDS:
        websocket_api.async_register_command(hass, command)


def _entry(hass: HomeAssistant, entry_id: str) -> ConfigEntry:
    entry = hass.config_entries.async_get_entry(entry_id)
    if entry is None or entry.domain != DOMAIN:
        raise RegistryError(Reason.NOT_FOUND)
    return entry


def _store(entry: ConfigEntry) -> RegistryStore | None:
    if entry.state is not ConfigEntryState.LOADED:
        return None
    data = getattr(entry, "runtime_data", None)
    return data.store if data is not None else None


def _hub(hass: HomeAssistant, entry: ConfigEntry) -> HubClient:
    return hub_for(
        entry.data[CONF_REGISTRY],
        async_get_clientsession(hass),
        entry.data[CONF_USERNAME],
        entry.data[CONF_TOKEN],
    )


def _uses(entry: ConfigEntry) -> dict[str, list[dict[str, str]]]:
    """Which repository holds what, from the entry itself (works while it is not loaded)."""
    uses: dict[str, list[dict[str, str]]] = {}
    uses.setdefault(entry.data[CONF_REPOSITORY], []).append({"purpose": "default"})
    if backups := entry.options.get(CONF_BACKUPS_REPOSITORY):
        uses.setdefault(backups, []).append({"purpose": "backups"})
    for camera, repository in sorted(
        entry.options.get(CONF_CAMERA_REPOSITORIES, {}).items()
    ):
        uses.setdefault(repository, []).append({"purpose": "camera", "camera": camera})
    return uses


def _place(hass: HomeAssistant, entry: ConfigEntry) -> dict[str, Any]:
    kind = RegistryKind(entry.data[CONF_REGISTRY])
    hub = _hub(hass, entry)
    return {
        "entry_id": entry.entry_id,
        "title": entry.title,
        "registry": kind.value,
        # Only a registry of the owner's own has an address worth showing.
        "address": entry.data.get(CONF_ADDRESS) if kind is RegistryKind.OTHER else None,
        "username": entry.data[CONF_USERNAME],
        "state": entry.state.value,
        "loaded": _store(entry) is not None,
        "default_repository": entry.data[CONF_REPOSITORY],
        "backups_repository": entry.options.get(CONF_BACKUPS_REPOSITORY) or None,
        "camera_repositories": dict(entry.options.get(CONF_CAMERA_REPOSITORIES, {})),
        "capabilities": hub.capabilities.as_dict(),
        "token_page": token_page(kind),
    }


def _row(
    hub: HubClient, info: RepositoryInfo, uses: dict[str, list[dict[str, str]]]
) -> dict[str, Any]:
    row = info.as_dict()
    row["uses"] = uses.get(info.name, [])
    row["settings_url"] = hub.settings_url(info.name)
    if row["web_url"] is None:
        row["web_url"] = hub.web_url(info.name)
    return row


def _fail(
    connection: websocket_api.ActiveConnection, msg_id: int, err: RegistryStorageError
) -> None:
    connection.send_error(msg_id, str(err.reason), str(err.reason))


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): f"{PREFIX}/overview"})
@callback
def ws_overview(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Every signed-in account and what each registry lets the manager do. Nothing is sent."""
    connection.send_result(
        msg["id"],
        {
            "places": [
                _place(hass, entry)
                for entry in hass.config_entries.async_entries(DOMAIN)
            ],
            "registries": {
                kind.value: {
                    "capabilities": hub_for(
                        kind, async_get_clientsession(hass)
                    ).capabilities.as_dict(),
                    "token_page": token_page(kind),
                }
                for kind in RegistryKind
            },
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{PREFIX}/lookup",
        probatio.Required("registry"): probatio.In(
            [kind.value for kind in RegistryKind]
        ),
        probatio.Required("username"): str,
    }
)
@websocket_api.async_response
async def ws_lookup(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Look an account name up on the registry's public pages, without signing in."""
    name = msg["username"].strip()
    if not valid_account(name):
        connection.send_error(msg["id"], str(Reason.INVALID_REQUEST), "invalid_name")
        return
    try:
        found = await hub_for(
            msg["registry"], async_get_clientsession(hass)
        ).async_lookup_account(name)
    except RegistryStorageError as err:
        _fail(connection, msg["id"], err)
        return
    connection.send_result(
        msg["id"],
        {
            "found": found.found,
            "kind": found.kind,
            "display_name": found.display_name,
            "joined": found.joined,
            "web_url": found.web_url,
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{PREFIX}/repositories",
        probatio.Required("entry_id"): str,
    }
)
@websocket_api.async_response
async def ws_repositories(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """The account's repositories, with the ones used here marked."""
    try:
        entry = _entry(hass, msg["entry_id"])
    except RegistryStorageError as err:
        _fail(connection, msg["id"], err)
        return
    hub = _hub(hass, entry)
    uses = _uses(entry)
    listed = True
    reason: str | None = None
    found: dict[str, RepositoryInfo] = {}
    if hub.capabilities.list_repositories:
        try:
            for info in await hub.async_list():
                found[info.name] = info
        except RegistryStorageError as err:
            listed = False
            reason = str(err.reason)
    else:
        listed = False
        reason = str(Reason.NOT_SUPPORTED)
    # A repository in use is always shown, even when the registry can't list.
    for name in uses:
        found.setdefault(name, RepositoryInfo(name=name, private=None))
    rows = [_row(hub, info, uses) for info in found.values()]
    rows.sort(key=lambda row: (not row["uses"], row["name"]))
    connection.send_result(
        msg["id"], {"repositories": rows, "listed": listed, "reason": reason}
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{PREFIX}/repository",
        probatio.Required("entry_id"): str,
        probatio.Required("repository"): str,
    }
)
@websocket_api.async_response
async def ws_repository(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """One repository's lock, tag count and, when it is used here, what it holds."""
    repository = msg["repository"]
    try:
        entry = _entry(hass, msg["entry_id"])
        if not valid_repository(repository):
            raise RegistryError(Reason.INVALID_REPOSITORY)
        store = _store(entry)
        if store is None:
            raise RegistryError(Reason.NOT_READY)
        lock = await store.async_lock_state(repository)
        tags = await store.client.async_list_tags(repository)
        public: bool | None = None
        try:
            public = await store.client.async_is_public(repository)
        except RegistryStorageError:
            public = None
        objects: int | None = None
        stored_bytes: int | None = None
        if repository in _uses(entry) and lock == "ours":
            items = await store.async_list(repository)
            objects = len(items)
            stored_bytes = sum(item.stored_size for item in items)
    except RegistryStorageError as err:
        _fail(connection, msg["id"], err)
        return
    connection.send_result(
        msg["id"],
        {
            "repository": repository,
            "lock": lock,
            "tags": len(tags),
            "public": public,
            "objects": objects,
            "stored_bytes": stored_bytes,
            "uses": _uses(entry).get(repository, []),
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{PREFIX}/create",
        probatio.Required("entry_id"): str,
        probatio.Required("name"): str,
        probatio.Optional("private", default=True): bool,
        probatio.Optional("description", default=""): probatio.All(
            str, probatio.Length(max=DESCRIPTION_MAX)
        ),
    }
)
@websocket_api.async_response
async def ws_create(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Make a repository in the signed-in account and put this place's lock in it."""
    name = msg["name"].strip().lower()
    try:
        entry = _entry(hass, msg["entry_id"])
        store = _store(entry)
        if store is None:
            raise RegistryError(Reason.NOT_READY)
        hub = _hub(hass, entry)
        if not valid_name_part(name):
            raise RegistryError(Reason.INVALID_REPOSITORY)
        repository = f"{hub.namespace}/{name}"
        if not valid_repository(repository):
            raise RegistryError(Reason.INVALID_REPOSITORY)
        if await store.async_lock_state(repository) != "none" or (
            await store.client.async_list_tags(repository)
        ):
            connection.send_error(msg["id"], "already_exists", "already_exists")
            return
        info = await hub.async_create(
            name, private=msg["private"], description=msg["description"] or None
        )
        # The lock is the first upload. On GitHub and other registries this upload is
        # what makes the repository.
        await store.async_ensure_lock(repository)
    except RegistryStorageError as err:
        _fail(connection, msg["id"], err)
        return
    made_by = "registry" if info is not None else "upload"
    info = info or RepositoryInfo(
        name=repository,
        private=hub.capabilities.new_repositories_private,
        description=None,
    )
    connection.send_result(
        msg["id"], {"repository": _row(hub, info, _uses(entry)), "made_by": made_by}
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{PREFIX}/visibility",
        probatio.Required("entry_id"): str,
        probatio.Required("repository"): str,
        probatio.Required("private"): bool,
    }
)
@websocket_api.async_response
async def ws_visibility(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Change who can read a repository, where the registry allows it from here."""
    try:
        entry = _entry(hass, msg["entry_id"])
        await _hub(hass, entry).async_set_private(msg["repository"], msg["private"])
    except RegistryStorageError as err:
        _fail(connection, msg["id"], err)
        return
    connection.send_result(msg["id"], {"private": msg["private"]})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{PREFIX}/describe",
        probatio.Required("entry_id"): str,
        probatio.Required("repository"): str,
        probatio.Required("description"): probatio.All(
            str, probatio.Length(max=DESCRIPTION_MAX)
        ),
    }
)
@websocket_api.async_response
async def ws_describe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Change a repository's short description."""
    try:
        entry = _entry(hass, msg["entry_id"])
        await _hub(hass, entry).async_set_description(
            msg["repository"], msg["description"].strip()
        )
    except RegistryStorageError as err:
        _fail(connection, msg["id"], err)
        return
    connection.send_result(msg["id"], {"description": msg["description"].strip()})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{PREFIX}/delete",
        probatio.Required("entry_id"): str,
        probatio.Required("repository"): str,
        probatio.Required("confirm"): str,
    }
)
@websocket_api.async_response
async def ws_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Delete a whole repository. One that holds anything for this place is refused."""
    repository = msg["repository"]
    if msg["confirm"].strip().lower() != repository:
        connection.send_error(
            msg["id"], "confirmation_required", "confirmation_required"
        )
        return
    try:
        entry = _entry(hass, msg["entry_id"])
        if repository in _uses(entry):
            raise RegistryError(Reason.IN_USE)
        await _hub(hass, entry).async_delete(repository)
    except RegistryStorageError as err:
        _fail(connection, msg["id"], err)
        return
    connection.send_result(msg["id"], {"deleted": repository})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{PREFIX}/assign",
        probatio.Required("entry_id"): str,
        probatio.Required("purpose"): probatio.In(PURPOSES),
        probatio.Optional("camera"): str,
        # None sends it back to the default repository.
        probatio.Required("repository"): probatio.Any(None, str),
    }
)
@websocket_api.async_response
async def ws_assign(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Give the backups, or one camera, a repository of their own (or send it back)."""
    repository = (msg["repository"] or "").strip().lower() or None
    try:
        entry = _entry(hass, msg["entry_id"])
        store = _store(entry)
        if store is None:
            raise RegistryError(Reason.NOT_READY)
        if repository is not None:
            if not valid_repository(repository):
                raise RegistryError(Reason.INVALID_REPOSITORY)
            # Refuse a repository locked with another password before anything is saved.
            if await store.async_lock_state(repository) in ("other", "foreign"):
                raise RegistryError(Reason.NOT_LOCKED)
            await store.async_ensure_lock(repository)
        cameras = dict(entry.options.get(CONF_CAMERA_REPOSITORIES, {}))
        backups = entry.options.get(CONF_BACKUPS_REPOSITORY) or None
        if msg["purpose"] == "backups":
            backups = repository
        else:
            camera = msg.get("camera", "")
            if not camera.startswith("camera."):
                raise RegistryError(Reason.INVALID_REQUEST)
            if repository is None:
                cameras.pop(camera, None)
            else:
                cameras[camera] = repository
    except RegistryStorageError as err:
        _fail(connection, msg["id"], err)
        return
    hass.config_entries.async_update_entry(
        entry,
        options={
            **entry.options,
            CONF_CAMERA_REPOSITORIES: cameras,
            CONF_BACKUPS_REPOSITORY: backups,
        },
    )
    connection.send_result(msg["id"], {"uses": _uses(entry)})


MANAGER_COMMANDS: Final = (
    ws_overview,
    ws_lookup,
    ws_repositories,
    ws_repository,
    ws_create,
    ws_visibility,
    ws_describe,
    ws_delete,
    ws_assign,
)

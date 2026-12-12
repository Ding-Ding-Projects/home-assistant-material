"""WebSocket API of the action queue. Every command is admin only."""

from typing import Any

import probatio

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN
from .executors import EXECUTORS
from .manager import ActionQueue, QueueError


@callback
def async_register_commands(hass: HomeAssistant) -> None:
    """Register the commands."""
    for command in (
        ws_list,
        ws_subscribe,
        ws_add,
        ws_cancel,
        ws_cancel_all,
        ws_move,
        ws_retry,
        ws_run_now,
        ws_remove,
    ):
        websocket_api.async_register_command(hass, command)


def _queue(hass: HomeAssistant) -> ActionQueue:
    return hass.data[DOMAIN]


def _snapshot(queue: ActionQueue) -> dict[str, Any]:
    return {
        "items": [item.as_dict() for item in queue.items],
        "kinds": sorted(EXECUTORS),
    }


def _handle(
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    action: Any,
) -> None:
    try:
        result = action()
    except QueueError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "action_queue/list"})
@callback
def ws_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return every item, open and finished."""
    connection.send_result(msg["id"], _snapshot(_queue(hass)))


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "action_queue/subscribe"})
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Send the whole queue now and after every change."""
    queue = _queue(hass)

    @callback
    def _send() -> None:
        connection.send_message(
            websocket_api.event_message(msg["id"], _snapshot(queue))
        )

    connection.subscriptions[msg["id"]] = queue.async_subscribe(_send)
    connection.send_result(msg["id"])
    _send()


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "action_queue/add",
        probatio.Required("kind"): str,
        probatio.Optional("params", default={}): dict,
        probatio.Required("title"): str,
        probatio.Optional("secret"): str,
    }
)
@callback
def ws_add(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Queue an action."""
    _handle(
        connection,
        msg,
        lambda: (
            _queue(hass)
            .async_add(
                kind=msg["kind"],
                params=msg["params"],
                title=msg["title"],
                secret=msg.get("secret"),
                user_id=connection.user.id if connection.user else None,
            )
            .as_dict()
        ),
    )


def _item_command(name: str, extra: dict[Any, Any] | None = None) -> dict[Any, Any]:
    return {
        probatio.Required("type"): f"action_queue/{name}",
        probatio.Required("item_id"): str,
        **(extra or {}),
    }


@websocket_api.require_admin
@websocket_api.websocket_command(_item_command("cancel"))
@callback
def ws_cancel(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Cancel a waiting item."""
    _handle(connection, msg, lambda: _queue(hass).async_cancel(msg["item_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "action_queue/cancel_all"})
@callback
def ws_cancel_all(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Cancel every waiting item."""
    _handle(connection, msg, lambda: {"cancelled": _queue(hass).async_cancel_all()})


@websocket_api.require_admin
@websocket_api.websocket_command(
    _item_command("move", {probatio.Required("direction"): probatio.In(["up", "down"])})
)
@callback
def ws_move(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Move a waiting item up or down in its lane."""
    _handle(
        connection,
        msg,
        lambda: _queue(hass).async_move(msg["item_id"], msg["direction"]),
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    _item_command("retry", {probatio.Optional("secret"): str})
)
@callback
def ws_retry(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Put a paused item back in line."""
    _handle(
        connection,
        msg,
        lambda: _queue(hass).async_retry(msg["item_id"], msg.get("secret")),
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    _item_command("run_now", {probatio.Optional("secret"): str})
)
@callback
def ws_run_now(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Run a paused item now."""
    _handle(
        connection,
        msg,
        lambda: _queue(hass).async_run_now(msg["item_id"], msg.get("secret")),
    )


@websocket_api.require_admin
@websocket_api.websocket_command(_item_command("remove"))
@callback
def ws_remove(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Remove a finished item from the history."""
    _handle(connection, msg, lambda: _queue(hass).async_remove(msg["item_id"]))

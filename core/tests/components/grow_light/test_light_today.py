"""Tests for the Light today total and the recent changes of a grow light."""

from datetime import timedelta

from freezegun.api import FrozenDateTimeFactory
from pytest_homeassistant.common import async_mock_service

from homeassistant.const import STATE_OFF, STATE_ON
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_component import async_update_entity
from homeassistant.util import dt as dt_util

from .test_init import DOOR, PLUG, STATUS, _local, _setup

LIGHT_TODAY = "sensor.basil_shelf_light_today"


async def test_light_today_counts_plug_on_time(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """Light today adds up the time the plug is on and skips a door pause."""
    freezer.move_to(_local(10))
    async_mock_service(hass, "homeassistant", "turn_on")
    async_mock_service(hass, "homeassistant", "turn_off")
    await _setup(hass, STATE_ON)

    state = hass.states.get(LIGHT_TODAY)
    assert float(state.state) == 0
    assert state.attributes["on_hours"] == 14
    assert dt_util.parse_datetime(state.attributes["window_start"]) == _local(6)

    # One hour on, then the door opens and the plug goes off for 30 minutes.
    freezer.tick(timedelta(hours=1))
    hass.states.async_set(DOOR, STATE_ON)
    hass.states.async_set(PLUG, STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=30))
    hass.states.async_set(DOOR, STATE_OFF)
    hass.states.async_set(PLUG, STATE_ON)
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=10))

    await async_update_entity(hass, LIGHT_TODAY)
    assert float(hass.states.get(LIGHT_TODAY).state) == 70


async def test_light_today_starts_again_each_window(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """When the next on hours start, the count begins again from their start."""
    freezer.move_to(_local(10))
    async_mock_service(hass, "homeassistant", "turn_on")
    async_mock_service(hass, "homeassistant", "turn_off")
    await _setup(hass, STATE_ON)

    freezer.move_to(_local(6) + timedelta(days=1, minutes=15))
    await async_update_entity(hass, LIGHT_TODAY)
    state = hass.states.get(LIGHT_TODAY)
    assert float(state.state) == 15
    assert dt_util.parse_datetime(state.attributes["window_start"]) == _local(
        6
    ) + timedelta(days=1)


async def test_recent_changes_name_the_cause(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory
) -> None:
    """Each status change is kept with what caused it, newest first."""
    freezer.move_to(_local(10))
    async_mock_service(hass, "homeassistant", "turn_on")
    async_mock_service(hass, "homeassistant", "turn_off")
    hass.states.async_set(DOOR, STATE_OFF, {"friendly_name": "Tent door"})
    await _setup(hass, STATE_ON)
    assert hass.states.get(STATUS).attributes["recent_changes"] == []

    freezer.tick(timedelta(minutes=5))
    hass.states.async_set(DOOR, STATE_ON, {"friendly_name": "Tent door"})
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=5))
    hass.states.async_set(DOOR, STATE_OFF, {"friendly_name": "Tent door"})
    await hass.async_block_till_done()

    changes = hass.states.get(STATUS).attributes["recent_changes"]
    assert [change["cause"] for change in changes] == [
        "door_closed",
        "door_opened",
    ]
    assert changes[0]["plug"] == STATE_ON
    assert changes[1]["plug"] == STATE_OFF
    assert changes[1]["door"] == "Tent door"
    assert changes[1]["at"] == (_local(10) + timedelta(minutes=5)).isoformat()

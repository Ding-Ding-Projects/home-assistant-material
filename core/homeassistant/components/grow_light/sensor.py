"""Sensors for the grow light: status, next change, crop stage and watering."""

from datetime import datetime
from typing import Any, override

from homeassistant.components.sensor import (
    RestoreSensor,
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.const import UnitOfEnergy, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.util import dt as dt_util

from . import GrowLightConfigEntry
from .const import STATUSES
from .entity import GrowLightEntity
from .photos import photo_url
from .plants import STAGES


async def async_setup_entry(
    hass: HomeAssistant,
    entry: GrowLightConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the sensors; the stage sensor only when a crop was picked."""
    entities: list[SensorEntity] = [
        GrowLightStatusSensor(entry),
        GrowLightNextChangeSensor(entry),
        GrowLightNextWateringSensor(entry),
        GrowLightLastWateredSensor(entry),
        GrowLightLightTodaySensor(entry),
    ]
    controller = entry.runtime_data
    if controller.plant is not None:
        entities.append(GrowLightStageSensor(entry))
    if controller.settings.resow_days and controller.settings.planted_on is not None:
        entities.append(GrowLightNextSowingSensor(entry))
    if controller.tracks_energy:
        entities.append(GrowLightEnergySensor(entry))
        if controller.settings.price > 0:
            entities.append(GrowLightCostSensor(entry, hass.config.currency))
    async_add_entities(entities)


class GrowLightStatusSensor(GrowLightEntity, SensorEntity, RestoreEntity):
    """On, paused by an open door, outside the on hours, or schedule off."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = STATUSES
    # The list repeats what the recorder already keeps as state changes.
    _unrecorded_attributes = frozenset({"recent_changes"})

    def __init__(self, entry: GrowLightConfigEntry) -> None:
        """Create the sensor."""
        super().__init__(entry, "status")

    @override
    async def async_added_to_hass(self) -> None:
        """Carry the recent changes over a restart."""
        await super().async_added_to_hass()
        if (last := await self.async_get_last_state()) is None:
            return
        changes = last.attributes.get("recent_changes")
        if isinstance(changes, list):
            self.controller.async_restore_recent_changes(
                [
                    change
                    for change in changes
                    if isinstance(change, dict) and isinstance(change.get("at"), str)
                ]
            )

    @property
    @override
    def native_value(self) -> str:
        """Current status."""
        return self.controller.status

    @property
    @override
    def extra_state_attributes(self) -> dict[str, Any]:
        """Doors that are open right now and the latest status changes."""
        return {
            "open_doors": self.controller.open_doors(),
            "recent_changes": list(reversed(self.controller.recent_changes)),
        }


class GrowLightLightTodaySensor(GrowLightEntity, RestoreSensor):
    """How long the plug has given light in the current on hours."""

    _attr_device_class = SensorDeviceClass.DURATION
    _attr_native_unit_of_measurement = UnitOfTime.MINUTES
    _attr_suggested_display_precision = 0
    # The total grows while the plug is on, so it is read again now and then.
    _attr_should_poll = True

    def __init__(self, entry: GrowLightConfigEntry) -> None:
        """Create the sensor."""
        super().__init__(entry, "light_today")

    @override
    async def async_added_to_hass(self) -> None:
        """Carry on from before a restart if the window is the same."""
        await super().async_added_to_hass()
        last = await self.async_get_last_state()
        data = await self.async_get_last_sensor_data()
        if last is None or data is None:
            return
        window = dt_util.parse_datetime(str(last.attributes.get("window_start", "")))
        if window is not None and isinstance(data.native_value, (int, float)):
            self.controller.async_restore_light_today(
                dt_util.as_local(window), float(data.native_value) * 60
            )

    @property
    @override
    def native_value(self) -> float:
        """Minutes of light so far in this window."""
        return round(self.controller.light_today() / 60, 1)

    @property
    @override
    def extra_state_attributes(self) -> dict[str, Any]:
        """The window being counted and its length in hours."""
        now = dt_util.now()
        return {
            "window_start": self.controller.light_window_start(now).isoformat(),
            "on_hours": self.controller.on_hours(now).hours,
        }


class GrowLightNextChangeSensor(GrowLightEntity, SensorEntity):
    """When the on hours next start or end."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, entry: GrowLightConfigEntry) -> None:
        """Create the sensor."""
        super().__init__(entry, "next_change")

    @property
    @override
    def native_value(self) -> datetime | None:
        """Next start or end of the on hours."""
        return self.controller.next_change


class GrowLightStageSensor(GrowLightEntity, SensorEntity):
    """Growth stage of the crop, with its photo and today's light and watering."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = STAGES
    _unrecorded_attributes = frozenset(
        {
            "stages",
            "note",
            "scientific_name",
            "photoperiod",
            "photo_credit",
            "water_note",
        }
    )

    def __init__(self, entry: GrowLightConfigEntry) -> None:
        """Create the sensor."""
        super().__init__(entry, "stage")
        if (plant := self.controller.plant) is not None:
            self._attr_entity_picture = photo_url(plant.id)

    @property
    @override
    def native_value(self) -> str | None:
        """Current stage."""
        if (stage_now := self.controller.stage_now()) is None:
            return None
        return stage_now.stage.key

    @property
    @override
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The crop, how far into the stage it is, and the stage's light and water."""
        plant = self.controller.plant
        if plant is None or (stage_now := self.controller.stage_now()) is None:
            return None
        stage = stage_now.stage
        return {
            "plant": plant.name,
            "scientific_name": plant.scientific,
            "photoperiod": plant.photoperiod,
            "note": plant.note,
            "day_in_stage": stage_now.day_in_stage,
            "stage_days": stage.days,
            "days_since_planting": stage_now.days_since_planting,
            "total_days": plant.total_days,
            "light_hours": stage.light_hours,
            "water_every_days": stage.water_every_days,
            "water_note": stage.water_note,
            "stages": [
                {
                    "stage": item.key,
                    "days": item.days,
                    "light_hours": item.light_hours,
                    "water_every_days": item.water_every_days,
                }
                for item in plant.stages
            ],
            "photo_credit": f"{plant.photo_author}, {plant.photo_license}",
        }


class GrowLightNextWateringSensor(GrowLightEntity, SensorEntity):
    """When the crop is next due for water; empty without a watering schedule."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, entry: GrowLightConfigEntry) -> None:
        """Create the sensor."""
        super().__init__(entry, "next_watering")

    @property
    @override
    def native_value(self) -> datetime | None:
        """Next watering."""
        return self.controller.next_watering

    @property
    @override
    def extra_state_attributes(self) -> dict[str, Any]:
        """Interval and whether a watering run is going now."""
        attributes: dict[str, Any] = {
            "water_every_days": self.controller.water_every_days(),
            "watering": self.controller.watering,
        }
        if self.controller.settings.moisture is not None:
            attributes["soil_moisture"] = self.controller.soil_moisture()
            attributes["dry_below"] = self.controller.settings.dry_below
        return attributes


class GrowLightLastWateredSensor(GrowLightEntity, RestoreSensor):
    """Last watering, by hand or by the watering switch; kept across restarts."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, entry: GrowLightConfigEntry) -> None:
        """Create the sensor."""
        super().__init__(entry, "last_watered")

    @override
    async def async_added_to_hass(self) -> None:
        """Give the controller the last watering from before a restart."""
        await super().async_added_to_hass()
        if (
            self.controller.last_watered is None
            and (data := await self.async_get_last_sensor_data()) is not None
            and isinstance(data.native_value, datetime)
        ):
            self.controller.async_restore_last_watered(data.native_value)

    @property
    @override
    def native_value(self) -> datetime | None:
        """Last watering."""
        return self.controller.last_watered


class GrowLightNextSowingSensor(GrowLightEntity, SensorEntity):
    """When the next batch is due to be sown."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, entry: GrowLightConfigEntry) -> None:
        """Create the sensor."""
        super().__init__(entry, "next_sowing")

    @property
    @override
    def native_value(self) -> datetime | None:
        """Next sowing reminder."""
        return self.controller.next_sowing


class GrowLightEnergySensor(GrowLightEntity, RestoreSensor):
    """Energy the light has used, from its power sensor or its rated watts."""

    _attr_device_class = SensorDeviceClass.ENERGY
    _attr_state_class = SensorStateClass.TOTAL_INCREASING
    _attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR
    _attr_suggested_display_precision = 3
    # The total grows between plug changes, so it is read again now and then.
    _attr_should_poll = True

    def __init__(self, entry: GrowLightConfigEntry) -> None:
        """Create the sensor."""
        super().__init__(entry, "energy")

    @override
    async def async_added_to_hass(self) -> None:
        """Carry on from the total before a restart."""
        await super().async_added_to_hass()
        if (data := await self.async_get_last_sensor_data()) is not None and (
            isinstance(data.native_value, (int, float))
        ):
            self.controller.async_restore_energy(float(data.native_value))

    @property
    @override
    def native_value(self) -> float:
        """Energy so far."""
        return round(self.controller.energy_now(), 4)


class GrowLightCostSensor(GrowLightEntity, SensorEntity):
    """Cost of the light's energy at the set price."""

    _attr_device_class = SensorDeviceClass.MONETARY
    _attr_state_class = SensorStateClass.TOTAL
    _attr_suggested_display_precision = 2
    _attr_should_poll = True

    def __init__(self, entry: GrowLightConfigEntry, currency: str) -> None:
        """Create the sensor."""
        super().__init__(entry, "cost")
        self._attr_native_unit_of_measurement = currency

    @property
    @override
    def native_value(self) -> float:
        """Cost so far."""
        return round(self.controller.cost_now(), 4)

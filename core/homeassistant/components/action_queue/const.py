"""Constants for the action queue."""

from datetime import timedelta
from enum import StrEnum
import logging

DOMAIN = "action_queue"
LOGGER = logging.getLogger(__package__)

STORAGE_KEY = "action_queue"
STORAGE_VERSION = 1

# How often waiting items are checked even when no event arrived.
CHECK_INTERVAL = timedelta(seconds=20)
# Finished items are kept this long, and at most this many, for the history.
HISTORY_AGE = timedelta(hours=24)
HISTORY_LIMIT = 50
# The most items that may wait at once.
MAX_WAITING = 100

NOTIFICATION_PREFIX = "action_queue_"


class ItemState(StrEnum):
    """State of a queued item."""

    WAITING = "waiting"
    RUNNING = "running"
    PAUSED = "paused"
    DONE = "done"
    FAILED = "failed"
    CANCELLED = "cancelled"


class Lane(StrEnum):
    """Items in one lane run one at a time, first in first out."""

    SYSTEM = "system"
    ZWAVE = "zwave"


FINISHED_STATES = (ItemState.DONE, ItemState.FAILED, ItemState.CANCELLED)
OPEN_STATES = (ItemState.WAITING, ItemState.PAUSED)

ERROR_NOT_FOUND = "not_found"
ERROR_INVALID_STATE = "invalid_state"
ERROR_UNKNOWN_KIND = "unknown_kind"
ERROR_INVALID_PARAMS = "invalid_params"
ERROR_FULL = "queue_full"

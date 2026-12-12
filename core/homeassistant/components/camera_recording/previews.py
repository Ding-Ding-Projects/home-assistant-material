"""Small stills of recordings, kept on this system for the recordings browser.

A still is made once from a recording, event clip or event picture and kept beside the
other files of the recording place. A still is made before a recording's local copy is
removed, so a recording kept only at the destination still has its preview and nothing
is fetched to show it. An older recording kept only at the destination that has no still
gets one made when it is first asked for: that one file is fetched, the still is taken
and the fetched copy is removed again.
"""

import asyncio
from pathlib import Path

from homeassistant.util.ulid import ulid

from .const import LOGGER

PREVIEW_FOLDER = ".previews"
PREVIEW_WIDTH = 480
# A still of a local file takes well under a second; this stops a stuck ffmpeg.
MAKE_TIMEOUT = 30
# Where in a video the still is taken from, in seconds. The first frame of a
# segment is often grey while the stream settles, so a moment in is tried first.
SEEKS = (0.5, 0)


def still_name(name: str) -> str:
    """The file name of the still for a recording's file name."""
    return f"{name}.jpg"


def still_command(binary: str, source: Path, target: Path, seek: float) -> list[str]:
    """The ffmpeg command that writes one small JPEG still of a video or picture."""
    command = [binary, "-hide_banner", "-loglevel", "error", "-nostdin", "-y"]
    if seek:
        command += ["-ss", f"{seek:g}"]
    return [
        *command,
        "-i",
        str(source),
        "-frames:v",
        "1",
        "-vf",
        f"scale='min({PREVIEW_WIDTH},iw)':-2",
        "-q:v",
        "5",
        "-f",
        "mjpeg",
        str(target),
    ]


async def async_make_still(binary: str, source: Path, target: Path) -> bool:
    """Write a still of source to target, whole or not at all. Returns whether it did.

    Runs ffmpeg as a separate process. Nothing is left behind when it fails.
    """
    loop = asyncio.get_running_loop()
    await loop.run_in_executor(None, _make_folder, target.parent)
    partial = target.with_name(f".{target.name}.{ulid()}.part")
    try:
        for seek in SEEKS:
            if await _run(still_command(binary, source, partial, seek)):
                if await loop.run_in_executor(None, _non_empty, partial):
                    await loop.run_in_executor(None, partial.replace, target)
                    return True
        return False
    finally:
        await loop.run_in_executor(None, _unlink, partial)


async def _run(command: list[str]) -> bool:
    try:
        process = await asyncio.create_subprocess_exec(
            *command,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE,
        )
    except OSError as err:
        LOGGER.debug("Could not start ffmpeg for a still: %s", err)
        return False
    try:
        _out, err = await asyncio.wait_for(process.communicate(), MAKE_TIMEOUT)
    except TimeoutError:
        process.kill()
        await process.wait()
        LOGGER.debug("ffmpeg took too long to make a still")
        return False
    if process.returncode != 0:
        LOGGER.debug(
            "ffmpeg could not make a still: %s",
            err.decode(errors="replace").strip().splitlines()[-1:] if err else "",
        )
        return False
    return True


def _make_folder(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def _non_empty(path: Path) -> bool:
    try:
        return path.stat().st_size > 0
    except OSError:
        return False


def _unlink(path: Path) -> None:
    path.unlink(missing_ok=True)

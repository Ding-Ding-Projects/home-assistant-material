"""Generate a new local world using a bounded, private vanilla server process."""

import asyncio
from collections.abc import Callable
from contextlib import suppress
from hashlib import file_digest
import json
from pathlib import Path
import re
import shutil
from typing import Any
from zipfile import ZIP_DEFLATED, ZipFile

from .world_custom import materialize, write_pack
from .world_source import verify_source
from .world_regions import batch_saved


async def _write_in_thread(function, *args):
    worker = asyncio.create_task(asyncio.to_thread(function, *args))
    try:
        return await asyncio.shield(worker)
    except asyncio.CancelledError:
        await worker
        raise


def validate(options: dict, catalogue: dict) -> dict:
    """Accept typed values only; nothing supplied by a client becomes a command."""
    result: dict[str, Any] = {}
    for key, minimum, maximum, default in (
        ("width", 1, 128, 100),
        ("depth", 1, 128, 100),
        ("x", -100000, 100000, -50),
        ("z", -100000, 100000, -50),
    ):
        value = options.get(key, default)
        if type(value) is not int or not minimum <= value <= maximum:
            raise ValueError(f"Invalid {key}")
        result[key] = value
    for key, choices, default in (
        ("difficulty", ("peaceful", "easy", "normal", "hard"), "normal"),
        ("gamemode", ("survival", "creative", "adventure", "spectator"), "survival"),
        (
            "preset",
            catalogue["world_preset"],
            "default" if catalogue["legacy"] else "minecraft:normal",
        ),
        ("output", ("folder", "zip"), "zip"),
    ):
        value = options.get(key, default)
        if not isinstance(value, str) or value not in choices:
            raise ValueError(f"Invalid {key}")
        result[key] = value
    for key, default in (("structures", True), ("hardcore", False)):
        value = options.get(key, default)
        if type(value) is not bool:
            raise ValueError(f"Invalid {key}")
        result[key] = value
    seed = options.get("seed", "")
    if not isinstance(seed, str) or not re.fullmatch(r"[A-Za-z0-9 _-]{0,64}", seed):
        raise ValueError(
            "Seed must contain up to 64 letters, numbers, spaces, underscores or hyphens"
        )
    result["custom"] = options.get("custom", {})
    if catalogue["legacy"]:
        if result["custom"]:
            raise ValueError("Custom data packs require Java 1.19 or later")
    else:
        materialize(result, catalogue, result["custom"])
    result["seed"] = seed
    return result


def _prepare(stage: Path, settings: dict, catalogue: dict) -> list[str]:
    if shutil.disk_usage(stage).free < 4 * 1024**3:
        raise ValueError("World generation requires 4 GiB free")
    properties = {
        "server-ip": "127.0.0.1",
        "server-port": 0,
        "online-mode": "true",
        "white-list": "true",
        "enforce-whitelist": "true",
        "enable-rcon": "false",
        "enable-query": "false",
        "enable-status": "false",
        "max-players": 1,
        "level-name": "world",
        "level-seed": settings["seed"],
        "initial-enabled-packs": "vanilla,file/worldbuilder",
        "level-type": "worldbuilder:generated",
        "generate-structures": str(settings["structures"]).lower(),
        "difficulty": settings["difficulty"],
        "gamemode": settings["gamemode"],
        "hardcore": str(settings["hardcore"]).lower(),
        "view-distance": 2,
        "simulation-distance": 3,
        "spawn-protection": 0,
    }
    if catalogue["legacy"]:
        del properties["initial-enabled-packs"]
        properties["level-type"] = settings["preset"]
    (stage / "server.properties").write_text(
        "".join(f"{k}={v}\n" for k, v in properties.items()), encoding="ascii"
    )
    (stage / "eula.txt").write_text("eula=true\n", encoding="ascii")
    return [] if catalogue["legacy"] else write_pack(stage, settings, catalogue)


def _publish(stage: Path, settings: dict, output: Path) -> None:
    world = stage / "world"
    if not (world / "level.dat").is_file():
        raise ValueError("Server did not save level.dat")
    cells = [
        (x * 16, z * 16)
        for x in range(settings["x"], settings["x"] + settings["width"])
        for z in range(settings["z"], settings["z"] + settings["depth"])
    ]
    if not batch_saved(world / "region", cells):
        raise ValueError("Export contains an unfinished or missing requested chunk")

    def digest(path: Path) -> str:
        with path.open("rb") as stream:
            return file_digest(stream, "sha256").hexdigest()

    manifest = {
        path.relative_to(world).as_posix(): digest(path)
        for path in sorted(world.rglob("*"))
        if path.is_file() and path.name != "session.lock"
    }
    manifest_name = "generation-sha256.json"
    (world / manifest_name).write_text(json.dumps(manifest, indent=2), encoding="ascii")
    if output.exists():
        raise ValueError("Export destination already exists")
    if settings["output"] == "folder":
        for name, expected in manifest.items():
            if digest(world / name) != expected:
                raise ValueError("Folder verification failed")
        world.rename(output)
        return
    temp = stage / "result.zip"
    with ZipFile(temp, "x", compression=ZIP_DEFLATED, compresslevel=1) as archive:
        for source in sorted(world.rglob("*")):
            if source.is_file() and source.name != "session.lock":
                archive.write(source, source.relative_to(world))
    with ZipFile(temp) as archive:
        if set(archive.namelist()) != {*manifest, manifest_name}:
            raise ValueError("ZIP inventory mismatch")
        for name, expected in manifest.items():
            with archive.open(name) as stream:
                if file_digest(stream, "sha256").hexdigest() != expected:
                    raise ValueError("ZIP verification failed")
    temp.rename(output)


async def generate(
    jar: Path,
    version: str,
    digest: str,
    catalogue: dict,
    stage: Path,
    output: Path,
    options: dict,
    progress: Callable[[str, int], None],
) -> None:
    java = shutil.which("java")
    if java is None:
        raise ValueError(
            "A compatible Java runtime is required on the Home Assistant host"
        )
    await asyncio.to_thread(verify_source, jar, digest)
    supports_loaded = tuple(map(int, version.split("."))) >= (1, 19, 4)
    settings = validate(options, catalogue)
    probe = await asyncio.create_subprocess_exec(
        java,
        "-version",
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    try:
        async with asyncio.timeout(10):
            version_text, _ = await probe.communicate()
    finally:
        if probe.returncode is None:
            probe.kill()
            await probe.wait()
    match = re.search(rb'version "(?:1\.)?(\d+)', version_text)
    required = catalogue.get("java")
    if not match or not isinstance(required, int) or required < 1:
        raise ValueError(
            "Could not determine the Java runtime version required or installed"
        )
    installed = int(match[1])
    if installed < required:
        raise ValueError(
            f"Java {required} or later is required; Java {installed} is installed"
        )
    commands = await _write_in_thread(_prepare, stage, settings, catalogue)
    mitigation = (
        ["-Dlog4j2.formatMsgNoLookups=true"]
        if tuple(map(int, version.split("."))) < (1, 18, 1)
        else []
    )
    await asyncio.to_thread(verify_source, jar, digest)
    proc = await asyncio.create_subprocess_exec(
        java,
        *mitigation,
        "-Xms256M",
        "-Xmx1024M",
        "-jar",
        str(jar),
        "nogui",
        cwd=stage,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )

    async def send(commands: str) -> None:
        proc.stdin.write((commands + "\n").encode("ascii"))
        await proc.stdin.drain()

    async def until(pattern: str, timeout: float) -> re.Match:
        async with asyncio.timeout(timeout):
            while line := await proc.stdout.readline():
                text = line.decode("utf-8", "replace")
                if any(
                    term in text
                    for term in (
                        "Unknown or incomplete command",
                        "Failed to load datapacks",
                        "Unknown preset",
                        "Failed to parse level-type",
                    )
                ):
                    raise ValueError(
                        "The server did not accept the requested world settings or commands"
                    )
                match = re.search(pattern, text)
                if match:
                    return match
            raise ValueError(
                "Java server exited before completing the requested operation; check the required Java version and available memory"
            )

    try:
        async with asyncio.timeout(3600):
            await until(r"Done \(", 180)
            if commands:
                await send("\n".join(commands))
            await send("scoreboard objectives add wg_ready dummy")
            count = 0
            for x in range(settings["x"], settings["x"] + settings["width"], 8):
                for z in range(settings["z"], settings["z"] + settings["depth"], 8):
                    if (
                        await asyncio.to_thread(shutil.disk_usage, stage)
                    ).free < 1024**3:
                        raise ValueError("Less than 1 GiB free during generation")
                    end_x = min(x + 8, settings["x"] + settings["width"])
                    end_z = min(z + 8, settings["z"] + settings["depth"])
                    cells = [
                        (i * 16, j * 16)
                        for i in range(x, end_x)
                        for j in range(z, end_z)
                    ]
                    await send(
                        f"forceload add {x*16} {z*16} {(end_x-1)*16} {(end_z-1)*16}"
                    )
                    commands = ["scoreboard players set batch wg_ready 0"]
                    commands.extend(
                        f"execute if loaded {i} 64 {j} run scoreboard players add batch wg_ready 1"
                        for i, j in cells
                    )
                    commands.append("scoreboard players get batch wg_ready")
                    async with asyncio.timeout(180):
                        while True:
                            if not supports_loaded:
                                await send("save-all flush")
                                await until(r"Saved the game", 120)
                                if await asyncio.to_thread(
                                    batch_saved, stage / "world" / "region", cells
                                ):
                                    break
                                await asyncio.sleep(2)
                                continue
                            await send("\n".join(commands))
                            matched = await until(r"batch has (\d+) \[wg_ready\]", 45)
                            if int(matched[1]) == len(cells):
                                break
                            await asyncio.sleep(1)
                    await send("forceload remove all")
                    count += len(cells)
                    progress("generating", count)
            progress("saving", count)
            await send("save-all flush")
            await until(r"Saved the game", 180)
            await send("stop")
            await until(r"Stopping server", 30)
            while await proc.stdout.read(64 * 1024):
                pass
            if await proc.wait():
                raise ValueError("Server exited with an error while saving")
    finally:
        if proc.returncode is None:
            with suppress(ProcessLookupError):
                proc.kill()
            while await proc.stdout.read(64 * 1024):
                pass
            await proc.wait()
    await _write_in_thread(_publish, stage, settings, output)

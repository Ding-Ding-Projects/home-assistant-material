"""Administrator-only world generation and bounded result reads."""

import asyncio
from base64 import b64encode
from contextlib import suppress
from hashlib import sha256
import logging
import json
from pathlib import Path
import re
import shutil
from uuid import uuid4
from zipfile import BadZipFile

import aiohttp
import probatio

from homeassistant.components import websocket_api
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN, MOJANG_MANIFEST_URL
from .versions import _fetch_json, VersionError
from .world_custom import load_reports
from .world_job import generate, validate
from .world_source import fetch_source, read_catalogue

_LOGGER = logging.getLogger(__name__)
CHUNK = 256 * 1024


def _ensure_workspace(path: Path) -> None:
    if path.is_symlink():
        raise ValueError("The export workspace cannot be a symbolic link")
    marker = path / ".worldbuilder-v1"
    try:
        path.mkdir(mode=0o700)
    except FileExistsError:
        if (
            marker.is_symlink()
            or not marker.is_file()
            or marker.read_bytes() != b"worldbuilder-1"
        ):
            raise ValueError(
                "The export directory already exists and is not owned by the generator"
            )
    else:
        with marker.open("xb") as stream:
            stream.write(b"worldbuilder-1")


class WorldWorkspace:
    """Own a single running generator and immutable outputs under the config directory."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.root = Path(hass.config.path("minecraft_world_exports"))
        self.lock = asyncio.Lock()
        self.task: asyncio.Task | None = None
        self.current: dict = {}
        self.source: tuple | None = None
        self.files: list[dict] = []

    async def run(self, action: str, data: dict, owner: str) -> dict:
        if action == "versions":
            manifest = await _fetch_json(self.hass, MOJANG_MANIFEST_URL)
            return {
                "versions": [
                    v["id"] for v in manifest["versions"] if v["type"] == "release"
                ]
            }
        if action == "status":
            return self.current if self.current.get("owner") == owner else {}
        if action == "source":
            if self.lock.locked() or self.task and not self.task.done():
                raise ValueError("Another world operation is active")
            async with self.lock:
                version = data.get("version")
                if not isinstance(version, str) or not re.fullmatch(
                    r"\d{1,3}\.\d{1,3}(?:\.\d{1,3})?", version
                ):
                    raise ValueError("Invalid release")
                if tuple(map(int, version.split("."))) < (1, 13, 1):
                    raise ValueError(
                        "This release has no vanilla forceload command; it can only export properties"
                    )
                if tuple(map(int, version.split("."))) < (1, 17):
                    raise ValueError(
                        "This release requires a separate vendor logging configuration before startup; basic properties export is available"
                    )
                await asyncio.to_thread(_ensure_workspace, self.root)
                path = self.root / "official-server.jar"
                if self.source is None or self.source[0] != version:
                    raw, java = await fetch_source(self.hass, version)
                    digest = sha256(raw).hexdigest()
                    tmp = self.root / f"source-{uuid4().hex}.tmp"
                    try:
                        await asyncio.to_thread(tmp.write_bytes, raw)
                        catalogue = await asyncio.to_thread(
                            read_catalogue, tmp, version, digest, java
                        )
                        if not catalogue["world_preset"]:
                            raise ValueError(
                                "This release contains no supported vanilla world presets"
                            )
                        try:
                            if not catalogue["legacy"]:
                                await load_reports(tmp, catalogue, digest)
                        except (OSError, KeyError, ValueError, TimeoutError):
                            catalogue["report_error"] = (
                                "Version reports unavailable; block and game-rule controls are disabled"
                            )
                        await asyncio.to_thread(tmp.replace, path)
                    finally:
                        await asyncio.to_thread(tmp.unlink, missing_ok=True)
                    self.source = (version, digest, catalogue)
                version, digest, catalogue = self.source
                return {
                    "version": version,
                    "sha256": digest,
                    "java": catalogue["java"],
                    "presets": sorted(catalogue["world_preset"]),
                    "legacy": catalogue["legacy"],
                    "generators": (
                        {}
                        if catalogue["legacy"]
                        else {
                            k: p["dimensions"]["minecraft:overworld"]["generator"][
                                "type"
                            ]
                            for k, p in catalogue["world_preset"].items()
                        }
                    ),
                    "dimensionChoices": {
                        key: sorted(
                            {
                                d[key]
                                for d in catalogue["dimension_type"].values()
                                if isinstance(d.get(key), str)
                            }
                        )
                        for key in ("effects", "infiniburn")
                    },
                    "dimensionFields": sorted(
                        {key for d in catalogue["dimension_type"].values() for key in d}
                    ),
                    "dimensions": (
                        {}
                        if catalogue["legacy"]
                        else {
                            k: catalogue["dimension_type"].get(
                                p["dimensions"]["minecraft:overworld"].get("type"), {}
                            )
                            for k, p in catalogue["world_preset"].items()
                            if isinstance(
                                p["dimensions"]["minecraft:overworld"].get("type"), str
                            )
                        }
                    ),
                    "biomes": sorted(catalogue["biome"]),
                    "blocks": catalogue.get("blocks", []),
                    "starters": sorted(catalogue["flat_level_generator_preset"]),
                    "structures": sorted(catalogue["structure_set"]),
                    "rules": catalogue.get("rules", {}),
                    "reports": catalogue.get("report_error", ""),
                }
        if action == "start":
            if data.get("eula") is not True:
                raise ValueError("Accept the Minecraft EULA to run the official server")
            if self.lock.locked() or self.task and not self.task.done():
                raise ValueError("Another world operation is active")
            if self.source is None or data.get("version") != self.source[0]:
                raise ValueError("Load this release again before generating")
            version, digest, catalogue = self.source
            options = validate(data, catalogue)
            self.files = []
            job = uuid4().hex
            self.current = {
                "id": job,
                "owner": owner,
                "phase": "starting",
                "completed": 0,
                "total": options["width"] * options["depth"],
                "output": options["output"],
            }
            self.task = self.hass.async_create_background_task(
                self._generate(job, version, digest, catalogue, options),
                f"Generate Minecraft world {job}",
            )
            return self.current
        if self.current.get("owner") != owner or data.get("id") != self.current.get(
            "id"
        ):
            raise ValueError("Unknown generation job")
        if action == "cancel":
            if self.task and not self.task.done() and self.current["phase"] != "saving":
                self.task.cancel()
                self.current.update(phase="cancelling")
                await asyncio.gather(self.task, return_exceptions=True)
                self.current.update(phase="cancelled")
            return self.current
        if (
            action == "files"
            and self.current["phase"] == "complete"
            and self.current["output"] == "folder"
        ):
            return {"files": self.files}
        if action == "download" and self.current["phase"] == "complete":
            path = self.root / self.current["file"]
            size = self.current["bytes"]
            if self.current["output"] == "folder":
                index = data.get("index")
                if type(index) is not int or not 0 <= index < len(self.files):
                    raise ValueError("Invalid export file")
                entry = self.files[index]
                path = path / entry["name"]
                size = entry["size"]
            offset = data.get("offset")
            if type(offset) is not int or not 0 <= offset < size:
                raise ValueError("Invalid archive offset")

            def read_piece() -> str:
                if (
                    path.resolve() != path
                    or not path.is_file()
                    or path.stat().st_size != size
                ):
                    raise ValueError("The host export changed after verification")
                with path.open("rb") as stream:
                    stream.seek(offset)
                    return b64encode(stream.read(CHUNK)).decode("ascii")

            return {"data": await asyncio.to_thread(read_piece)}
        raise ValueError("Operation unavailable")

    async def _generate(
        self, job: str, version: str, digest: str, catalogue: dict, options: dict
    ) -> None:
        stage = self.root / f"stage-{job}"
        output = self.root / (job + (".zip" if options["output"] == "zip" else ""))

        def progress(phase: str, count: int) -> None:
            self.current.update(phase=phase, completed=count)

        stage_owned = False
        try:
            await asyncio.to_thread(stage.mkdir, mode=0o700)
            stage_owned = True
            await generate(
                self.root / "official-server.jar",
                version,
                digest,
                catalogue,
                stage,
                output,
                options,
                progress,
            )
            size = (await asyncio.to_thread(output.stat)).st_size
            if options["output"] == "folder":

                def files() -> list[dict]:
                    manifest_file = output / "generation-sha256.json"
                    raw = manifest_file.read_bytes()
                    manifest = json.loads(raw)
                    manifest[manifest_file.name] = sha256(raw).hexdigest()
                    return [
                        {
                            "name": name,
                            "size": (output / name).stat().st_size,
                            "sha256": digest,
                        }
                        for name, digest in sorted(manifest.items())
                    ]

                self.files = await asyncio.to_thread(files)
                size = sum(f["size"] for f in self.files)
            self.current.update(phase="complete", file=output.name, bytes=size)
        except asyncio.CancelledError:
            self.current.update(phase="cancelled")
            raise
        except Exception as err:
            self.current.update(
                phase="failed",
                message=str(err) if isinstance(err, ValueError) else type(err).__name__,
            )
            _LOGGER.warning(
                "Minecraft world generation stopped: %s", type(err).__name__
            )
        finally:
            if stage_owned and self.current["phase"] in ("complete", "cancelled"):
                await asyncio.to_thread(shutil.rmtree, stage, True)
            elif stage_owned:
                self.current["staging"] = stage.name


@callback
def register_world_commands(hass: HomeAssistant) -> None:
    workspace = WorldWorkspace(hass)

    async def stop(_event):
        if workspace.task and not workspace.task.done():
            workspace.task.cancel()
            with suppress(asyncio.CancelledError):
                await workspace.task

    hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, stop)

    @websocket_api.websocket_command(
        {
            probatio.Required("type"): f"{DOMAIN}/world",
            probatio.Required("action"): probatio.In(
                ("versions", "source", "start", "status", "cancel", "download", "files")
            ),
            probatio.Optional("data", default=dict): dict,
        }
    )
    @websocket_api.require_admin
    @websocket_api.async_response
    async def handle(_hass, connection, msg):
        try:
            response = await workspace.run(
                msg["action"], msg["data"], connection.user.id
            )
        except (
            ValueError,
            VersionError,
            TimeoutError,
            OSError,
            BadZipFile,
            KeyError,
            TypeError,
            aiohttp.ClientError,
        ) as err:
            message = (
                str(err)
                if isinstance(err, (ValueError, VersionError))
                else "Release data or host storage unavailable: " + type(err).__name__
            )
            connection.send_error(msg["id"], "world_generation", message)
            return
        connection.send_result(
            msg["id"], {k: v for k, v in response.items() if k != "owner"}
        )

    websocket_api.async_register_command(hass, handle)

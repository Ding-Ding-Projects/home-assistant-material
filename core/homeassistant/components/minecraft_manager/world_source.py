"""Resolve the supported world generator from Mojang's official release catalogue."""

from hashlib import sha1, sha256
from io import BytesIO
import json
from pathlib import Path
import re
from zipfile import ZipFile

import aiohttp

from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import MOJANG_MANIFEST_URL
from .versions import _fetch_json

VERSION = "1.21.4"
SERVER_DIGEST = "1066970b09e9c671844572291c4a871cc1ac2b85838bf7004fa0e778e10f1358"
MAX_JAR = 96 * 1024 * 1024


async def _download(hass: HomeAssistant, url: str, pattern: str, limit: int) -> bytes:
    if not re.fullmatch(pattern, url):
        raise ValueError("Unexpected official download location")
    session = async_get_clientsession(hass)
    async with session.get(
        url, allow_redirects=False, timeout=aiohttp.ClientTimeout(total=120)
    ) as response:
        if response.status != 200:
            raise ValueError("Official download unavailable")
        result = bytearray()
        async for block in response.content.iter_chunked(256 * 1024):
            if len(result) + len(block) > limit:
                raise ValueError("Official download exceeds size limit")
            result.extend(block)
        return bytes(result)


async def fetch_source(hass: HomeAssistant, version: str) -> tuple[bytes, int]:
    """Verify the manifest entry, package metadata and independently pinned server."""
    if not re.fullmatch(r"[0-9]{1,3}\.\d{1,3}(?:\.\d{1,3})?", version):
        raise ValueError("Select an official Java release version")
    manifest = await _fetch_json(hass, MOJANG_MANIFEST_URL)
    entry = next(
        (
            v
            for v in manifest["versions"]
            if v["id"] == version and v["type"] == "release"
        ),
        None,
    )
    if entry is None:
        raise ValueError("The supported release is absent from the official manifest")
    metadata = await _download(
        hass,
        entry["url"],
        rf"https://piston-meta\.mojang\.com/v1/packages/[a-f0-9]{{40}}/{re.escape(version)}\.json",
        4 * 1024 * 1024,
    )
    if sha1(metadata, usedforsecurity=False).hexdigest() != entry["sha1"]:
        raise ValueError("Version metadata digest mismatch")
    package = json.loads(metadata)
    if package["id"] != version:
        raise ValueError("Version mismatch")
    source = package["downloads"]["server"]
    jar = await _download(
        hass,
        source["url"],
        r"https://piston-data\.mojang\.com/v1/objects/[a-f0-9]{40}/server\.jar",
        MAX_JAR,
    )
    if (
        len(jar) != source["size"]
        or sha1(jar, usedforsecurity=False).hexdigest() != source["sha1"]
        or (version == VERSION and sha256(jar).hexdigest() != SERVER_DIGEST)
    ):
        raise ValueError("Server digest mismatch")
    return jar, package["javaVersion"]["majorVersion"]


def _read_member(archive: ZipFile, name: str, limit: int) -> bytes:
    member = archive.getinfo(name)
    if not 0 <= member.file_size <= limit:
        raise ValueError("Official archive member exceeds the supported size")
    with archive.open(member) as source:
        result = source.read(limit + 1)
    if len(result) != member.file_size:
        raise ValueError("Official archive member length mismatch")
    return result


def verify_source(path: Path, digest: str) -> None:
    if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_JAR:
        raise ValueError("Downloaded server file is unavailable or oversized")
    with path.open("rb") as stream:
        hasher = sha256()
        count = 0
        while chunk := stream.read(256 * 1024):
            count += len(chunk)
            if count > MAX_JAR:
                raise ValueError("Downloaded server exceeds the supported size")
            hasher.update(chunk)
    if hasher.hexdigest() != digest:
        raise ValueError("Cached server digest mismatch")


def read_catalogue(path: Path, selected: str, digest: str, java: int) -> dict:
    """Inspect bounded members of an official release, never arbitrary archives."""
    verify_source(path, digest)
    release = tuple(map(int, selected.split(".")))
    if release < (1, 13, 1):
        raise ValueError("This release has no vanilla forceload command")
    groups = (
        "world_preset",
        "biome",
        "flat_level_generator_preset",
        "structure_set",
        "noise_settings",
        "dimension_type",
    )
    result = {group: {} for group in groups}
    result.update(version=selected, java=java, legacy=release < (1, 19))
    if result["legacy"]:
        result["world_preset"] = dict.fromkeys(
            ("default", "flat", "largeBiomes", "amplified"), {}
        )
        return result
    with ZipFile(path) as outer:
        member = f"META-INF/versions/{selected}/server-{selected}.jar"
        bundle = _read_member(outer, member, MAX_JAR)
    with ZipFile(BytesIO(bundle)) as inner:
        version = json.loads(_read_member(inner, "version.json", 1024 * 1024))
        if version.get("id") != selected:
            raise ValueError(
                "Bundled version identity does not match the selected release"
            )
        result["format"] = version["pack_version"]["data"]
        remaining = 48 * 1024**2
        members = inner.infolist()
        if len(members) > 100_000:
            raise ValueError("Official server has too many resource entries")
        for group in groups:
            prefix = (
                "data/minecraft/dimension_type/"
                if group == "dimension_type"
                else f"data/minecraft/worldgen/{group}/"
            )
            for entry in members:
                name = entry.filename
                if name.startswith(prefix) and name.endswith(".json"):
                    raw = _read_member(inner, name, min(4 * 1024**2, remaining))
                    remaining -= len(raw)
                    result[group]["minecraft:" + name[len(prefix) : -5]] = json.loads(
                        raw
                    )
        return result

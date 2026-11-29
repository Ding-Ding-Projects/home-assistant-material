"""Construct a version-specific private data pack from the vanilla registry templates."""

import asyncio
from copy import deepcopy
import json
import math
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory

from .world_source import verify_source


async def load_reports(jar: Path, catalogue: dict, digest: str) -> None:
    """Read exact block and command registries without launching a game server."""
    java = shutil.which("java")
    if not java:
        catalogue["report_error"] = (
            "Install the Java runtime required by this release on the host"
        )
        return
    with TemporaryDirectory(prefix="minecraft-reports-", dir=jar.parent) as temp:
        await asyncio.to_thread(verify_source, jar, digest)
        proc = await asyncio.create_subprocess_exec(
            java,
            "-Xmx768M",
            "-DbundlerMainClass=net.minecraft.data.Main",
            "-jar",
            str(jar),
            "--reports",
            "--output",
            "generated",
            cwd=temp,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        try:
            async with asyncio.timeout(150):
                code = await proc.wait()
        finally:
            if proc.returncode is None:
                proc.kill()
                await proc.wait()
        if code:
            catalogue["report_error"] = (
                "This release could not generate reports with the installed Java runtime"
            )
            return

        def extract() -> None:
            folder = Path(temp) / "generated" / "reports"

            def load(name: str) -> dict:
                file = folder / name
                if file.stat().st_size > 64 * 1024**2:
                    raise ValueError("Report exceeds the supported size")
                return json.loads(file.read_bytes())

            catalogue["blocks"] = sorted(
                load("registries.json")["minecraft:block"]["entries"]
            )
            command = load("commands.json")["children"]["gamerule"]["children"]
            catalogue["rules"] = {}
            for name, descriptor in command.items():
                if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", name):
                    continue
                arguments = descriptor.get("children", {})
                value = next(
                    (v for v in arguments.values() if v.get("type") == "argument"), {}
                )
                catalogue["rules"][name] = {
                    "type": value.get("parser", "unsupported"),
                    **value.get("properties", {}),
                }

        await asyncio.to_thread(extract)


def _int(value, low, high):
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"Expected an integer between {low} and {high}")
    return value


def _choice(value, choices):
    if not isinstance(value, str) or value not in choices:
        raise ValueError("Selection is absent from this release")
    return value


def _bool(value):
    if type(value) is not bool:
        raise ValueError("Expected a switch value")
    return value


def materialize(
    config: dict, catalogue: dict, options: dict
) -> tuple[dict, dict, dict, list[str]]:
    """Keep expert graphs intact and replace only individually validated fields."""
    if not isinstance(options, dict) or len(options) > 32:
        raise ValueError("Invalid world customization")
    preset = deepcopy(catalogue["world_preset"][config["preset"]])
    overworld = preset["dimensions"]["minecraft:overworld"]
    gen = overworld["generator"]
    noise, dimension = {}, {}
    if options.get("biome"):
        biome = _choice(options["biome"], catalogue["biome"])
        if gen["type"] == "minecraft:noise":
            gen["biome_source"] = {"type": "minecraft:fixed", "biome": biome}
        elif gen["type"] == "minecraft:flat":
            gen["settings"]["biome"] = biome
        else:
            raise ValueError("This preset does not support a biome override")
    if "flat" in options:
        if gen["type"] != "minecraft:flat" or not isinstance(options["flat"], dict):
            raise ValueError("Select a flat generator first")
        f = options["flat"]
        if f.get("starter"):
            gen["settings"] = deepcopy(
                catalogue["flat_level_generator_preset"][
                    _choice(f["starter"], catalogue["flat_level_generator_preset"])
                ]["settings"]
            )
        settings = gen["settings"]
        if options.get("biome"):
            settings["biome"] = options["biome"]
        if "layers" in f:
            layers = f["layers"]
            if not isinstance(layers, list) or not 1 <= len(layers) <= 64:
                raise ValueError("Use between one and 64 layers")
            settings["layers"] = [
                {
                    "block": _choice(row["block"], catalogue.get("blocks", [])),
                    "height": _int(row["height"], 1, 384),
                }
                for row in layers
                if isinstance(row, dict)
            ]
            if (
                len(settings["layers"]) != len(layers)
                or sum(row["height"] for row in settings["layers"]) > 384
            ):
                raise ValueError("Invalid layer stack or total height")
        for key in ("features", "lakes"):
            if key in f:
                settings[key] = _bool(f[key])
        if "structures" in f:
            values = f["structures"]
            if not isinstance(values, list) or len(values) > 128:
                raise ValueError("Invalid structure selection")
            settings["structure_overrides"] = [
                _choice(v, catalogue["structure_set"]) for v in values
            ]
    if "noise" in options:
        if gen["type"] != "minecraft:noise" or not isinstance(options["noise"], dict):
            raise ValueError("Select a noise generator first")
        noise = deepcopy(
            catalogue["noise_settings"][
                _choice(gen["settings"], catalogue["noise_settings"])
            ]
        )
        for key, value in options["noise"].items():
            if key not in noise:
                raise ValueError("Noise field unavailable in this version")
            if key == "sea_level":
                noise[key] = _int(value, -64, 384)
            elif key in (
                "aquifers_enabled",
                "ore_veins_enabled",
                "disable_mob_generation",
            ):
                noise[key] = _bool(value)
            elif key in ("default_block", "default_fluid"):
                noise[key] = {"Name": _choice(value, catalogue.get("blocks", []))}
            else:
                raise ValueError("Unsupported noise field")
        gen["settings"] = "worldbuilder:custom"
    if "dimension" in options:
        if not isinstance(options["dimension"], dict):
            raise ValueError("Invalid dimension settings")
        dimension = deepcopy(
            catalogue["dimension_type"][
                _choice(overworld["type"], catalogue["dimension_type"])
            ]
        )
        for key, value in options["dimension"].items():
            if key not in dimension and key not in {
                field
                for template in catalogue["dimension_type"].values()
                for field in template
            }:
                raise ValueError("Dimension field unavailable in this version")
            if key in ("height", "logical_height", "min_y"):
                dimension[key] = _int(
                    value,
                    -2032 if key == "min_y" else (0 if key == "logical_height" else 16),
                    2031 if key == "min_y" else 4064,
                )
            elif key in ("ambient_light", "coordinate_scale"):
                low, high = (0, 1) if key == "ambient_light" else (0.00001, 30000000)
                if (
                    type(value) not in (int, float)
                    or not math.isfinite(value)
                    or not low <= value <= high
                ):
                    raise ValueError(f"{key} must be between {low} and {high}")
                dimension[key] = value
            elif key in ("effects", "infiniburn"):
                allowed = {
                    d[key]
                    for d in catalogue["dimension_type"].values()
                    if isinstance(d.get(key), str)
                }
                dimension[key] = _choice(value, allowed)
            elif key == "fixed_time":
                dimension[key] = _int(value, 0, 23999)
            elif key == "monster_spawn_block_light_limit":
                dimension[key] = _int(value, 0, 15)
            elif key == "monster_spawn_light_level":
                if type(value) is int:
                    dimension[key] = _int(value, 0, 15)
                elif isinstance(value, dict):
                    low = _int(value.get("min"), 0, 15)
                    high = _int(value.get("max"), low, 15)
                    template = next(
                        (
                            d[key]
                            for d in catalogue["dimension_type"].values()
                            if isinstance(d.get(key), dict)
                            and d[key].get("type") == "minecraft:uniform"
                        ),
                        None,
                    )
                    if not template:
                        raise ValueError(
                            "This release has no supported uniform light template"
                        )
                    provider = deepcopy(template)
                    bounds = provider.get("value", provider)
                    bounds.update(min_inclusive=low, max_inclusive=high)
                    dimension[key] = provider
                else:
                    raise ValueError("Invalid monster light range")
            elif key in (
                "natural",
                "has_ceiling",
                "has_skylight",
                "ultrawarm",
                "bed_works",
                "respawn_anchor_works",
                "has_raids",
                "piglin_safe",
            ):
                dimension[key] = _bool(value)
            else:
                raise ValueError("Unsupported dimension field")
        if (
            dimension["min_y"] % 16
            or dimension["height"] % 16
            or dimension["logical_height"] > dimension["height"]
            or dimension["min_y"] + dimension["height"] > 2032
        ):
            raise ValueError("Invalid dimension height, bottom or logical height")
        overworld["type"] = "worldbuilder:custom"
    commands = []
    rules = options.get("rules", {})
    if not isinstance(rules, dict) or len(rules) > 256:
        raise ValueError("Invalid game rules")
    for rule, value in rules.items():
        descriptor = catalogue.get("rules", {}).get(rule, {})
        if descriptor.get("type") == "brigadier:bool":
            value = str(_bool(value)).lower()
        elif descriptor.get("type") == "brigadier:integer":
            value = _int(
                value,
                descriptor.get("min", -2147483648),
                descriptor.get("max", 2147483647),
            )
        else:
            raise ValueError("This game rule has no supported parser")
        commands.append(f"gamerule {rule} {value}")
    if "spawn" in options:
        point = options["spawn"]
        if not isinstance(point, dict):
            raise ValueError("Invalid spawn")
        base_dimension = dimension or catalogue["dimension_type"].get(
            overworld["type"], {}
        )
        bottom = base_dimension.get("min_y", -64)
        roof = bottom + base_dimension.get("height", 384) - 1
        x, y, z = (
            _int(point.get("x"), -1600000, 1600000),
            _int(point.get("y"), bottom, roof),
            _int(point.get("z"), -1600000, 1600000),
        )
        commands.append(f"setworldspawn {x} {y} {z}")
    if options.get("border") is True:
        if config["width"] != config["depth"]:
            raise ValueError(
                "A vanilla world border is square; choose equal width and depth"
            )
        x = (config["x"] + config["width"] / 2) * 16
        z = (config["z"] + config["depth"] / 2) * 16
        commands.extend(
            [f"worldborder center {x} {z}", f"worldborder set {config['width']*16}"]
        )
    return preset, noise, dimension, commands


def write_pack(stage: Path, settings: dict, catalogue: dict) -> list[str]:
    preset, noise, dimension, commands = materialize(
        settings, catalogue, settings["custom"]
    )
    pack = stage / "world" / "datapacks" / "worldbuilder"

    def write(path: str, data: dict):
        file = pack / path
        file.parent.mkdir(exist_ok=True, parents=True)
        file.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")

    fmt = catalogue["format"]
    meta = {"description": "Generated world settings"}
    if isinstance(fmt, int):
        meta["pack_format"] = fmt
    if isinstance(fmt, list) and len(fmt) == 2:
        meta.update(min_format=fmt, max_format=fmt)
    if len(meta) == 1:
        raise ValueError("Unsupported pack format for this release")
    write("pack.mcmeta", {"pack": meta})
    write("data/worldbuilder/worldgen/world_preset/generated.json", preset)
    if noise:
        write("data/worldbuilder/worldgen/noise_settings/custom.json", noise)
    if dimension:
        write("data/worldbuilder/dimension_type/custom.json", dimension)
    return commands

#!/usr/bin/env python3
"""Generate the backend translations the browser-only demo needs.

The demo has no Home Assistant Core behind it, so without these it shows raw
integration domains ("co2signal") and raw states ("above_horizon", "on" for an
update). This copies, from the Core sources in this repository:

* every integration's title (component.<domain>.title), from its manifest name
* every entity component's state names
  (component.<domain>.entity_component.<device class or _>.state.<state>)
* the name, description and field names of every trigger and condition
  (component.<domain>.triggers.<type>.name and so on), so the automation list
  describes "Temperature crossed threshold" instead of "Unknown trigger"

Run from the repository root:

    python3 frontend/script/generate_demo_backend_translations.py
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COMPONENTS = ROOT / "core" / "homeassistant" / "components"
CORE_STRINGS = ROOT / "core" / "homeassistant" / "strings.json"
OUTPUT = ROOT / "frontend" / "demo" / "src" / "stubs" / "backend-translations.json"

KEY_REF = re.compile(r"\[%key:([^%]+)%\]")


def load(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def main() -> None:
    core = load(CORE_STRINGS)
    strings: dict[str, dict] = {}
    titles: dict[str, str] = {}
    for folder in sorted(COMPONENTS.iterdir()):
        manifest = folder / "manifest.json"
        if manifest.is_file():
            name = load(manifest).get("name")
            if name:
                titles[folder.name] = name
        if (folder / "strings.json").is_file():
            strings[folder.name] = load(folder / "strings.json")

    def lookup(reference: str) -> str | None:
        parts = reference.split("::")
        if parts[0] == "common":
            node = core.get("common", {})
            parts = parts[1:]
        elif parts[0] == "component" and len(parts) > 2:
            if parts[2] == "title":
                return titles.get(parts[1])
            node = strings.get(parts[1], {})
            parts = parts[2:]
        else:
            return None
        for part in parts:
            if not isinstance(node, dict) or part not in node:
                return None
            node = node[part]
        return node if isinstance(node, str) else None

    def resolve(value: str, depth: int = 0) -> str | None:
        if depth > 5:
            return None
        match = KEY_REF.fullmatch(value)
        if not match:
            return value
        found = lookup(match.group(1))
        return resolve(found, depth + 1) if found else None

    out: dict[str, str] = {}
    for domain, name in titles.items():
        out[f"component.{domain}.title"] = name
    for domain, data in strings.items():
        for device_class, entry in (data.get("entity_component") or {}).items():
            for state, text in (entry.get("state") or {}).items():
                value = resolve(text)
                if value:
                    out[
                        f"component.{domain}.entity_component.{device_class}.state.{state}"
                    ] = value

        for section in ("triggers", "conditions"):
            for kind, entry in (data.get(section) or {}).items():
                if not isinstance(entry, dict):
                    continue
                base = f"component.{domain}.{section}.{kind}"
                for key in ("name", "description"):
                    if isinstance(entry.get(key), str):
                        value = resolve(entry[key])
                        if value:
                            out[f"{base}.{key}"] = value
                for field, spec in (entry.get("fields") or {}).items():
                    if isinstance(spec, dict) and isinstance(spec.get("name"), str):
                        value = resolve(spec["name"])
                        if value:
                            out[f"{base}.fields.{field}.name"] = value

    OUTPUT.write_text(
        json.dumps(dict(sorted(out.items())), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(out)} keys to {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Counts the hand-written lines of this repository and estimates, as a range,
how long a person would take to write them by hand.

The release workflow runs this and puts its table in the release notes; the
README copies the figure from a published release. Run it from the repository
root:

    python3 scripts/count-lines.py            a table for people
    python3 scripts/count-lines.py --json     the same figures for a workflow

What is left out, and why:

- The vendored upstream projects (core, frontend, supervisor, operating-system,
  landingpage, version). They are Home Assistant's own code; this project's
  changes inside them are real work too, but they cannot be told apart from the
  upstream lines by a file count, so they are left out rather than claimed.
- Generated files: the built project-site pages and data, lock files and
  minified scripts.
- Third-party code copied in (the Deploy Assistant's vendor folder and jsQR).
- Anything that is not text (pictures, fonts, archives), found by its bytes.

Every tracked file that is counted falls into exactly one row, with a catch-all
row last, so no directory is silently dropped.
"""
import json
import subprocess
import sys

UPSTREAM = ("core/", "frontend/", "supervisor/", "operating-system/", "landingpage/", "version/")
GENERATED = (
    "docs/site/guides/",
    "docs/site/data.js",
    "docs/site/deploy-release.js",
    "docs/site/product-release.js",
)
GENERATED_SUFFIXES = ("package-lock.json", "pnpm-lock.yaml", ".min.js", ".min.css")
THIRD_PARTY = ("deploy-assistant/src/renderer/vendor/", "deploy-assistant/src/renderer/jsQR.js")

# Rows of the table: a label and the path prefixes that belong to it.
ROWS = [
    ("Deploy Assistant app", ("deploy-assistant/src/",)),
    ("Deploy Assistant tests", ("deploy-assistant/test/",)),
    ("Deploy Assistant build", ("deploy-assistant/",)),
    ("Design boards", ("design/",)),
    ("Documentation", ("docs/", "README.md", "ROADMAP.md", "HANDOFF.md", "CHANGELOG.md", "UPSTREAM.md")),
    ("Build, hosting and release scripts", (
        "scripts/", "build/", "hosting/", ".github/", "build.bat", "build.sh",
        "build-installer.bat", "host.bat", "host.sh", "download-dependencies",
        "compose", "versions.json",
    )),
]
OTHER = "Everything else"

# The rate the estimate assumes: hand-written lines a person finishes in one
# working day, design, writing, testing and fixing included, and the working
# days in a year. Both ends of the range are stated so a reader can disagree.
LINES_PER_DAY = (50, 150)
DAYS_PER_YEAR = 230


def tracked_files():
    out = subprocess.run(["git", "ls-files", "-z"], capture_output=True, check=True).stdout
    return [p.decode("utf-8", "surrogateescape") for p in out.split(b"\0") if p]


def excluded(path):
    if path.startswith(UPSTREAM):
        return "upstream"
    if path.startswith(GENERATED) or path.endswith(GENERATED_SUFFIXES):
        return "generated"
    if path.startswith(THIRD_PARTY):
        return "third-party"
    return None


def text_lines(path):
    """The line count of a text file, or None for anything that is not text."""
    try:
        with open(path, "rb") as handle:
            data = handle.read()
    except OSError:
        return None
    if b"\0" in data[:8192]:
        return None
    try:
        data.decode("utf-8")
    except UnicodeDecodeError:
        return None
    return data.count(b"\n") + (0 if not data or data.endswith(b"\n") else 1)


def row_for(path):
    for label, prefixes in ROWS:
        if path.startswith(prefixes):
            return label
    return OTHER


def count():
    rows = {label: [0, 0] for label, _ in ROWS}
    rows[OTHER] = [0, 0]
    left_out = {"upstream": 0, "generated": 0, "third-party": 0, "not text": 0}
    for path in tracked_files():
        reason = excluded(path)
        if reason:
            left_out[reason] += 1
            continue
        lines = text_lines(path)
        if lines is None:
            left_out["not text"] += 1
            continue
        row = rows[row_for(path)]
        row[0] += 1
        row[1] += lines
    total = sum(lines for _, lines in rows.values())
    low_years = total / LINES_PER_DAY[1] / DAYS_PER_YEAR
    high_years = total / LINES_PER_DAY[0] / DAYS_PER_YEAR
    return {
        "rows": [{"label": k, "files": v[0], "lines": v[1]} for k, v in rows.items()],
        "lines": total,
        "files_left_out": left_out,
        "estimate": {
            "lines_per_day": list(LINES_PER_DAY),
            "days_per_year": DAYS_PER_YEAR,
            "person_years": [round(low_years, 1), round(high_years, 1)],
        },
    }


def estimate_sentence(result):
    e = result["estimate"]
    low, high = e["lines_per_day"]
    return (
        f"Estimate, not a measurement: {result['lines']:,} hand-written lines at {low} to {high} "
        f"finished lines a working day and {e['days_per_year']} working days a year is "
        f"{e['person_years'][0]} to {e['person_years'][1]} person-years "
        f"({result['lines']:,} / {high} / {e['days_per_year']} to {result['lines']:,} / {low} / "
        f"{e['days_per_year']}). It leaves out the vendored upstream projects, generated files, "
        "third-party code and anything that is not text."
    )


def main():
    result = count()
    result["estimate"]["sentence"] = estimate_sentence(result)
    if "--json" in sys.argv:
        print(json.dumps(result))
        return
    print("| Part | Files | Lines |")
    print("| --- | ---: | ---: |")
    for row in result["rows"]:
        print(f"| {row['label']} | {row['files']:,} | {row['lines']:,} |")
    print(f"| **Total** | {sum(r['files'] for r in result['rows']):,} | **{result['lines']:,}** |")
    left = result["files_left_out"]
    print()
    print(
        f"Files left out: {left['upstream']:,} in the vendored upstream projects, "
        f"{left['generated']:,} generated, {left['third-party']:,} third-party and "
        f"{left['not text']:,} that are not text."
    )
    print()
    print(result["estimate"]["sentence"])


if __name__ == "__main__":
    main()

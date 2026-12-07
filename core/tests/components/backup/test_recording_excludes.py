"""Tests for leaving camera recordings out of backups."""

from pathlib import Path

from homeassistant.components.backup.recording_excludes import build_excludes

SUPERVISOR_FOLDERS = {"media": Path("/media"), "share": Path("/share")}


def test_build_excludes_sorts_folders_by_where_they_live() -> None:
    """Folders under config, media and share each get their own list."""
    result = build_excludes(
        [
            Path("/config/camera_recording"),
            Path("/config/recordings"),
            Path("/media/cams/home-assistant-recordings"),
            Path("/share/footage"),
            Path("/mnt/elsewhere"),
        ],
        Path("/config"),
        SUPERVISOR_FOLDERS,
    )
    assert result == {
        "config": ["camera_recording/**", "recordings/**"],
        "media": ["cams/home-assistant-recordings"],
        "share": ["footage"],
    }


def test_build_excludes_never_leaves_out_a_whole_folder() -> None:
    """A recording path that is the configuration folder itself is skipped."""
    result = build_excludes(
        [Path("/config"), Path("/media"), Path("/config/recordings")],
        Path("/config"),
        SUPERVISOR_FOLDERS,
    )
    assert result == {"config": ["recordings/**"], "media": [], "share": []}


def test_build_excludes_lists_each_folder_once() -> None:
    """The same folder chosen by two entries is listed once."""
    result = build_excludes(
        [Path("/config/recordings"), Path("/config/recordings")],
        Path("/config"),
        SUPERVISOR_FOLDERS,
    )
    assert result["config"] == ["recordings/**"]

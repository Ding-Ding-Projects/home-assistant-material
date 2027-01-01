"""Tests for installing integration packages from a GitHub repository."""

import hashlib
from http import HTTPStatus
import json
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from pytest_homeassistant.test_util.aiohttp import AiohttpClientMockResponse
from pytest_homeassistant.typing import WebSocketGenerator
from yarl import URL

from homeassistant.components.marketplace.base import MarketplaceManager
from homeassistant.components.marketplace.github_packages import (
    async_resolve,
    repository_from_link,
)
from homeassistant.components.marketplace.profiles import CHINA_RELAYS, GITHUB
from homeassistant.components.marketplace.upload import UPLOAD_MARKER
from homeassistant.components.marketplace.upload_archive import UploadError
from homeassistant.core import HomeAssistant

from .conftest import MarketplaceResponses
from .test_upload_package import SOURCE, make_package

REPOSITORY = "owner/repo"
INDEX = "https://api.github.com/repos/owner/repo/contents/hapkg-index.json"
ASSET = "https://api.github.com/repos/owner/repo/contents/packages/demo_x.hapkg"
RESOLVE = {"type": "marketplace/packages/resolve", "url": REPOSITORY}
KEY = "integration:demo_x"


def _offer(package: bytes, version: str = "1.0.0") -> dict[str, str]:
    return {
        "kind": "integration",
        "domain": "demo_x",
        "title": "Demo X",
        "version": version,
        "sha256": hashlib.sha256(package).hexdigest(),
        "url": ASSET,
        "notes": "Release notes",
    }


def _install(offer: dict[str, str]) -> dict[str, Any]:
    return {
        "type": "marketplace/packages/install_link",
        "url": f"https://github.com/{REPOSITORY}",
        "kind": "integration",
        "name": offer["domain"],
        "version": offer["version"],
        "sha256": offer["sha256"],
        "confirmed": True,
    }


def _serve(
    responses: MarketplaceResponses, package: bytes, version: str = "1.0.0"
) -> dict[str, str]:
    offer = _offer(package, version)
    responses.add(
        INDEX,
        AiohttpClientMockResponse("get", URL(INDEX), json={"packages": [offer]}),
        keep=True,
    )
    responses.add(
        ASSET, AiohttpClientMockResponse("get", URL(ASSET), response=package), keep=True
    )
    return offer


@pytest.mark.parametrize(
    "link",
    [
        "http://github.com/owner/repo",
        "https://github.com.evil/owner/repo",
        "https://user@github.com/owner/repo",
        "https://github.com/owner/repo/",
        "owner/repo?ref=main",
        "owner/repo#main",
        "owner/repo\n",
        "owner/..",
        "owner/%2e%2e",
        "owner/repo/contents",
    ],
)
def test_unsafe_repository(link: str) -> None:
    """Reject any input beyond a repository identifier or exact GitHub URL."""
    with pytest.raises(UploadError, match="package_link_invalid"):
        repository_from_link(link)


@pytest.mark.usefixtures("init_integration")
@pytest.mark.parametrize(
    "url",
    [
        ASSET.replace("owner/repo", "owner/other"),
        ASSET.replace("api.github.com", "api.github.com.invalid"),
        ASSET.replace("packages/", "../"),
        ASSET.replace("packages/", "%2e%2e/"),
        ASSET.replace("packages/", "packages//"),
        ASSET + "?ref=main",
        ASSET + "#file",
        ASSET + ".zip",
    ],
)
async def test_unsafe_asset(
    marketplace: MarketplaceManager, response_mocker: MarketplaceResponses, url: str
) -> None:
    """Refuse a listing that could send a download outside the selected repository."""
    response_mocker.add(
        INDEX,
        AiohttpClientMockResponse(
            "get", URL(INDEX), json={"packages": [{**_offer(b""), "url": url}]}
        ),
    )
    with pytest.raises(UploadError, match="package_link_invalid_index"):
        await async_resolve(marketplace, REPOSITORY)


@pytest.mark.usefixtures("init_integration")
@pytest.mark.parametrize(
    ("github_token", "download_profile", "authenticated"),
    [
        ("test-token", GITHUB.id, True),
        (None, GITHUB.id, False),
        ("test-token", CHINA_RELAYS.id, False),
    ],
)
async def test_contents_request(
    marketplace: MarketplaceManager, authenticated: bool
) -> None:
    """Send authorization only for the connected default profile and stop at redirects."""
    response = AiohttpClientMockResponse(
        "get",
        URL(INDEX),
        status=HTTPStatus.FOUND,
        headers={"Location": "https://example.org/redirect"},
    )
    with (
        patch.object(
            marketplace.session, "get", AsyncMock(return_value=response)
        ) as get,
        pytest.raises(UploadError, match="package_link_unavailable"),
    ):
        await async_resolve(marketplace, REPOSITORY)
    get.assert_awaited_once()
    assert get.await_args.args == (INDEX,)
    assert get.await_args.kwargs["allow_redirects"] is False
    headers = get.await_args.kwargs["headers"]
    assert headers["Accept"] == "application/vnd.github.raw+json"
    assert headers.get("Authorization") == (
        "Bearer test-token" if authenticated else None
    )


@pytest.mark.usefixtures("init_integration")
@pytest.mark.parametrize("message", [RESOLVE, _install(_offer(b""))])
async def test_warning_required(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    second_admin_token: str,
    message: dict[str, Any],
) -> None:
    """Require acceptance by the requesting administrator for both commands."""
    client = await hass_ws_client(hass, second_admin_token)
    await client.send_json_auto_id(message)
    result = await client.receive_json()
    assert result["error"]["code"] == "package_link_warning_required"


@pytest.mark.usefixtures("init_integration")
async def test_install_and_update(
    hass: HomeAssistant,
    marketplace: MarketplaceManager,
    hass_ws_client: WebSocketGenerator,
    response_mocker: MarketplaceResponses,
    config_dir: Path,
) -> None:
    """Install the reviewed package and keep its update preference on later checks."""
    client = await hass_ws_client(hass)
    offer = _serve(response_mocker, make_package(update_url=INDEX))
    await client.send_json_auto_id(RESOLVE)
    result = await client.receive_json()
    assert result["result"] == {
        "packages": [
            {
                "kind": "integration",
                "name": "demo_x",
                "title": "Demo X",
                "version": "1.0.0",
                "sha256": offer["sha256"],
                "notes": "Release notes",
            }
        ]
    }

    await client.send_json_auto_id(_install(offer))
    result = await client.receive_json()
    assert result["result"] == {
        "restart_required": True,
        "name": "demo_x",
        "version": "1.0.0",
    }
    marker = config_dir / SOURCE / UPLOAD_MARKER
    assert json.loads(marker.read_text())["package"]["update_url"] == INDEX

    updates = marketplace.package_updates
    await updates.async_set_auto_update(KEY, False)
    _serve(response_mocker, make_package(version="1.1.0", update_url=INDEX), "1.1.0")
    await updates.async_check_all()
    assert updates.records[KEY].update_available
    assert updates.records[KEY].version == "1.0.0"
    await updates.async_install(KEY)
    assert updates.records[KEY].version == "1.1.0"
    assert json.loads(marker.read_text())["package"]["auto_update"] is False


@pytest.mark.usefixtures("init_integration")
@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"confirmed": False}, "package_link_confirmation_required"),
        ({"version": "2.0.0"}, "package_link_mismatch"),
        ({"sha256": "f" * 64}, "package_link_mismatch"),
        ({"name": "other"}, "package_link_mismatch"),
    ],
)
async def test_changed_selection(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    response_mocker: MarketplaceResponses,
    config_dir: Path,
    changes: dict[str, Any],
    code: str,
) -> None:
    """Reject unconfirmed or stale selections before installing anything."""
    client = await hass_ws_client(hass)
    offer = _serve(response_mocker, make_package(update_url=INDEX))
    await client.send_json_auto_id({**_install(offer), **changes})
    result = await client.receive_json()
    assert result["error"]["code"] == code
    assert not (config_dir / SOURCE).exists()


@pytest.mark.usefixtures("init_integration")
async def test_other_repository_cannot_replace_upload(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    response_mocker: MarketplaceResponses,
    config_dir: Path,
) -> None:
    """Keep a different source's marker and files even when the domain matches."""
    client = await hass_ws_client(hass)
    target = config_dir / SOURCE
    target.mkdir(parents=True)
    marker = target / UPLOAD_MARKER
    marker.write_text(
        json.dumps(
            {
                "source": "upload",
                "kind": "integration",
                "package": {
                    "name": "demo_x",
                    "version": "1.0.0",
                    "auto_update": False,
                    "update_url": INDEX.replace("owner/repo", "owner/other"),
                },
            }
        )
    )
    before = marker.read_bytes()
    offer = _serve(response_mocker, make_package(update_url=INDEX))
    await client.send_json_auto_id(_install(offer))
    result = await client.receive_json()
    assert result["error"]["code"] == "package_link_conflict"
    assert marker.read_bytes() == before
    assert not (target / "__init__.py").exists()


@pytest.mark.usefixtures("init_integration")
@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"update_url": None}, "package_link_mismatch"),
        (
            {"update_url": INDEX.replace("owner/repo", "owner/other")},
            "package_link_mismatch",
        ),
        ({"version": "2.0.0"}, "package_link_mismatch"),
        ({"name": "other"}, "package_link_mismatch"),
        (
            {"manifest_overrides": {"source": {"repository": "owner/other"}}},
            "package_link_mismatch",
        ),
    ],
)
async def test_package_does_not_match_index(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    response_mocker: MarketplaceResponses,
    config_dir: Path,
    changes: dict[str, Any],
    code: str,
) -> None:
    """Reject a matching digest when the archive disagrees with the reviewed offer."""
    client = await hass_ws_client(hass)
    package = make_package(**{"update_url": INDEX, **changes})
    offer = _serve(response_mocker, package)
    await client.send_json_auto_id(_install(offer))
    result = await client.receive_json()
    assert result["error"]["code"] == code
    assert not (config_dir / SOURCE).exists()


@pytest.mark.usefixtures("init_integration")
async def test_asset_digest_changed(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    response_mocker: MarketplaceResponses,
    config_dir: Path,
) -> None:
    """Reject a switched download even if the index still matches the preview."""
    client = await hass_ws_client(hass)
    offer = _serve(response_mocker, make_package(update_url=INDEX))
    response_mocker.add(
        ASSET, AiohttpClientMockResponse("get", URL(ASSET), response=b"changed")
    )
    await client.send_json_auto_id(_install(offer))
    result = await client.receive_json()
    assert result["error"]["code"] == "upload_package_download_checksum"
    assert not (config_dir / SOURCE).exists()

def test_repository_secret_scope(tmp_path: Path) -> None:
    """Look up only the exact repository, preserving punctuation and ignoring case."""
    from homeassistant.components.marketplace.github_packages import (  # noqa: PLC0415
        _repository_token,
    )

    source = tmp_path / "secrets.yaml"
    source.write_text(
        '"marketplace_github_read:example/demo-a": fixture\n', encoding="utf-8"
    )
    assert _repository_token(str(tmp_path), "Example/Demo-A") == "fixture"
    assert _repository_token(str(tmp_path), "example/demo_a") is None
    assert _repository_token(str(tmp_path), "other/demo-a") is None
    source.write_text(
        '"marketplace_github_read:example/demo-a": "not a valid value"\n',
        encoding="utf-8",
    )
    with pytest.raises(UploadError, match="package_link_unavailable"):
        _repository_token(str(tmp_path), "example/demo-a")

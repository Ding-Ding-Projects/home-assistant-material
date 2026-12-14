"""Tests for the registry manager: the account interface and its WebSocket commands."""

from typing import Any

import pytest
from pytest_homeassistant.common import MockConfigEntry
from pytest_homeassistant.typing import WebSocketGenerator

from homeassistant.components.registry_storage.const import (
    CONF_ADDRESS,
    CONF_BACKUPS_REPOSITORY,
    CONF_CAMERA_REPOSITORIES,
    CONF_KEY_REF,
    CONF_REGISTRY,
    CONF_REPOSITORY,
    CONF_TOKEN,
    CONF_USERNAME,
    DOMAIN,
)
from homeassistant.components.registry_storage.crypto import (
    new_vault_key,
    wrap_vault_key,
)
from homeassistant.components.registry_storage.errors import Reason, RegistryError
from homeassistant.components.registry_storage.hub import (
    DockerHubClient,
    GitHubClient,
    HubClient,
    hub_for,
    token_page,
    valid_account,
    valid_name_part,
)
from homeassistant.components.registry_storage.store import KeyStore, async_publish_lock
from homeassistant.core import HomeAssistant

from .common import TOKEN, USER, FakeRegistry
from .conftest import PASSWORD, REPOSITORY


def test_names() -> None:
    """Account and repository names are checked before anything is sent."""
    assert valid_account("tester")
    assert valid_account("Some.Org-1")
    assert not valid_account("-bad")
    assert not valid_account("has space")
    assert valid_name_part("home-vault")
    assert not valid_name_part("Home")
    assert not valid_name_part("a")
    assert not valid_name_part("../up")


def test_hub_for_each_registry(registry: FakeRegistry) -> None:
    """Each registry gets its own account interface and says what it can do."""
    docker = hub_for("docker_hub", registry)  # type: ignore[arg-type]
    github = hub_for("github", registry)  # type: ignore[arg-type]
    other = hub_for("other", registry)  # type: ignore[arg-type]
    assert isinstance(docker, DockerHubClient)
    assert isinstance(github, GitHubClient)
    assert type(other) is HubClient
    assert docker.capabilities.set_visibility
    assert not github.capabilities.set_visibility
    assert github.capabilities.new_repositories_private
    assert not other.capabilities.list_repositories
    assert token_page("other") is None
    assert "delete:packages" in token_page("github")


async def test_docker_hub_lookup_and_repositories(registry: FakeRegistry) -> None:
    """Docker Hub: look up, sign in, make, list, change and delete."""
    hub = hub_for("docker_hub", registry, USER, TOKEN)  # type: ignore[arg-type]
    found = await hub.async_lookup_account(USER)
    assert found.found
    assert found.kind == "user"
    assert found.joined == "2024-01-02"
    registry.hub_orgs["acme"] = {"orgname": "Acme"}
    org = await hub.async_lookup_account("acme")
    assert (org.kind, org.display_name) == ("organization", "Acme")
    assert not (await hub.async_lookup_account("nobody")).found

    report = await hub.async_check_token()
    assert report.accepted
    assert report.can_list

    made = await hub.async_create("box", private=True, description="Locked")
    assert made is not None
    assert made.web_url == "https://hub.docker.com/r/tester/box"
    listed = {item.name: item for item in await hub.async_list()}
    assert listed["tester/box"].private is True
    assert listed["tester/box"].description == "Locked"

    await hub.async_set_private("tester/box", False)
    await hub.async_set_description("tester/box", "Changed")
    assert registry.hub_repos["tester/box"] == {
        "is_private": False,
        "description": "Changed",
    }
    with pytest.raises(RegistryError) as err:
        await hub.async_set_private("someone/box", True)
    assert err.value.reason is Reason.INVALID_REPOSITORY
    await hub.async_delete("tester/box")
    assert "tester/box" not in registry.hub_repos


async def test_docker_hub_refused_token(registry: FakeRegistry) -> None:
    """A token Docker Hub refuses is reported, not raised."""
    registry.hub_token_ok = False
    hub = hub_for("docker_hub", registry, USER, TOKEN)  # type: ignore[arg-type]
    report = await hub.async_check_token()
    assert report.accepted is False
    assert report.problem == "token_refused"
    with pytest.raises(RegistryError) as err:
        await hub.async_list()
    assert err.value.reason is Reason.AUTH_FAILED


async def test_github_packages(registry: FakeRegistry) -> None:
    """GitHub: packages are made by their first upload and deleted with delete:packages."""
    hub = hub_for("github", registry, USER, TOKEN)  # type: ignore[arg-type]
    assert await hub.async_create("box", private=True, description=None) is None
    registry.repo_manifests("tester/box")["lock"] = b"{}"
    listed = await hub.async_list()
    assert [item.name for item in listed] == ["tester/box"]
    assert listed[0].private is True
    with pytest.raises(RegistryError) as err:
        await hub.async_delete("tester/box")
    assert err.value.reason is Reason.DENIED
    registry.github_scopes = "write:packages, delete:packages"
    await hub.async_delete("tester/box")
    assert "tester/box" not in registry.manifests
    with pytest.raises(RegistryError) as err:
        await hub.async_set_private("tester/box", False)
    assert err.value.reason is Reason.NOT_SUPPORTED
    assert hub.settings_url("tester/box") == (
        "https://github.com/users/tester/packages/container/box/settings"
    )


async def test_errors_carry_no_token(registry: FakeRegistry) -> None:
    """A failure is a reason code; the token is never part of it."""
    registry.fail("HUB POST", 500, b"secret " + TOKEN.encode())
    hub = hub_for("docker_hub", registry, USER, TOKEN)  # type: ignore[arg-type]
    with pytest.raises(RegistryError) as err:
        await hub.async_list()
    assert err.value.reason is Reason.UNAVAILABLE
    assert TOKEN not in str(err.value)


async def _loaded_entry(
    hass: HomeAssistant, registry: FakeRegistry, **options: Any
) -> MockConfigEntry:
    vault = new_vault_key()
    header = wrap_vault_key(vault, PASSWORD)
    await KeyStore(hass, "ref1").async_save(vault, header)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title=REPOSITORY,
        data={
            CONF_REGISTRY: "docker_hub",
            CONF_ADDRESS: "https://registry-1.docker.io",
            CONF_USERNAME: USER,
            CONF_TOKEN: TOKEN,
            CONF_REPOSITORY: REPOSITORY,
            CONF_KEY_REF: "ref1",
        },
        options=options,
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


@pytest.mark.usefixtures("patch_session")
async def test_ws_overview_and_list(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, registry: FakeRegistry
) -> None:
    """The overview has no secrets, and the list marks what is used here."""
    entry = await _loaded_entry(
        hass, registry, **{CONF_BACKUPS_REPOSITORY: "tester/backups"}
    )
    registry.hub_repos["tester/spare"] = {"is_private": True}
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "registry_storage/manager/overview"})
    result = (await client.receive_json())["result"]
    place = result["places"][0]
    assert place["username"] == USER
    assert place["capabilities"]["create_repository"]
    assert TOKEN not in str(result)
    assert result["registries"]["github"]["capabilities"]["set_visibility"] is False

    await client.send_json_auto_id(
        {"type": "registry_storage/manager/repositories", "entry_id": entry.entry_id}
    )
    result = (await client.receive_json())["result"]
    assert result["listed"]
    rows = {row["name"]: row for row in result["repositories"]}
    assert rows[REPOSITORY]["uses"] == [{"purpose": "default"}]
    assert rows["tester/backups"]["uses"] == [{"purpose": "backups"}]
    assert rows["tester/spare"]["uses"] == []
    assert rows["tester/spare"]["private"] is True
    # In-use repositories come first.
    assert result["repositories"][-1]["name"] == "tester/spare"


@pytest.mark.usefixtures("patch_session")
async def test_ws_lookup(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, registry: FakeRegistry
) -> None:
    """An account name is looked up without signing in."""
    await _loaded_entry(hass, registry)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/lookup",
            "registry": "github",
            "username": USER,
        }
    )
    result = (await client.receive_json())["result"]
    assert result["found"]
    assert result["joined"] == "2020-05-06"
    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/lookup",
            "registry": "github",
            "username": "bad name",
        }
    )
    assert (await client.receive_json())["error"]["code"] == "invalid_request"


@pytest.mark.usefixtures("patch_session")
async def test_ws_create_detail_and_delete(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, registry: FakeRegistry
) -> None:
    """Make a repository with the lock in it, read it, and delete it with confirmation."""
    entry = await _loaded_entry(hass, registry)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/create",
            "entry_id": entry.entry_id,
            "name": "Clips",
            "private": True,
            "description": "Front door",
        }
    )
    result = (await client.receive_json())["result"]
    assert result["made_by"] == "registry"
    assert result["repository"]["name"] == "tester/clips"
    assert registry.hub_repos["tester/clips"]["is_private"] is True
    assert "lock" in registry.manifests["tester/clips"]

    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/create",
            "entry_id": entry.entry_id,
            "name": "clips",
        }
    )
    assert (await client.receive_json())["error"]["code"] == "already_exists"

    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/repository",
            "entry_id": entry.entry_id,
            "repository": "tester/clips",
        }
    )
    detail = (await client.receive_json())["result"]
    assert detail["lock"] == "ours"
    assert detail["tags"] == 1
    assert detail["objects"] is None

    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/repository",
            "entry_id": entry.entry_id,
            "repository": REPOSITORY,
        }
    )
    detail = (await client.receive_json())["result"]
    # The default repository gets its lock with the first thing stored.
    assert detail["lock"] == "none"
    assert detail["uses"] == [{"purpose": "default"}]

    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/visibility",
            "entry_id": entry.entry_id,
            "repository": "tester/clips",
            "private": False,
        }
    )
    assert (await client.receive_json())["success"]
    assert registry.hub_repos["tester/clips"]["is_private"] is False

    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/describe",
            "entry_id": entry.entry_id,
            "repository": "tester/clips",
            "description": "Garden",
        }
    )
    assert (await client.receive_json())["success"]

    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/delete",
            "entry_id": entry.entry_id,
            "repository": "tester/clips",
            "confirm": "tester/clip",
        }
    )
    assert (await client.receive_json())["error"]["code"] == "confirmation_required"
    assert "tester/clips" in registry.hub_repos

    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/delete",
            "entry_id": entry.entry_id,
            "repository": REPOSITORY,
            "confirm": REPOSITORY,
        }
    )
    assert (await client.receive_json())["error"]["code"] == "in_use"

    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/delete",
            "entry_id": entry.entry_id,
            "repository": "tester/clips",
            "confirm": "tester/clips",
        }
    )
    assert (await client.receive_json())["result"] == {"deleted": "tester/clips"}
    assert "tester/clips" not in registry.hub_repos


@pytest.mark.usefixtures("patch_session")
async def test_ws_assign(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, registry: FakeRegistry
) -> None:
    """Backups and cameras get their own repository; one locked by another password is refused."""
    entry = await _loaded_entry(hass, registry)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/assign",
            "entry_id": entry.entry_id,
            "purpose": "camera",
            "camera": "camera.door",
            "repository": "tester/door",
        }
    )
    assert (await client.receive_json())["success"]
    await hass.async_block_till_done()
    assert entry.options[CONF_CAMERA_REPOSITORIES] == {"camera.door": "tester/door"}
    assert "lock" in registry.manifests["tester/door"]

    store_client = entry.runtime_data.store.client
    await async_publish_lock(
        store_client, "tester/strange", wrap_vault_key(new_vault_key(), PASSWORD)
    )
    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/assign",
            "entry_id": entry.entry_id,
            "purpose": "backups",
            "repository": "tester/strange",
        }
    )
    assert (await client.receive_json())["error"]["code"] == "not_locked"

    await client.send_json_auto_id(
        {
            "type": "registry_storage/manager/assign",
            "entry_id": entry.entry_id,
            "purpose": "camera",
            "camera": "camera.door",
            "repository": None,
        }
    )
    assert (await client.receive_json())["success"]
    await hass.async_block_till_done()
    assert entry.options[CONF_CAMERA_REPOSITORIES] == {}


@pytest.mark.usefixtures("patch_session")
async def test_ws_needs_admin(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    registry: FakeRegistry,
    hass_read_only_access_token: str,
) -> None:
    """Only administrators can use the manager."""
    await _loaded_entry(hass, registry)
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json_auto_id({"type": "registry_storage/manager/overview"})
    assert (await client.receive_json())["error"]["code"] == "unauthorized"

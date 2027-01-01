"""Resolve integration packages from a GitHub repository's root index."""

from dataclasses import dataclass
from http import HTTPStatus
import json
from pathlib import Path
import re
from typing import TYPE_CHECKING, Any

from aiohttp import ClientError, ClientResponse, ClientTimeout
import annotatedyaml
from awesomeversion import AwesomeVersion

from homeassistant.util.yaml import Secrets

from .profiles import GITHUB
from .upload_archive import VALID_DOMAIN, UploadError
from .upload_package import MAX_TEXT

if TYPE_CHECKING:
    from .base import MarketplaceManager

API_PREFIX = "https://api.github.com/repos/"
INDEX_PATH = "/contents/hapkg-index.json"
MAX_INDEX_BYTES = 1024 * 1024
REQUEST_TIMEOUT = 60
_REPOSITORY = re.compile(
    r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?/[A-Za-z0-9_.-]{1,100}"
)
_FILE_PATH = re.compile(r"(?:[A-Za-z0-9_.-]+/)*[A-Za-z0-9_.-]+\.hapkg")


@dataclass(frozen=True)
class GitHubPackage:
    """An offer bound to the repository and the contents of its index."""

    repository: str
    name: str
    version: str
    title: str
    sha256: str
    notes: str
    url: str

    @property
    def index_url(self) -> str:
        """Return the only permitted update address for this offer."""
        return f"{API_PREFIX}{self.repository}{INDEX_PATH}"

    def preview(self) -> dict[str, str]:
        """Expose only the fields needed to review the package."""
        return {
            "kind": "integration",
            "name": self.name,
            "title": self.title,
            "version": self.version,
            "sha256": self.sha256,
            "notes": self.notes,
        }


def repository_from_link(link: str) -> str:
    """Accept a repository identifier or an exact GitHub repository URL."""
    repository = link.removeprefix("https://github.com/")
    if not _REPOSITORY.fullmatch(repository) or repository.endswith(("/.", "/..")):
        raise UploadError("package_link_invalid")
    return repository


def index_repository(url: str) -> str | None:
    """Recognize the same index on packages already installed from a file."""
    if not url.startswith(API_PREFIX) or not url.endswith(INDEX_PATH):
        return None
    repository = url[len(API_PREFIX) : -len(INDEX_PATH)]
    if repository_from_link(repository) != repository:
        raise UploadError("package_link_invalid")
    return repository


def _validate_asset(repository: str, url: str) -> None:
    prefix = f"{API_PREFIX}{repository}/contents/"
    path = url.removeprefix(prefix)
    if (
        not url.startswith(prefix)
        or len(url) > 2048
        or not _FILE_PATH.fullmatch(path)
        or any(part in (".", "..") for part in path.split("/"))
    ):
        raise UploadError("package_link_invalid_index")


def _parse_index(repository: str, document: Any) -> dict[str, GitHubPackage]:
    if not isinstance(document, dict) or not isinstance(
        entries := document.get("packages"), list
    ):
        raise UploadError("package_link_invalid_index")
    packages: dict[str, GitHubPackage] = {}
    for entry in entries:
        if not isinstance(entry, dict):
            raise UploadError("package_link_invalid_index")
        if entry.get("kind") != "integration":
            continue
        name = entry.get("domain")
        version = entry.get("version")
        title = entry.get("title")
        digest = entry.get("sha256")
        notes = entry.get("notes", "")
        url = entry.get("url")
        if (
            not isinstance(name, str)
            or not VALID_DOMAIN.fullmatch(name)
            or len(name) > MAX_TEXT
            or name in packages
            or not isinstance(version, str)
            or len(version) > 64
            or not version.isprintable()
            or version.strip() != version
            or not AwesomeVersion(version).valid
            or not isinstance(title, str)
            or not title.strip()
            or len(title) > MAX_TEXT
            or not title.isprintable()
            or not isinstance(digest, str)
            or not re.fullmatch(r"[0-9a-fA-F]{64}", digest)
            or not isinstance(notes, str)
            or not isinstance(url, str)
        ):
            raise UploadError("package_link_invalid_index")
        _validate_asset(repository, url)
        packages[name] = GitHubPackage(
            repository, name, version, title, digest.lower(), notes[:5000], url
        )
    return packages


def _repository_token(directory: str, repository: str) -> str | None:
    """Look up just the repository-specific read credential, off the event loop."""
    config = Path(directory)
    try:
        value = Secrets(config).get(
            str(config / "configuration.yaml"),
            f"marketplace_github_read:{repository.lower()}",
        )
    except annotatedyaml.YAMLException:
        return None
    except (OSError, UnicodeError):
        raise UploadError("package_link_unavailable") from None
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,512}", value):
        raise UploadError("package_link_unavailable")
    return value


async def async_get_contents(
    marketplace: MarketplaceManager, repository: str, url: str
) -> ClientResponse:
    """Fetch only a validated contents path, never following a redirect."""
    if repository_from_link(repository) != repository:
        raise UploadError("package_link_invalid")
    if url == f"{API_PREFIX}{repository}{INDEX_PATH}":
        headers = {"Accept": "application/vnd.github.raw+json"}
    else:
        _validate_asset(repository, url)
        headers = {"Accept": "application/vnd.github.raw"}
    configuration = marketplace.configuration
    if configuration.profile == GITHUB:
        credential = await marketplace.hass.async_add_executor_job(
            _repository_token, marketplace.hass.config.config_dir, repository
        )
        credential = credential or configuration.token
        if credential:
            headers["Authorization"] = f"Bearer {credential}"
    try:
        response = await marketplace.session.get(
            url,
            headers=headers,
            allow_redirects=False,
            timeout=ClientTimeout(total=REQUEST_TIMEOUT),
        )
    except (ClientError, TimeoutError, ValueError):
        raise UploadError("package_link_unavailable") from None
    if response.status != HTTPStatus.OK:
        response.release()
        raise UploadError("package_link_unavailable")
    return response


async def async_resolve(
    marketplace: MarketplaceManager, repository: str
) -> dict[str, GitHubPackage]:
    """Read the complete, bounded index before offering any installation."""
    url = f"{API_PREFIX}{repository}{INDEX_PATH}"
    data = bytearray()
    try:
        async with await async_get_contents(marketplace, repository, url) as response:
            async for chunk in response.content.iter_chunked(64 * 1024):
                if len(data) + len(chunk) > MAX_INDEX_BYTES:
                    raise UploadError("upload_too_large", limit=str(MAX_INDEX_BYTES))
                data.extend(chunk)
        return _parse_index(repository, json.loads(data))
    except (ClientError, TimeoutError) as error:
        raise UploadError("package_link_unavailable") from error
    except (ValueError, RecursionError) as error:
        raise UploadError("package_link_invalid_index") from error

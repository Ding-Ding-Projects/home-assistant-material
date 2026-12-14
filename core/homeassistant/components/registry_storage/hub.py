"""Account-level work on a registry: look up an account, list, make and delete repositories.

The registry interface itself (``client.py``) can only push and pull. Listing, making,
describing, changing who can read and deleting whole repositories go through each
registry's own web interface:

- Docker Hub: ``https://hub.docker.com/v2`` with a bearer token obtained by signing in
  with the account name and the access token.
- GitHub: ``https://api.github.com`` container packages with the token itself. A package
  is made by its first upload and starts private; who can read it can only be changed on
  GitHub's own page.
- Any other registry: nothing beyond what the registry interface offers. Its list is the
  repositories used here.

Every failure is a reason code; registry text and tokens never reach logs or exceptions.
"""

import asyncio
from dataclasses import asdict, dataclass, field
from datetime import datetime
import json
import logging
import re
from typing import Any, Final, override
from urllib.parse import quote

import aiohttp

from .const import USER_AGENT, RegistryKind
from .errors import Reason, RegistryError

_LOGGER = logging.getLogger(__name__)

DOCKER_HUB_API: Final = "https://hub.docker.com/v2"
DOCKER_HUB_WEB: Final = "https://hub.docker.com"
GITHUB_API: Final = "https://api.github.com"
GITHUB_WEB: Final = "https://github.com"
HUB_TIMEOUT: Final = 20.0
MAX_PAGES: Final = 20
DESCRIPTION_MAX: Final = 100

# The access token name suggested in the guided sign-in, so the owner can find it later.
TOKEN_NAME: Final = "home-assistant-storage"

# Scopes GitHub reports for a classic token. write:packages implies read:packages.
GITHUB_WRITE_SCOPE: Final = "write:packages"
GITHUB_DELETE_SCOPE: Final = "delete:packages"

_ACCOUNT = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,62}[A-Za-z0-9])?$")
_NAME_PART = re.compile(r"^[a-z0-9]+(?:[._-][a-z0-9]+)*$")


def token_page(kind: RegistryKind | str) -> str | None:
    """The page where a token is made, with what can be filled in already."""
    kind = RegistryKind(kind)
    if kind is RegistryKind.GITHUB:
        return (
            f"{GITHUB_WEB}/settings/tokens/new?description={TOKEN_NAME}"
            "&scopes=write:packages,read:packages,delete:packages"
        )
    if kind is RegistryKind.DOCKER_HUB:
        return "https://app.docker.com/settings/personal-access-tokens"
    return None


def valid_account(name: str) -> bool:
    """Return whether an account name looks like one a registry would accept."""
    return bool(_ACCOUNT.match(name))


def valid_name_part(name: str) -> bool:
    """Return whether the part after ``account/`` is an acceptable repository name."""
    return 2 <= len(name) <= 200 and bool(_NAME_PART.match(name))


@dataclass(frozen=True, slots=True)
class AccountInfo:
    """What a public lookup of an account name found."""

    found: bool
    kind: str | None = None  # "user" or "organization"
    display_name: str | None = None
    joined: str | None = None
    web_url: str | None = None


@dataclass(slots=True)
class RepositoryInfo:
    """One repository as the registry's own interface lists it."""

    name: str  # account/name, lower case, as the registry interface names it
    private: bool | None
    description: str | None = None
    updated_at: str | None = None
    web_url: str | None = None
    pull_count: int | None = None

    def as_dict(self) -> dict[str, Any]:
        """Return a plain dictionary for the WebSocket answer."""
        return asdict(self)


@dataclass(slots=True)
class TokenReport:
    """What the guided sign-in found out about a token, one answer per check."""

    accepted: bool | None = None
    belongs_to_account: bool | None = None
    can_list: bool | None = None
    can_create: bool | None = None
    can_delete: bool | None = None
    scopes: list[str] = field(default_factory=list)
    problem: str | None = None  # a short code, see Capabilities.check_token

    def as_dict(self) -> dict[str, Any]:
        """Return a plain dictionary."""
        return asdict(self)


@dataclass(frozen=True, slots=True)
class Capabilities:
    """What the manager may offer for a registry."""

    list_repositories: bool
    create_repository: bool
    set_visibility: bool
    set_description: bool
    delete_repository: bool
    new_repositories_private: bool | None

    def as_dict(self) -> dict[str, Any]:
        """Return a plain dictionary."""
        return asdict(self)


def _error_for(status: int) -> RegistryError:
    if status == 401:
        return RegistryError(Reason.AUTH_FAILED, status=status)
    if status == 403:
        return RegistryError(Reason.DENIED, status=status)
    if status == 404:
        return RegistryError(Reason.NOT_FOUND, status=status)
    if status == 409:
        return RegistryError(Reason.REJECTED, status=status)
    if status == 429:
        return RegistryError(Reason.RATE_LIMITED, status=status)
    if status >= 500:
        return RegistryError(Reason.UNAVAILABLE, status=status)
    return RegistryError(Reason.REJECTED, status=status)


def _joined(value: object) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value).date().isoformat()
    except ValueError:
        return None


class HubClient:
    """Base class: one registry's account interface."""

    kind: RegistryKind = RegistryKind.OTHER
    capabilities = Capabilities(False, True, False, False, False, None)

    def __init__(
        self,
        session: aiohttp.ClientSession,
        username: str | None = None,
        token: str | None = None,
        *,
        timeout: float = HUB_TIMEOUT,
    ) -> None:
        """Keep the session and the sign-in; nothing is sent yet."""
        self._session = session
        self.username = (username or "").strip()
        self._token = token or ""
        self._timeout = timeout

    @property
    def namespace(self) -> str:
        """The account part of every repository name, lower case."""
        return self.username.lower()

    async def _json(
        self,
        method: str,
        url: str,
        *,
        headers: dict[str, str] | None = None,
        payload: dict[str, Any] | None = None,
        ok: tuple[int, ...] = (200,),
    ) -> tuple[int, Any, dict[str, str]]:
        """Send one request; return status, parsed body and headers, or raise a reason."""
        sent = {
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
            **(headers or {}),
        }
        data: bytes | None = None
        if payload is not None:
            data = json.dumps(payload, separators=(",", ":")).encode()
            sent["Content-Type"] = "application/json"
        try:
            async with asyncio.timeout(self._timeout):
                async with self._session.request(
                    method, url, headers=sent, data=data, allow_redirects=False
                ) as response:
                    status = response.status
                    raw = await response.read()
                    found = {k.lower(): v for k, v in response.headers.items()}
        except TimeoutError:
            raise RegistryError(Reason.TIMEOUT) from None
        except aiohttp.ClientError:
            raise RegistryError(Reason.UNAVAILABLE) from None
        if status not in ok:
            raise _error_for(status)
        body: Any = None
        if raw:
            try:
                body = json.loads(raw)
            except ValueError:
                raise RegistryError(Reason.INVALID_RESPONSE) from None
        return status, body, found

    # Every registry ------------------------------------------------------------

    async def async_lookup_account(self, name: str) -> AccountInfo:
        """Look an account up without signing in. Other registries can't say."""
        return AccountInfo(found=True)

    async def async_check_token(self) -> TokenReport:
        """Check what the token may do on the account interface."""
        return TokenReport()

    async def async_list(self) -> list[RepositoryInfo]:
        """List the account's repositories, or raise when the registry can't."""
        raise RegistryError(Reason.NOT_SUPPORTED)

    async def async_create(
        self, name: str, *, private: bool, description: str | None
    ) -> RepositoryInfo | None:
        """Make a repository. None means it is made by its first upload."""
        return None

    async def async_set_private(self, repository: str, private: bool) -> None:
        """Change who can read a repository."""
        raise RegistryError(Reason.NOT_SUPPORTED)

    async def async_set_description(self, repository: str, description: str) -> None:
        """Change a repository's short description."""
        raise RegistryError(Reason.NOT_SUPPORTED)

    async def async_delete(self, repository: str) -> None:
        """Delete a whole repository and everything in it."""
        raise RegistryError(Reason.NOT_SUPPORTED)

    def web_url(self, repository: str) -> str | None:
        """The repository's own page, when the registry has one."""
        return None

    def settings_url(self, repository: str) -> str | None:
        """The page where who can read it is changed, when it can't be done here."""
        return None

    def _split(self, repository: str) -> tuple[str, str]:
        account, _, name = repository.partition("/")
        if not name or account != self.namespace:
            # Only the signed-in account's own repositories are managed here.
            raise RegistryError(Reason.INVALID_REPOSITORY)
        return account, name


class DockerHubClient(HubClient):
    """Docker Hub's account interface."""

    kind = RegistryKind.DOCKER_HUB
    capabilities = Capabilities(True, True, True, True, True, False)

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        """Start without a Hub session."""
        super().__init__(*args, **kwargs)
        self._bearer: str | None = None

    @override
    async def async_lookup_account(self, name: str) -> AccountInfo:
        """Docker Hub answers a public profile for users and for organizations."""
        if not valid_account(name):
            raise RegistryError(Reason.INVALID_REQUEST)
        account = quote(name.lower(), safe="")
        for path, kind in (
            (f"users/{account}/", "user"),
            (f"orgs/{account}/", "organization"),
        ):
            try:
                _, body, _ = await self._json("GET", f"{DOCKER_HUB_API}/{path}")
            except RegistryError as err:
                if err.reason in (Reason.NOT_FOUND, Reason.AUTH_FAILED, Reason.DENIED):
                    continue
                raise
            body = body if isinstance(body, dict) else {}
            return AccountInfo(
                found=True,
                kind=kind,
                display_name=(body.get("full_name") or body.get("orgname") or None),
                joined=_joined(body.get("date_joined")),
                web_url=f"{DOCKER_HUB_WEB}/u/{account}",
            )
        return AccountInfo(found=False)

    async def _auth(self) -> dict[str, str]:
        if self._bearer is None:
            if not self.username or not self._token:
                raise RegistryError(Reason.AUTH_FAILED)
            _, body, _ = await self._json(
                "POST",
                f"{DOCKER_HUB_API}/users/login/",
                payload={"username": self.username, "password": self._token},
            )
            token = body.get("token") if isinstance(body, dict) else None
            if not isinstance(token, str) or not token:
                raise RegistryError(Reason.INVALID_RESPONSE)
            self._bearer = token
        return {"Authorization": f"Bearer {self._bearer}"}

    @override
    async def async_check_token(self) -> TokenReport:
        """Sign in to Docker Hub with the token and try to list the account's repositories."""
        report = TokenReport()
        try:
            await self._auth()
        except RegistryError as err:
            if err.reason in (Reason.AUTH_FAILED, Reason.DENIED, Reason.REJECTED):
                report.accepted = False
                report.problem = "token_refused"
                return report
            raise
        report.accepted = True
        report.belongs_to_account = (
            True  # Docker Hub signs in by account and token together.
        )
        try:
            await self.async_list()
        except RegistryError as err:
            if err.reason not in (Reason.DENIED, Reason.AUTH_FAILED, Reason.NOT_FOUND):
                raise
            report.can_list = False
            report.can_create = False
            report.problem = "cannot_list"
            return report
        report.can_list = True
        # Docker Hub's sign-in does not say which access a token has; making a
        # repository needs Read & Write, deleting needs Read, Write, Delete. Both are
        # only known when tried, so they stay unknown here.
        report.can_create = None
        report.can_delete = None
        return report

    @override
    async def async_list(self) -> list[RepositoryInfo]:
        """Every repository in the account, public and private."""
        headers = await self._auth()
        found: list[RepositoryInfo] = []
        url: str | None = (
            f"{DOCKER_HUB_API}/repositories/{quote(self.namespace, safe='')}/?page_size=100"
        )
        pages = 0
        while url and pages < MAX_PAGES:
            pages += 1
            _, body, _ = await self._json("GET", url, headers=headers)
            if not isinstance(body, dict):
                raise RegistryError(Reason.INVALID_RESPONSE)
            for item in body.get("results") or []:
                if not isinstance(item, dict) or not isinstance(item.get("name"), str):
                    continue
                name = f"{self.namespace}/{item['name'].lower()}"
                found.append(
                    RepositoryInfo(
                        name=name,
                        private=bool(item.get("is_private")),
                        description=item.get("description") or None,
                        updated_at=item.get("last_updated") or None,
                        web_url=self.web_url(name),
                        pull_count=item.get("pull_count")
                        if isinstance(item.get("pull_count"), int)
                        else None,
                    )
                )
            nxt = body.get("next")
            url = (
                nxt if isinstance(nxt, str) and nxt.startswith(DOCKER_HUB_API) else None
            )
        return found

    @override
    async def async_create(
        self, name: str, *, private: bool, description: str | None
    ) -> RepositoryInfo | None:
        """Make the repository on Docker Hub with the chosen visibility."""
        if not valid_name_part(name):
            raise RegistryError(Reason.INVALID_REPOSITORY)
        headers = await self._auth()
        await self._json(
            "POST",
            f"{DOCKER_HUB_API}/repositories/",
            headers=headers,
            payload={
                "namespace": self.namespace,
                "name": name,
                "description": (description or "")[:DESCRIPTION_MAX],
                "is_private": private,
            },
            ok=(200, 201),
        )
        full = f"{self.namespace}/{name}"
        return RepositoryInfo(
            name=full,
            private=private,
            description=description or None,
            web_url=self.web_url(full),
        )

    @override
    async def async_set_private(self, repository: str, private: bool) -> None:
        """Change who can read it."""
        account, name = self._split(repository)
        await self._json(
            "POST",
            f"{DOCKER_HUB_API}/repositories/{account}/{quote(name, safe='')}/privacy/",
            headers=await self._auth(),
            payload={"is_private": private},
            ok=(200, 201, 204),
        )

    @override
    async def async_set_description(self, repository: str, description: str) -> None:
        """Change the short description shown on Docker Hub."""
        account, name = self._split(repository)
        await self._json(
            "PATCH",
            f"{DOCKER_HUB_API}/repositories/{account}/{quote(name, safe='')}/",
            headers=await self._auth(),
            payload={"description": description[:DESCRIPTION_MAX]},
            ok=(200, 204),
        )

    @override
    async def async_delete(self, repository: str) -> None:
        """Delete the repository and every image in it."""
        account, name = self._split(repository)
        await self._json(
            "DELETE",
            f"{DOCKER_HUB_API}/repositories/{account}/{quote(name, safe='')}/",
            headers=await self._auth(),
            ok=(200, 202, 204),
        )

    @override
    def web_url(self, repository: str) -> str | None:
        """Docker Hub's page for a repository."""
        return f"{DOCKER_HUB_WEB}/r/{repository}"

    @override
    def settings_url(self, repository: str) -> str | None:
        """Docker Hub's settings page for a repository."""
        return f"{DOCKER_HUB_WEB}/repository/docker/{repository}/settings"


class GitHubClient(HubClient):
    """GitHub's container packages interface."""

    kind = RegistryKind.GITHUB
    capabilities = Capabilities(True, True, False, False, True, True)

    def _headers(self) -> dict[str, str]:
        if not self._token:
            raise RegistryError(Reason.AUTH_FAILED)
        return {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

    @override
    async def async_lookup_account(self, name: str) -> AccountInfo:
        """GitHub answers a public profile for users and organizations."""
        if not valid_account(name):
            raise RegistryError(Reason.INVALID_REQUEST)
        try:
            _, body, _ = await self._json(
                "GET", f"{GITHUB_API}/users/{quote(name, safe='')}"
            )
        except RegistryError as err:
            if err.reason == Reason.NOT_FOUND:
                return AccountInfo(found=False)
            raise
        body = body if isinstance(body, dict) else {}
        return AccountInfo(
            found=True,
            kind="organization" if body.get("type") == "Organization" else "user",
            display_name=body.get("name") or None,
            joined=_joined(body.get("created_at")),
            web_url=f"{GITHUB_WEB}/{quote(str(body.get('login') or name), safe='')}",
        )

    @override
    async def async_check_token(self) -> TokenReport:
        """Read who the token belongs to and its scopes."""
        report = TokenReport()
        try:
            _, body, headers = await self._json(
                "GET", f"{GITHUB_API}/user", headers=self._headers()
            )
        except RegistryError as err:
            if err.reason in (Reason.AUTH_FAILED, Reason.DENIED):
                report.accepted = False
                report.problem = "token_refused"
                return report
            raise
        report.accepted = True
        login = body.get("login") if isinstance(body, dict) else None
        report.belongs_to_account = (
            isinstance(login, str) and login.lower() == self.namespace
        )
        if not report.belongs_to_account:
            report.problem = "other_account"
        raw = headers.get("x-oauth-scopes")
        if raw is None:
            # Fine-grained tokens have no scopes header and can't use packages.
            report.problem = report.problem or "fine_grained"
            report.can_list = report.can_create = report.can_delete = False
            return report
        scopes = sorted({part.strip() for part in raw.split(",") if part.strip()})
        report.scopes = scopes
        writes = GITHUB_WRITE_SCOPE in scopes
        report.can_list = writes or "read:packages" in scopes
        report.can_create = writes
        report.can_delete = GITHUB_DELETE_SCOPE in scopes
        if not writes:
            report.problem = report.problem or "missing_write"
        return report

    @override
    async def async_list(self) -> list[RepositoryInfo]:
        """The account's container packages."""
        headers = self._headers()
        found: list[RepositoryInfo] = []
        for page in range(1, MAX_PAGES + 1):
            _, body, _ = await self._json(
                "GET",
                f"{GITHUB_API}/user/packages?package_type=container&per_page=100&page={page}",
                headers=headers,
            )
            if not isinstance(body, list):
                raise RegistryError(Reason.INVALID_RESPONSE)
            for item in body:
                if not isinstance(item, dict) or not isinstance(item.get("name"), str):
                    continue
                owner = item.get("owner")
                login = str(
                    (owner.get("login") if isinstance(owner, dict) else None)
                    or self.username
                ).lower()
                if login != self.namespace:
                    continue
                name = f"{login}/{item['name'].lower()}"
                visibility = item.get("visibility")
                found.append(
                    RepositoryInfo(
                        name=name,
                        private=None if visibility is None else visibility != "public",
                        updated_at=item.get("updated_at") or None,
                        web_url=item.get("html_url")
                        if isinstance(item.get("html_url"), str)
                        and item["html_url"].startswith(GITHUB_WEB)
                        else self.web_url(name),
                    )
                )
            if len(body) < 100:
                break
        return found

    @override
    async def async_create(
        self, name: str, *, private: bool, description: str | None
    ) -> RepositoryInfo | None:
        """GitHub makes a package on its first upload; the lock is that upload."""
        if not valid_name_part(name):
            raise RegistryError(Reason.INVALID_REPOSITORY)
        return None

    @override
    async def async_delete(self, repository: str) -> None:
        """Delete the package and every version in it (needs delete:packages)."""
        _, name = self._split(repository)
        await self._json(
            "DELETE",
            f"{GITHUB_API}/user/packages/container/{quote(name, safe='')}",
            headers=self._headers(),
            ok=(200, 202, 204),
        )

    @override
    def web_url(self, repository: str) -> str | None:
        """GitHub's page for a package."""
        account, _, name = repository.partition("/")
        return f"{GITHUB_WEB}/users/{account}/packages/container/package/{quote(name, safe='')}"

    @override
    def settings_url(self, repository: str) -> str | None:
        """GitHub's settings page for a package, where who can read it is changed."""
        account, _, name = repository.partition("/")
        return f"{GITHUB_WEB}/users/{account}/packages/container/{quote(name, safe='')}/settings"


def hub_for(
    kind: RegistryKind | str,
    session: aiohttp.ClientSession,
    username: str | None = None,
    token: str | None = None,
    *,
    timeout: float = HUB_TIMEOUT,
) -> HubClient:
    """Return the account interface for a registry."""
    kind = RegistryKind(kind)
    if kind is RegistryKind.DOCKER_HUB:
        return DockerHubClient(session, username, token, timeout=timeout)
    if kind is RegistryKind.GITHUB:
        return GitHubClient(session, username, token, timeout=timeout)
    return HubClient(session, username, token, timeout=timeout)

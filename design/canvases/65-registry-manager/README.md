# Canvas 65: container registry manager and guided sign-in

Four interactive boards on two pages, with a title note and a note beside the boards.

| Page | Board | What it shows |
| --- | --- | --- |
| Manage | `ManagerWide.dc.html` | Settings > System > Container registries, wide: accounts, repositories with who can read them, what uses them and their lock, and the details side panel |
| Manage | `ManagerPhone.dc.html` | The same page on a phone: details sheet, delete with the two keys and the slider, a refused delete |
| Manage | `NewRepository.dc.html` | New repository: name checked as you type, private or public, what uses it, then the four steps as they finish |
| Sign in | `GuidedSignIn.dc.html` | The guided sign-in in seven steps: registry, account name, access token, checks, password, repository, done |

## Rules the boards carry

- Every account this system signed in to has a card with its registry, its state (signed in, sign
  in again, not loaded) and how many repositories it has.
- The repository list comes from the registry itself (Docker Hub repositories, GitHub container
  packages). A registry that cannot list repositories shows the ones used here.
- Each row says who can read it (private or public), what uses it here (default, backups, a
  camera), and its lock: locked by this system, locked with another password, or no lock.
- New repository: the account part of the name is fixed; the rest is checked as you type. Private or
  public is chosen with what each means. The lock is written with the password already set, so it is
  never typed again. GitHub packages are made by the first upload and start private.
- Make public or private and Edit description work where the registry allows it (Docker Hub). On
  GitHub the button opens the package's own settings page.
- Delete is off while a repository is the default, holds the backups or a camera. Otherwise it
  needs the two keys and the slider, never typing. A refused delete says why and that nothing was
  deleted.
- The guided sign-in looks the account up first, then gives numbered steps for making an access
  token with the exact permissions, then shows each check one by one. The registry account password
  is never asked for; the token is typed only into the sign-in.
- The search field has the regular expression builder, like every search field.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`:
ManagerWide `docker_hub`, `github`; ManagerPhone `list`, `detail`, `delete`, `refused`, `deleted`;
NewRepository `form`, `taken`, `creating`, `done`; GuidedSignIn one value per step. Turning
`motion` off, or a reduced-motion preference, stops every animation.

## Motion

Steps rise in, the New repository button glows softly, checks tick in one after another, the keys
turn with a spring and the slider fills as both keys are turned.

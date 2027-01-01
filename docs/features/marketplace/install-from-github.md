# Install an integration from GitHub

In **Marketplace → Discover**, select **Install from GitHub**. Paste a repository home URL such as `https://github.com/example/integrations` or the short form `example/integrations`. Use **Find packages**. If multiple packages are available, choose one. Check the repository, domain, version, notes and checksum. Choose **Review installation** and then **Trust and install** only if you trust the publisher. Installed code runs inside Home Assistant.

This route needs administrator access and acceptance of the Marketplace warning. An integration install requests a Core restart. Restart when convenient, then set up the new integration under **Settings → Devices & services**. The installer never restarts your home. It does not provision Supervisor apps. Use the existing file or regular repository options for sources without a package index.

## Private access

Do not put a password, access token, query or fragment in the link. The default GitHub profile can use the server’s connected account when it has repository contents read access. A public-only authorization cannot read a private repository.

For least-privilege private access an administrator can configure a repository-specific value in the server’s existing `secrets.yaml`. Use the key `marketplace_github_read:example/integrations`, substituting the lower-case owner and repository, and a fine-grained GitHub token limited to **Contents: Read** for that repository. Keep the value out of the package, index, browser, issue tracker and logs. Protect the configuration and backups. Never grant write access for package downloads. Alternate download profiles do not receive the GitHub credential.

The server fetches only directly from `api.github.com`, with redirects disabled. An unavailable repository may mean the index is missing, permissions are insufficient or the API has rate limited the request. Check the configured account or server permission before retrying.

## Publisher contract

Publish `hapkg-index.json` at the root of the default branch. The document contains a `packages` array. Each integration has the following fields.

| Field | Value |
| --- | --- |
| kind | `integration` |
| domain | The custom integration domain |
| title | A human-readable name |
| version | The exact version in both manifests |
| url | `https://api.github.com/repos/example/integrations/contents/packages/example.hapkg` |
| sha256 | The 64 hexadecimal characters of the SHA-256 digest of the complete archive |
| notes | Optional text describing the changes |

Follow the [package format](install-a-package.md). Set the package update URL to `https://api.github.com/repos/example/integrations/contents/hapkg-index.json`. Use the same owner and repository in the package source. Publish the index and archive together, with a higher version for each update. A checksum identifies the bytes offered by the publisher. It cannot establish that the publisher is trustworthy.

## How updates work

The server rechecks the selection before installing and compares the downloaded archive with the chosen digest. It also checks each file, source, identity, manifest version and update address. The normal checks for built-in integrations and user-owned files still apply.

Under **Marketplace → Installed**, turn automatic updates off to review future versions first. New installations default to automatic updates. Scheduled package checks use the same repository restriction as installation. If an update is available, its files are checked before replacement. Failed downloads leave the installed files in place. Restart Core when the update indicates that it is required.

## Component preview

The images below show the built package component at 680 and 360 CSS pixels with the Home Assistant theme and fictional package metadata. They were rendered in isolated Edge sessions with a test WebSocket provider. No real account was used. The source is 01ab8cdd7, with English and Cantonese translations.

![Reviewing a fictional package in English](link-preview.png)

![Reviewing a fictional package in Cantonese](link-preview-yue.png)

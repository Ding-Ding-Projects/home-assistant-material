# HTTP API collections

This category contains importable Postman collections and source-derived guidance for HTTP APIs in this project.

| Collection or guide | Coverage | State |
| --- | --- | --- |
| [Home Assistant Core backup HTTP API collection](../backups/backup-api.postman_collection.json) | Core backup download and upload, plus the three onboarding-only backup routes | Authored from the registered HTTP views; not executed against a live instance |
| [Master Postman collection](../../postman/home-assistant-material.postman_collection.json) | The same verified backup request group, embedded as the first recorded API category | Initial category entry only; the complete project API inventory remains unfinished |

## Import and use

Import either JSON file into Postman. Set `base_url` to the intended Home Assistant address. The collection contains an empty `access_token` variable for authenticated administrator routes, plus `agent_id` and `backup_id` values. Keep the token in a private local environment. Do not sync it, include it in exported collections, or share Postman history that contains it.

The authenticated routes use the normal Home Assistant bearer token. The onboarding routes explicitly disable Postman authentication because the source registers them as unauthenticated views before onboarding completes. Those routes stop working after onboarding is complete. Use them only on a trusted network.

The default base address uses loopback for local development. Use a certificate-validated HTTPS address for any non-loopback connection. Never send bearer tokens, protected backup passwords, or archive contents over unencrypted HTTP.

## Endpoint provenance and behavior

The collection is limited to HTTP views registered by `core/homeassistant/components/backup/__init__.py` and `core/homeassistant/components/backup/onboarding.py`:

| Method | Path | Access | Source behavior |
| --- | --- | --- | --- |
| `GET` | `/api/backup/download/{backup_id}` | Authenticated administrator; requires the `agent_id` query parameter | Streams a tar archive. A protected backup may use an optional `password` query parameter in the server API. The shared collection omits that field to avoid storing credentials in a URL. |
| `POST` | `/api/backup/upload?agent_id={agent_id}` | Authenticated administrator; one or more `agent_id` query values | Reads the first multipart part as the backup archive and returns HTTP 201 JSON containing `backup_id`. |
| `GET` | `/api/onboarding/backup/info` | Unauthenticated, only while onboarding is incomplete | Returns `backups`, backup manager `state`, and `last_action_event`. |
| `POST` | `/api/onboarding/backup/upload?agent_id={agent_id}` | Unauthenticated, only while onboarding is incomplete | Reuses the Core upload handler and returns HTTP 201 JSON containing `backup_id`. |
| `POST` | `/api/onboarding/backup/restore` | Unauthenticated, only while onboarding is incomplete | Accepts JSON with required `backup_id` and `agent_id`, plus optional restore settings. A successful restore returns HTTP 200 with an empty body. This operation changes instance state. |

Source references: [`backup/http.py`](../../../core/homeassistant/components/backup/http.py) and [`backup/onboarding.py`](../../../core/homeassistant/components/backup/onboarding.py). The pointer settings and pointer actions are WebSocket commands registered by `pointer_websocket.py`, not HTTP routes, so they are deliberately excluded from this HTTP collection.

## Safe operation

- Use an actual administrator token only in a private, local Postman environment. Do not place it in this collection, a shared environment, a URL, an exported file, or a shared request history.
- Use a trusted instance and certificate-validated HTTPS for non-loopback requests. The onboarding routes have no bearer authentication while onboarding remains incomplete, so they must never be exposed to an untrusted network.
- Downloading a protected backup can require the `password` query parameter. The server API accepts that value in the URL; URLs may appear in history and logs. The collection does not include a stored password. If a protected download is necessary, use a disposable local setup and clear the request history afterward.
- Restoring changes Home Assistant data. Do not send the onboarding restore request to a production instance as a way to explore the API. Use a disposable or independently recoverable instance and deliberately selected backup.
- Uploading a file returns a backup identifier, but does not by itself prove a cloud copy is restorable or that a local archive was removed. Pointer conversion is a separate opt-in workflow and is not represented by HTTP routes here.

## Postman file selection and local privacy

The file fields in these collections are empty. Importing either collection does not select or upload a backup file. To send an upload request, choose a file stored on the local computer for that request. Postman stores a selected local file path relative to its working directory. Avoid backup names and folder names that disclose sensitive information.

When signed in, Postman request History syncs across devices. If a selected local path is sensitive, do not share or sync the related request or history data. Postman's documentation does not establish whether the selected local path appears in synced request history or whether local file bytes appear there, so this guide makes no claim either way. Do not assume that backup bytes are automatically synced.

Postman documents that collection, environment, and global variable values are local and not synced by default; sharing a variable value is a separate action that syncs it to Postman Cloud. Avoid placing a sensitive local path in a value that will be shared.

Postman also offers a separate, explicit action to upload a file to a Postman team for shared requests and cloud runs. Do not use that action with a real backup without a separate privacy decision. It is distinct from selecting a local file for one request.

## Postman web app file retention

When a local file is selected in the Postman web app, Postman creates an extra local copy under `~/Postman/files/<random-name>`. If the Postman Desktop Agent is used, Postman can also sync the selected file into the configured desktop working directory. Do not treat this Desktop Agent behavior as proof that ordinary local file selection uploads backup bytes to Postman Cloud.

The Postman documentation does not say whether clearing request History removes these extra local copies. Manage and remove the copy from the local file system separately after use. Avoid real backup files in the Postman web app unless the extra copy can be managed and removed afterward.

Official Postman documentation:

- [Send request parameters and body data](https://learning.postman.com/docs/use/send-requests/create-requests/parameters/)
- [Navigate Postman and request History](https://learning.postman.com/docs/getting-started/basics/navigating-postman)
- [Upload files for shared requests and cloud runs](https://learning.postman.com/docs/use/send-requests/create-requests/test-data/)
- [Store and reuse values using variables](https://learning.postman.com/docs/use/send-requests/variables/variables/)
- [Set the Postman working directory](https://learning.postman.com/latest-v-12/docs/getting-started/installation/settings/working-directory/)

## Evidence and limits

The collection contents were transcribed from the registered view source and their declared request/response behavior. No request was executed against a live instance, no Postman import was performed, and no restore, upload, or download runtime behavior is claimed as verified.

This is one bounded category entry, not the complete API inventory. Supervisor APIs, other component APIs, and WebSocket commands remain outside these files. Add each applicable category with its own collection and update the master collection when those inventories are authored.

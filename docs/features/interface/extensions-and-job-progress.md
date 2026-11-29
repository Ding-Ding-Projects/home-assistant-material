# Extensions page and progress for app jobs

Built in batch 48.

## Extensions

A page for dashboard resources and custom panels with **recorded consent**: each one is listed
with what it is, and a person's consent is recorded before it is used. Running a resource or a panel
means running code in the browser, so consent matters. Consent is a record, not a sandbox.

In storage mode an administrator can disable a dashboard resource under **Settings → Extensions**. Disabling keeps its URL, type, identity, uploaded file and consent record. Dashboard clients receive only active resources. Reload open tabs to clear code and styles they already loaded. To restore a resource, choose **Enable** and review its permissions. Canceling leaves it disabled. Resources saved before this setting was introduced remain enabled. YAML resources continue to be managed in configuration.

## Progress for app jobs

Progress shows the failed step, a Start again button and Copy details. Not built: resuming a job
part way, because the Supervisor cannot.

## Limits and failure modes

- Check what Copy details contains before pasting it anywhere.
- Start again restarts the job from the beginning.

## How it was verified

The original extensions and job progress implementation was unit tested. The persistent enable and disable controls have no recorded runtime or browser verification.

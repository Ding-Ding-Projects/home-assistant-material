# Sign out devices and revoke script access

Open **Profile → Security**. Each list scrolls independently. Search for a device or script name, client address, IP address, or recorded date. Use the pattern button beside the field to build a regular expression, or enter one directly, such as `/^kitchen/i`. An invalid or unsafe expression disables batch actions.

## End selected sessions

Check individual rows or use **Select results** to check every matching session except this browser. Changing the search clears the selection. Review the count and names before confirming **Log out selected**. The row menu still controls expiration and individual removal.

**Log out all others** keeps this browser signed in. **Log out all** includes this browser, which signs out last. Both use the entire loaded session list, including rows outside the filter. Neither action revokes script access.

## Retire script access

In **Access tokens for scripts**, use **Revoke selected** or **Revoke all**. The latter includes entries outside the filter. Revocation is permanent. Update any scripts that rely on these tokens before revoking them. Individual deletion and creation remain available.

## Check the result

If only some removals succeed, the remaining unsuccessful entries stay selected for retry and this browser stays connected. Review the refreshed list before retrying. Searches use metadata only. Selection stays in memory and is cleared when switching accounts.

Component tests use synthetic records and simulated authentication calls. They do not revoke real access.

## Sample views

![Five matching sessions selected](../../screenshots/profile-security/sessions.png)
![Script list at 320 pixels](../../screenshots/profile-security/scripts.png)

These views use sample data and a test-only startup shim. See the [browser notes](../../../design/profile-security-lists.md).

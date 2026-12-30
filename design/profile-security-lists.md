# Profile security lists

The two Lit cards share one responsive list. Keep the search and selection controls above the scrolling rows, and keep whole-list actions below them. Use a native list of checkboxes so keyboard users can also reach each row's menu or delete button. Tab moves between controls and Space toggles a checkbox.

The mixed checkbox selects matching, removable entries. Changing the query clears selection. The current session stays visible and disabled. Show counts, review the exact targets before mutation and leave unsuccessful entries selected. Only the explicit all-sessions action can sign out this browser.

## Browser observations

The screenshots in [the security guide](../docs/features/access/session-lists.md) show synthetic data from the compiled demo at 100% scale, English, light theme. The session image shows five selected matches at a 1200 px viewport. The script list shows the 320 px layout. The two lists each contained 18 rows and scrolled vertically at 320, 360 and 1200 px, with no horizontal overflow.

The browser ran on an isolated hidden desktop. The demo startup chunk requested CommonJS polyfills in Chrome, so the test supplied an in-memory stub for those imports. The security chunk was unchanged (SHA-256 `5B9F242FFB3B39A45EE359AF69F5F56D3BA592E94ED1ED59060A42B9CEA1528F`). This checks layout and interactions only. Unmodified startup, live revocation, other scales, languages and dark mode still need browser verification.

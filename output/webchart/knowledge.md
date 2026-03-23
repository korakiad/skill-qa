# CHTM (Metastock Web Chart) — Known Issues

### Chart overlay intercepts toolbar button clicks
- **Found:** 2026-03-21
- **Last triggered:** 2026-03-22
- **Category:** intermittent
- **Symptom:** `playwright-cli click <ref>` fails with `"<div class='overlay'> intercepts pointer events"` on toolbar buttons that physically overlap the chart canvas area — typically Compare, Seasonality, and unit dropdown buttons (bbl, lb, L) on the Y-axis.
- **Context:** Happens after the chart re-renders with data (e.g. after changing symbol). Does NOT happen on initial page load before chart renders. Root cause: the chart's mouse interaction overlay (`div.overlay` inside `div.chart-host-content`) captures pointer events for crosshair/drawing/zoom.
- **Workaround:** `playwright-cli eval "el => el.click()" <ref>` — native DOM `.click()` bypasses Playwright's pointer-event hit-testing.

### Save As dialog has a conditional second confirmation
- **Found:** 2026-03-22
- **Last triggered:** 2026-03-22
- **Category:** conditional-flow
- **Symptom:** Clicking OK in the "Save as..." dialog does not close the flow when the filename already exists. A second dialog appears: `"File name already exists. Do you want to replace it?"` with its own OK/Cancel buttons and new refs.
- **Context:** Triggered by Save as... in the Workspace toolbar when saving with a name that already exists. Additional trap: the OK button may lack `[cursor=pointer]` while only Cancel has it. The parent container holds both "OK" and "Cancel" text, so Playwright resolves to `getByText('OK Cancel')` — ambiguous. Always target the deepest element with `[cursor=pointer]` whose text is exactly "OK".
- **Workaround:** After clicking OK in any dialog: re-snapshot, check if a dialog iframe is still present, if yes find and click the new OK button with `[cursor=pointer]`. Repeat until no dialog iframe remains. Prevention: when the test case doesn't require overwriting, append a unique suffix (e.g. timestamp) to avoid the replace dialog.

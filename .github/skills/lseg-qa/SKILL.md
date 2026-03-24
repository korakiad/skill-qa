---
name: lseg-qa
description: Domain knowledge for testing LSEG Workspace sub-apps — iframe architecture, frame discovery, observation patterns, and knowledge evolution
---

# LSEG Workspace QA — Agent-Driven Testing

Test any LSEG Workspace sub-app using `playwright-cli`. No test scripts — you ARE the test framework.

**Prerequisite:** `playwright-cli` skill must be available.

## LSEG Workspace Architecture

Every LSEG Workspace app shares the same **Layout Shell**. See [references/layout-shell.md](references/layout-shell.md) for the full structure.

The key thing you need to know:

```
iframe (e2) → iframe (f1) → iframe (f4)     ← Workspace infrastructure
  └── Layout Shell (f9)                       ← Shared across ALL apps
      ├── Bookmark Bar        (optional, per-user)
      ├── Navigation Bar      (MARKETS, COMPANY, NEWS, CHARTING, ...)
      ├── Workspace Toolbar   (Home, Alerts, Help, Save, App Menu)
      └── Content Area
          └── iframe           ← ★ SUB-APP starts here
```

- **3 iframes deep** before you reach the Layout Shell
- **1 more iframe** inside the Content Area to reach the sub-app
- Shell structure is the same for CHTM, SWPR, and every other sub-app
- Frame ref numbers (f9, f12, etc.) **change between sessions** — always discover, never hardcode

## Authentication

All LSEG Workspace apps share the same auth. Use persistent browser:

```bash
playwright-cli open <APP_URL> --browser=chrome --headed --persistent
```

If login is required, ask the user to login manually, then continue.

## Finding the Sub-App Frame

The sub-app lives inside the Content Area iframe. Discover it:

```bash
playwright-cli snapshot
```

Look for the iframe inside the Content Area — the sub-app content (buttons, inputs, charts) will be nested there. The ref prefix of that iframe is what you'll use for all interactions (e.g. `f12eXX` for CHTM).

If you need the full frame tree:

```bash
playwright-cli run-code "async page => {
  function mapFrames(frame, depth) {
    var result = { name: frame.name() || '(main)', url: frame.url().substring(0, 80), depth: depth, children: [] };
    frame.childFrames().forEach(function(c) { result.children.push(mapFrames(c, depth + 1)); });
    return result;
  }
  return mapFrames(page.mainFrame(), 0);
}"
```

## Observing the App

You have two observation channels:

| Channel | Tool | Sees | Blind to |
|---------|------|------|----------|
| **Structural** | `playwright-cli snapshot` | DOM elements — buttons, text, ARIA roles | Visually rendered content (canvas, WebGL) |
| **Visual** | `playwright-cli screenshot` | Everything the user sees | Element refs, roles, states |

Not all sub-apps render the same way. Some are fully DOM-based, some use canvas for partial content (e.g. charting). Discover how the app works from your first snapshot — if key content is missing from the DOM but visible in a screenshot, the app uses non-DOM rendering for that area.

After any action that changes the UI, if your snapshot is missing something you expect — **re-snapshot once** before concluding it doesn't exist. Absence in a snapshot is not evidence of absence in the DOM — the app may still be rendering.

---

## Knowledge Evolution

You don't need a separate "discovery" phase. Knowledge emerges from testing:

```
You test App X → encounter a trap (silent failure, architectural quirk)
  → Add it to output/<slug>/knowledge.md
  → Next agent testing App X reads it → doesn't repeat the mistake
```

Only document **technology choices** that won't change in a single PR:
- iframe nesting patterns specific to an app
- Canvas-based rendering that blocks DOM queries
- ARIA-only components where querySelector fails
- Cross-frame isolation (dialogs in separate frames from content)

Don't document button positions, menu items, feature locations, or anything the agent can see from a snapshot.

### knowledge.md Schema

Each issue in `output/<slug>/knowledge.md` must follow this structure:

```markdown
### <Issue Title>
- **Found:** <ISO date>
- **Last triggered:** <ISO date or "never">
- **Category:** intermittent | conditional-flow | architectural
- **Symptom:** <exact error message or observable behavior to pattern-match>
- **Context:** <where this happens — dialog title, element type, preceding action>
- **Workaround:** <what to do>
```

### Issue Categories

| Category | Meaning | Agent behavior |
|----------|---------|----------------|
| `intermittent` | Sometimes happens, depends on app state | Try standard approach first. Apply workaround only if the symptom matches. |
| `conditional-flow` | Always happens under a specific condition | Check the condition before acting. Not a workaround — correct automation. |
| `architectural` | Permanent app constraint (e.g. canvas rendering) | Always apply. Won't change without a major rewrite. |

### Staleness Rules

Staleness is based on `last_triggered`, not `found`:

| Age since last triggered | Behavior |
|--------------------------|----------|
| < 14 days | **Active** — apply per category rules |
| 14–30 days | **Aging** — apply, but log a warning in the report |
| > 30 days | **Stale** — skip the workaround, try standard. If it fails with the same symptom, refresh `last_triggered`. If it passes, the issue may be fixed — note in report. |

When a workaround fires, always update `last_triggered` in knowledge.md.

---

## Interaction Fallbacks

When an action doesn't produce the expected result, don't mark it as failed after trying only one interaction method. Try alternatives:

1. **Left-click** (default)
2. **Double-click** — lists, file items, tree nodes often require this
3. **Right-click** → context menu — some actions are only available through context menus
4. **Keyboard** — Enter, Space, or shortcut keys after focusing the element

Only mark a step as failed after exhausting reasonable interaction paths. Document which method worked — this becomes knowledge for future runs.

---

## Rules

**Don't:**
- Trust a single snapshot after a DOM-mutating action — if something expected is missing, re-snapshot before concluding it doesn't exist
- Write test scripts — you ARE the framework
- Hardcode frame paths — discover from snapshot
- Run `playwright-cli --help` — the playwright-cli skill has everything with context and gotchas
- Blindly switch to `function()` when you get a syntax error — check quote escaping first. Nested arrow functions inside run-code strings can cause shell parsing issues, but arrow functions themselves work fine.

**Do:**
- Test in the sub-app frame — not the Layout Shell
- Use screenshot to verify non-DOM content — snapshot can't see inside canvas or WebGL

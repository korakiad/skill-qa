# LSEG Workspace Layout Shell

Every LSEG Workspace sub-app is wrapped in the same Layout Shell. This structure is shared across CHTM (webchart), SWPR (swap calculator), and all other sub-apps.

## Frame Nesting

```
Page
└── iframe                        ← Layer 1
    └── iframe                    ← Layer 2
        └── iframe                ← Layer 3
            └── Layout Shell      ← ★ Shared UI starts here
                ├── Bookmark Bar          (optional — user-configured per account)
                ├── Navigation Bar        (MARKETS, COMPANY, NEWS, CHARTING, ...)
                ├── Workspace Toolbar     (Home, Alerts, Quick search, Help,
                │                          Add Panel, Share, Save as, App Menu)
                └── Content Area
                    └── iframe            ← ★ Sub-app starts here
                        └── (app-specific content)
```

- **3 iframes** before the Layout Shell
- **1 more iframe** inside Content Area before the sub-app
- Total: **4 iframes** from page to sub-app content

## What's in the Shell

### Bookmark Bar (optional)

User-configured bookmarks. Different per account — not part of the app. Agent should ignore this bar.

### Navigation Bar

Top-level categories: MARKETS, COMPANY, NEWS, CHARTING, PORTFOLIO MANAGEMENT, SEARCH TOOLS, SUSTAINABILITY.

These navigate between different Workspace areas. Not relevant to sub-app testing.

### Workspace Toolbar

| Element | Description |
|---------|-------------|
| Workspace | Workspace selector |
| Home | Return to home |
| Bookmark area | Shows current app name and code (e.g. "Chart (MetaStock)" / CHTM) |
| Alerts | Notification alerts |
| Quick search | Global search |
| Help | Help panel |
| Add Panel | Add new panel to workspace |
| Share via MS Teams | Share current view |
| Save as... | Save workspace layout |
| App Menu | App-specific menu |

### Content Area

The actual sub-app lives here, inside one more iframe. This is where all testing happens.

## What This Means for Testing

1. **Test inside the sub-app frame, not the Shell.** The Shell is shared infrastructure — it's not what you're testing (unless specifically asked to test Shell accessibility).

2. **Frame refs change every session.** The Shell might be `f9`, the sub-app might be `f12` — these numbers are not stable. Always discover via snapshot.

3. **axe-core goes in the sub-app frame.** Don't inject it at page level — you'll scan the entire Shell unnecessarily.

4. **Keyboard navigation crosses frame boundaries.** When testing Tab order, be aware that Tab may move focus from the sub-app into the Shell toolbar. This is expected browser behavior, not a bug.

5. **Some dialogs spawn in the Shell frame, not the sub-app frame.** If you can't find a dialog in the sub-app after triggering it, check the Shell frame or other sibling frames.

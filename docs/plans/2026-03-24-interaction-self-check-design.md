# Interaction Self-Check Design

**Date:** 2026-03-24
**Status:** Approved
**Problem:** Agent defaults to left-click for all interactions, never reasons about interaction type, and fails steps that require double-click, right-click, or keyboard input.

## Evidence

From Copilot session `cf06446e` (Run Test On Mock JSON, 2026-03-24):

- **Step 10** (open saved chart): Agent tried left-click through App Menu > Saved CHTM > DOM search, then gave up. Never tried double-click, right-click, Enter, or My Files navigation.
- The terms "right-click" and "double-click" appear **zero times** in agent reasoning during execution — only after user asked why.
- Agent pattern: snapshot → find ref → left-click → if fail, try different locator (still left-click) → give up.

## Root Cause

Agent never has a "thinking step" about **which interaction method** to use. It goes straight from finding an element ref to clicking it.

## Solution

Add an **interaction self-check** to `qa-regression.agent.md` step 6c. Before interacting with any element, the agent must state:

```
- Element: [ref + role/type from snapshot]
- Chosen method: [click / dblclick / right-click / keyboard]
- Why: [reason based on element role and context]
- Fallback plan: [ordered alternatives if chosen method fails]
```

Then work through the fallback plan before marking a step as failed.

## What We Did NOT Add

- **No static role → interaction mapping table** — the snapshot already provides role/aria data each time; agent should derive interaction type from live snapshot, not a maintained lookup.
- **No changes to SKILL.md** — the existing Interaction Fallbacks section remains as reference; enforcement happens in the agent workflow.
- **No explicit retry loop** — the self-check's fallback plan naturally drives the agent to try alternatives.

## Validation

Re-run test case CHTM_UNIT_CONVERSION_PERSISTENCE_001. Success criteria:
- Agent states interaction plan before each interaction
- Step 10: Agent tries at least 2 different interaction methods before marking fail
- Agent reasoning includes terms like "dblclick", "right-click", "Enter" where appropriate

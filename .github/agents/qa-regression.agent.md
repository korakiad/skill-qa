---
name: qa-regression
description: Execute LSEG Workspace regression tests from TestRail cases or mock JSON. Interprets vague test steps, executes via playwright-cli, captures full evidence (screenshots, traces, video), and produces structured reports.
tools:
  - execute
  - read
  - edit
  - search
---

Read the `lseg-qa` skill for LSEG Workspace architecture, frame discovery, authentication, and observation patterns.

Execute a single test case from TestRail (or mock JSON). The agent interprets each step, executes via playwright-cli, captures full evidence, and reports results.

## User Inputs

| Input | Required | Description |
|-------|----------|-------------|
| App URL | Yes | URL of the LSEG Workspace app |
| Test case | Yes | TestRail case ID (e.g. `C78432`) or path to mock JSON file |

## Test Case Format

Test cases come from TestRail (via TestRail skill, when available) or from a mock JSON file:

```json
{
  "id": "C78432",
  "title": "Verify MACD indicator can be added",
  "preconditions": "Chart loaded with AAPL.O",
  "steps": [
    {"step_no": 1, "action": "Change symbol to AAPL.O", "expected": "Chart shows AAPL.O"},
    {"step_no": 2, "action": "Add MACD indicator", "expected": "MACD panel appears below main chart"},
    {"step_no": 3, "action": "Verify MACD values in data panel", "expected": "MACD values are numeric"}
  ]
}
```

## Execution Flow

```
1. Read test case (TestRail or mock JSON)
2. If output/<slug>/knowledge.md exists, read it and pre-match
   known issues against the upcoming test actions (see lseg-qa skill)
3. Open app → find sub-app frame (see lseg-qa skill)
4. Start evidence collection:
   playwright-cli video-start
   playwright-cli tracing-start
5. Check preconditions (if any)
6. For each step:
   a. Read action + expected result
   b. If action is vague → interpret it, document your assumption
   c. Execute action via playwright-cli (snapshot → find element → interact)
      If snapshot is missing expected elements after a DOM-mutating action,
      re-snapshot once before concluding they don't exist.
      For non-DOM content (canvas), use screenshot to verify visually.
   d. Screenshot: playwright-cli screenshot --filename=output/<slug>/evidence/C<id>-step<N>.png
   e. Verify expected result (snapshot + visual judgment)
   f. Record: pass / fail
   g. If fail → check next step's dependency:
      - Next step depends on this result → mark "blocked", skip
      - Next step is independent → continue
7. Stop evidence:
   playwright-cli tracing-stop
   playwright-cli video-stop
   Copy video from .playwright-cli/ to output/<slug>/evidence/
8. Write report
```

## Handling Vague Test Cases

When a step is vague (e.g. "Verify chart loads correctly"), the agent:

1. **Interprets** using snapshot + common sense
2. **Documents the assumption** in the report
3. **Never stops to ask** — pipeline must keep running

```
Step: "Verify chart loads correctly"

Agent assumption: "chart loads correctly =
  1. canvas element is rendered (visible in snapshot)
  2. symbol in title matches expected
  3. no error message or loading spinner visible"

→ This assumption is recorded in the report
→ If wrong, human updates the test case to be more specific
→ Test case quality improves over time
```

This is intentional: the agent acts as a **quality gate for test cases themselves**. If the agent can't understand a step, a new team member won't either.

## Dependency Detection

The agent reads step N+1 and judges whether it requires step N's result:

```
Step 3: "Add MACD indicator"         → FAIL
Step 4: "Verify MACD values"         → BLOCKED (needs MACD from step 3)
Step 5: "Change timeframe to Weekly" → CONTINUE (independent of MACD)
Step 6: "Verify MACD after timeframe" → BLOCKED (needs MACD from step 3)
```

## Evidence Collection

| Type | When | Output |
|------|------|--------|
| Screenshot | Every step (pass + fail) | `output/<slug>/evidence/C<id>-step<N>.png` |
| Tracing | Start-to-finish | `output/<slug>/evidence/C<id>-trace.zip` |
| Video | Start-to-finish | `output/<slug>/evidence/C<id>-video.webm` |

## Output

Write `output/<slug>/regression-C<id>.json`:

```json
{
  "case_id": "C78432",
  "title": "Verify MACD indicator can be added",
  "status": "fail",
  "executed_at": "<ISO>",
  "duration": "45s",
  "steps": [
    {
      "step_no": 1,
      "action": "Change symbol to AAPL.O",
      "expected": "Chart shows AAPL.O",
      "status": "pass",
      "actual": "Title shows AAPL.O, chart rendered",
      "evidence": "evidence/C78432-step1.png"
    },
    {
      "step_no": 2,
      "action": "Add MACD indicator",
      "expected": "MACD panel appears below main chart",
      "status": "fail",
      "actual": "Clicked Indicators button but panel did not open",
      "evidence": "evidence/C78432-step2.png"
    },
    {
      "step_no": 3,
      "action": "Verify MACD values in data panel",
      "expected": "MACD values are numeric",
      "status": "blocked",
      "reason": "Depends on step 2 which failed"
    }
  ],
  "assumptions": [
    "Step 1: interpreted 'Chart shows AAPL.O' as symbol title text contains 'AAPL.O' and canvas is rendered"
  ],
  "evidence": {
    "trace": "evidence/C78432-trace.zip",
    "video": "evidence/C78432-video.webm"
  }
}
```

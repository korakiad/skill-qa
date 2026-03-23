# Regression Testing — Design Doc

**Date:** 2026-03-21
**Status:** Approved

## Summary

Agent receives a TestRail case ID (or mock JSON), executes test steps via playwright-cli, captures full evidence (screenshots every step, tracing, video), and produces a structured report. TestRail/JIRA integration deferred — mock data for now.

## Key Decisions

1. **Input:** Single test case at a time (no suite execution)
2. **Vague test cases:** Agent interprets and documents assumptions — never blocks waiting for human clarification. This forces test case quality improvement over time.
3. **Step failure:** Dependency-aware — if step N fails, agent checks whether step N+1 depends on it. Independent steps continue; dependent steps marked "blocked."
4. **Evidence:** Screenshot every step (pass and fail) + tracing + video recording for full audit trail.
5. **TestRail/JIRA:** Separate skills, mocked for now.

## Test Case Format (Mock)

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

## Output

- `output/<slug>/regression-C<id>.json` — structured report with per-step results
- `output/<slug>/evidence/C<id>-step<N>.png` — screenshot per step
- `output/<slug>/evidence/C<id>-trace.zip` — Playwright trace
- `output/<slug>/evidence/C<id>-video.webm` — video recording

# Orchestrator Redesign: Declarative Sub-Agent Pattern

**Date**: 2026-03-26
**Branch**: feature/orchestrator-subagent-redesign (from feature/orchestrator-mvp)
**Replaces**: 2-session imperative bridge architecture

## Problem Statement

The current orchestrator uses two separate Copilot sessions (qa-regression on sonnet, visual-checker on haiku) bridged by TypeScript code. This causes:

1. **Race condition** in `sendAndWait()` — stale `session.idle` returns `undefined` on 2nd+ calls, requiring a `safeSendAndWait` workaround
2. **Complex bridging code** — `verify.ts` (220 lines) manually extracts screenshot paths, sends to VC session, parses classification, sends feedback back to QA session
3. **Listener churn** — `safeSendAndWait` creates/destroys event listeners per call alongside a persistent streaming listener

## Design Decision

Adopt the **declarative sub-agent pattern** used by Claude Code, OpenAI Codex, and GitHub Copilot SDK's `customAgents` feature:

- **One session** with parent agent + visual-checker as `customAgent`
- **Parent agent controls delegation** — decides when to classify, handles retries via prompt instructions
- **TypeScript orchestrator becomes a thin loop** — sends 1 prompt per step, parses final result
- **Runtime handles sub-agent lifecycle** — isolated context, scoped tools, event streaming

### Why Approach A (Full Declarative)

Industry best practice across all major agent platforms:

| System | Pattern |
|--------|---------|
| Claude Code | Parent agent calls Agent tool, sub-agent returns result |
| OpenAI Codex | Parent spawns threads, consolidated response returns |
| Copilot SDK | Runtime auto-infers sub-agent from description, isolated execution |
| Anthropic Research | Lead agent spawns sub-agents, output to filesystem |

All use: **parent agent as orchestrator, external code as thin shell, sub-agents in isolated context.**

References:
- Copilot SDK: `.github/skills/lseg-qa/references/copilot-sdk/docs/features/custom-agents.md`
- Anthropic: https://www.anthropic.com/engineering/multi-agent-research-system
- Codex: https://developers.openai.com/codex/subagents

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│  index.ts (CLI entry — unchanged)                       │
│    → runTest(config)                                    │
│                                                         │
│  orchestrator.ts (rewritten — ~100 lines)               │
│    1. createSession({ customAgents: [visual-checker] }) │
│    2. sendAndWait(INIT prompt)                          │
│    3. for each step:                                    │
│       sendAndWait(step prompt)                          │
│       → parent executes + auto-delegates to VC          │
│       → parse STEP_RESULT from response                 │
│    4. build report                                      │
│                                                         │
│  prompts/regression.ts (updated)                        │
│    - Orchestrator Mode replaced with Visual              │
│      Verification Protocol                              │
│    - Retry logic as prompt instructions                 │
│    - STEP_RESULT output format specification            │
│                                                         │
│  prompts/visual-check.ts (unchanged — used by subagent) │
│  visual-check-tool.ts (unchanged — classify_screenshot) │
│                                                         │
│  ❌ verify.ts — DELETED (220 lines)                     │
└─────────────────────────────────────────────────────────┘
```

## Session Configuration

```typescript
const session = await client.createSession({
  model: 'claude-sonnet-4.6',
  streaming: true,
  skillDirectories: ['./.github/skills'],
  customAgents: [
    {
      name: 'visual-checker',
      displayName: 'Visual Checker',
      description: 'Classifies screenshots to determine if UI matches expected state after a test action (READY/NOT_READY/MISMATCH/UNEXPECTED)',
      tools: ['classify_screenshot'],
      prompt: visualCheckPrompt,
    },
  ],
  tools: [classifyTool],
  systemMessage: {
    mode: 'customize',
    sections: {
      identity: { action: 'replace', content: buildRegressionPrompt() },
    },
  },
  workingDirectory: process.cwd(),
  onPermissionRequest: async () => ({ kind: 'approved' }),
});
```

## Parent Agent Prompt Changes

Replace the "Orchestrator Mode" section in `regression.ts` with:

```markdown
## Visual Verification Protocol

After executing each action and taking a screenshot, verify the result:

1. Take screenshot after completing the action
2. Classify the screenshot — the runtime delegates to visual-checker
   sub-agent automatically
3. Handle the classification result:
   - READY → record STEP_RESULT: PASS
   - NOT_READY → wait 3s, retake screenshot, classify again (max 2 retries)
   - MISMATCH → record STEP_RESULT: FAIL with description
   - UNEXPECTED → react to state (close dialog, handle error),
     retake screenshot, classify again (max 2 retries)
4. Report in this exact format:
   STEP_RESULT: PASS|FAIL
   Evidence: <screenshot path>
   Description: <what visual-checker reported>
   Retries: <number of retries used>

Retry rules:
- NOT_READY: wait 3s, retake, re-classify. Max 2 retries.
- UNEXPECTED with dialog: dismiss, retake, re-classify. Max 2 retries.
- MISMATCH: no retry — FAIL immediately.
- Retries exhausted: STEP_RESULT: FAIL
```

## Orchestrator Loop

```typescript
const results: StepResult[] = [];
for (const step of testCase.steps) {
  const response = await session.sendAndWait({
    prompt: `Execute step ${step.step_no}:
      Action: ${step.action}
      Expected: ${norm(step.expected)}`,
  }, QA_TIMEOUT);

  const parsed = parseStepResult(response?.data.content ?? '');
  results.push({ step_no: step.step_no, action: step.action, ...parsed });
}
```

`parseStepResult` extracts `STEP_RESULT`, `Evidence`, `Description`, `Retries` via regex.

## Data Flow Per Step

```
TypeScript sends:
  "Execute step 3: Action: Select Candlestick, Expected: Chart changes"

Parent agent (sonnet):
  1. playwright-cli snapshot → find element
  2. playwright-cli click → execute action
  3. playwright-cli screenshot → capture evidence
  4. "classify this screenshot" → runtime infers visual-checker

  ┌─ visual-checker (isolated, classify_screenshot tool) ─┐
  │  classify_screenshot({ status: "READY",                │
  │    description: "Candlestick chart rendered" })         │
  └─ subagent.completed ──────────────────────────────────┘

  5. Parent sees READY → reports STEP_RESULT: PASS

TypeScript receives:
  response.data.content contains "STEP_RESULT: PASS\nEvidence: ...\n..."
```

## Files Changed

| File | Action | Lines |
|------|--------|-------|
| `orchestrator.ts` | Rewrite | 240 → ~100 |
| `prompts/regression.ts` | Update Orchestrator Mode | ~10 lines changed |
| `verify.ts` | Delete | -220 lines |
| `prompts/visual-check.ts` | Keep | unchanged |
| `visual-check-tool.ts` | Keep | unchanged |
| `types.ts` | Simplify if needed | minor |
| `index.ts` | Unchanged | — |

**Net: ~240 lines removed**

## What's Eliminated

- `safeSendAndWait` — no more race condition workaround
- `verifyScreenshot` — retry loop in TypeScript
- `extractScreenshotPath` — parent agent handles internally
- `parseClassification` — sub-agent returns structured tool result
- `vcSession` — no second session
- Manual event bridging — no listener churn
- 2-session cleanup in finally block

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Parent agent doesn't retry correctly | Explicit retry rules in prompt with examples |
| STEP_RESULT format not followed | Regex with fallback: if no STEP_RESULT found, mark as FAIL |
| Visual-checker not auto-selected | Good description + can fallback to `agent.select()` if needed |
| Shared model (no haiku for VC) | Accept cost increase; VC calls are short — minimal token impact |
| `sendAndWait` race condition still exists | Single session, sequential calls — lower risk than 2-session bridge |

## Testing Plan

1. Run 2-step smoke test: `mock/test-smoke-2step.json`
2. Verify subagent events appear in console: `subagent.started`, `subagent.completed`
3. Verify STEP_RESULT parsing works for PASS and FAIL cases
4. Run full 12-step test case to validate end-to-end

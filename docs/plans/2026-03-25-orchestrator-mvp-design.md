# Orchestrator MVP — Two-Session Bridge with Visual Check

## Goal

Build a TypeScript orchestrator using the Copilot SDK that runs QA regression tests with a dedicated visual-check session acting as Cowork-style Layer 2 verification.

## Architecture

Two independent Copilot sessions bridged by a TypeScript orchestrator:

- **Session 1 (qa-regression):** Executes test steps via playwright-cli, captures screenshots. Uses `claude-sonnet-4-6` with `lseg-qa` skill loaded via `skillDirectories`.
- **Session 2 (visual-check):** Receives screenshots as file attachments, classifies page state. Uses `claude-haiku-4.5` with no tools (`availableTools: []`).

The orchestrator owns the bridge and retry logic — deterministic TypeScript, not LLM reasoning.

## Why Two Sessions (Not One)

- Independent context windows — visual-check stays lightweight
- Different models — expensive model for reasoning, cheap model for classification
- Scalable — visual-check can be replaced or upgraded independently
- Cost control — visual-check context never grows with test history

## Session Configuration

### Session 1: qa-regression

```typescript
const qaSession = await client.createSession({
  model: 'claude-sonnet-4-6',
  skillDirectories: ['./.github/skills'],   // loads lseg-qa natively
  systemMessage: {
    mode: 'customize',                       // NOT replace — preserves skill injection
    sections: {
      identity: { action: 'replace', content: regressionPrompt },
    },
  },
  workingDirectory: process.cwd(),
  onPermissionRequest: async () => ({ kind: 'approved' }),
  hooks: {
    onErrorOccurred: async (input) => {
      if (input.recoverable) return { errorHandling: 'retry', retryCount: 3 };
      return null;
    },
  },
});
```

### Session 2: visual-check

```typescript
const vcSession = await client.createSession({
  model: 'claude-haiku-4.5',
  systemMessage: { mode: 'replace', content: visualCheckPrompt },
  availableTools: [],                        // no tools — classify only
  onPermissionRequest: async () => ({ kind: 'approved' }),
});
```

## Streaming + sendAndWait (Hybrid Pattern)

From SDK's own streaming test: register `session.on()` listeners before calling `sendAndWait`. Events fire to all handlers regardless. This gives real-time visibility AND clean sequential control flow.

```typescript
// Register ONCE before any sends
const unsubscribe = qaSession.on((event) => {
  switch (event.type) {
    case 'assistant.message_delta':
      process.stdout.write(event.data.deltaContent);
      break;
    case 'tool.execution_start':
      console.log(`\n[tool] ${event.data.toolName}`);
      break;
    case 'tool.execution_complete':
      console.log(`[done] success=${event.data.success}`);
      break;
    case 'assistant.usage':
      console.log(`[tokens] in=${event.data.inputTokens} out=${event.data.outputTokens}`);
      break;
  }
});
```

## Visual Check Classification

The visual-check agent classifies screenshots into exactly 4 statuses:

| Status | Meaning | Orchestrator action |
|--------|---------|---------------------|
| `READY` | Expected content fully rendered and interactive | Record pass, continue |
| `NOT_READY` | Page still loading (spinner, blank, partial) | Wait, re-screenshot, retry (max 2) |
| `UNEXPECTED` | Wrong thing appeared (error dialog, auth prompt) | Return to qa-regression for reaction |
| `MISMATCH` | Page settled but wrong content | Allow 1 retry, then record fail |

The orchestrator parses the classification from `response.data.content`.

## Orchestrator Bridge Flow

```
For each test step:
1. Send step action to qa-regression session (sendAndWait, 300s timeout)
2. Extract screenshot path from response
3. Send screenshot to visual-check session as file attachment (sendAndWait, 30s timeout)
4. Parse classification
5. Handle result:
   READY       -> tell qa-regression "step passed", continue
   NOT_READY   -> tell qa-regression "wait 1s, re-screenshot", re-send to visual-check (max 2 retries)
   MISMATCH    -> retry once, then tell qa-regression "step failed: [description]"
   UNEXPECTED  -> tell qa-regression "unexpected state: [description], react"
6. Record step result
```

## Key SDK Constraints (from expert review)

1. `mode: 'replace'` on systemMessage removes all SDK-managed content including skills — use `mode: 'customize'` when skills are needed
2. `sendAndWait` returns `AssistantMessageEvent | undefined` — access text via `response.data.content`
3. `onPermissionRequest` is required (not optional) on every `createSession` call
4. `sendAndWait` default timeout is 60s — pass explicit timeouts
5. Session cleanup requires `session.disconnect()` in finally block + `client.stop()`
6. `type: 'file'` attachments let SDK handle base64 + auto-resize — preferred over manual blob

## File Structure

```
orchestrator/
├── package.json              (deps: @github/copilot-sdk, tsx)
├── tsconfig.json
└── src/
    ├── index.ts              CLI entry: parse args, create client, run
    ├── orchestrator.ts       Session lifecycle, step loop, bridge
    ├── verify.ts             Visual-check bridge + retry logic
    ├── prompts/
    │   ├── regression.ts     qa-regression system prompt (reads .github/agents/*.md)
    │   └── visual-check.ts   Classification-only prompt
    └── types.ts              VisualCheckResult, TestCase, StepResult

.github/skills/               (loaded natively by SDK via skillDirectories)
  └── lseg-qa/
      └── SKILL.md            (unchanged — shared domain knowledge)
```

## MVP Scope

- Local Node.js execution only (`npx tsx src/index.ts --test ... --url ...`)
- Mock JSON test cases (no TestRail integration)
- Single test case per run
- Evidence: screenshots saved by qa-regression agent
- Report: JSON written by orchestrator (not by agent)
- No CI/CD integration yet

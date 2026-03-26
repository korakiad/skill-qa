# Orchestrator Sub-Agent Redesign — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Rewrite the orchestrator from a 2-session imperative bridge to a single-session declarative sub-agent pattern using Copilot SDK's `customAgents`.

**Architecture:** One Copilot session with parent agent (sonnet) + visual-checker as `customAgent`. Parent agent handles action execution, visual classification delegation, and retry logic via prompt instructions. TypeScript orchestrator is a thin loop that sends 1 prompt per step and parses `STEP_RESULT` from the response.

**Tech Stack:** TypeScript, `@github/copilot-sdk` (CopilotClient, createSession, customAgents, sendAndWait, defineTool), zod

**Design doc:** `docs/plans/2026-03-26-orchestrator-redesign.md`

**Key SDK references (read if unfamiliar):**
- Custom agents: `.github/skills/lseg-qa/references/copilot-sdk/docs/features/custom-agents.md`
- Streaming events: `.github/skills/lseg-qa/references/copilot-sdk/docs/features/streaming-events.md`
- Steering & queueing: `.github/skills/lseg-qa/references/copilot-sdk/docs/features/steering-and-queueing.md`
- Session types: `.github/skills/lseg-qa/references/copilot-sdk/nodejs/src/types.ts` (CustomAgentConfig at line 741)
- sendAndWait: `.github/skills/lseg-qa/references/copilot-sdk/nodejs/src/session.ts` (line 168)

---

### Task 1: Update `prompts/regression.ts` — Replace Orchestrator Mode with Visual Verification Protocol

**Files:**
- Modify: `orchestrator/src/prompts/regression.ts:22-88`

**Step 1: Replace the Orchestrator Mode section**

In `orchestrator/src/prompts/regression.ts`, replace lines 22-88 (the entire template literal return value) with:

```typescript
  return `${body}

## Visual Verification Protocol

You are running inside an orchestrator that sends you one test step at a time. You execute the action, take a screenshot, classify it using the visual-checker sub-agent, handle retries, and report the final result.

### Per-step flow

1. **Execute the action** via playwright-cli (snapshot → find element → interact)
2. **Take a screenshot**: \`playwright-cli screenshot --filename=output/webchart/evidence/<id>-step<N>.png\`
3. **Classify the screenshot** — state what you need to verify against the expected outcome. The runtime will delegate to the visual-checker sub-agent automatically.
4. **Handle the classification result:**
   - **READY** → the action succeeded. Report STEP_RESULT: PASS.
   - **NOT_READY** → page still loading or a dialog that is part of the action flow appeared. Wait 3 seconds, retake screenshot, classify again. Max 2 retries.
   - **MISMATCH** → action completed but result is wrong. Report STEP_RESULT: FAIL immediately, no retry.
   - **UNEXPECTED** → unrelated error/dialog appeared. React to it (close dialog, dismiss error), retake screenshot, classify again. Max 2 retries.
5. **Report the final result** in this exact format (each field on its own line):
\`\`\`
STEP_RESULT: PASS
Evidence: output/webchart/evidence/C78432-step3.png
Description: Candlestick chart fully rendered with price data visible
Retries: 0
\`\`\`
   Or for failure:
\`\`\`
STEP_RESULT: FAIL
Evidence: output/webchart/evidence/C78432-step3-retry2.png
Description: Chart still shows Line type instead of Candlestick
Retries: 2
\`\`\`

### Retry rules
- **NOT_READY**: wait 3 seconds, retake screenshot, re-classify. Max 2 retries. If still NOT_READY after retries → STEP_RESULT: FAIL.
- **UNEXPECTED**: react to the state (close dialog, handle error), retake screenshot, re-classify. Max 2 retries. If still UNEXPECTED after retries → STEP_RESULT: FAIL.
- **MISMATCH**: no retry. Report STEP_RESULT: FAIL immediately.
- **READY**: no retry needed. Report STEP_RESULT: PASS.

### What you own
- Element discovery, execution, error recovery during execution
- Screenshot capture
- Retry decisions based on classification results
- Final STEP_RESULT reporting

## Interaction Rules

### Always use snapshot refs
- \`playwright-cli snapshot\` gives element refs (e.g. [ref=f13e60])
- Use \`playwright-cli click <ref>\`, \`playwright-cli fill <ref> <value>\`, etc.
- Snapshot refs resolve elements inside nested iframes automatically — do NOT use \`run-code\` or \`page.frame()\` to click elements

### Click intercepted by another element
When \`playwright-cli click\` fails with "intercepted by another element":
1. Read the error — Playwright names the blocking element
2. Take a fresh snapshot and look for the blocker
3. **Visible blocker** (modal, dialog, tooltip) — dismiss it, then retry the click
4. **Invisible blocker** (overlay with no visible UI) — bypass with native DOM click:
   \`playwright-cli eval "el => el.click()" <ref>\`
5. After 2 failed attempts, take a screenshot, report STEP_RESULT: FAIL

Do NOT use \`force: true\` or remove DOM elements.

### Element not found
1. Wait 1-2 seconds and re-snapshot (page may still be loading)
2. Try scrolling (element may be off-screen)
3. After 3 attempts, take a screenshot, report STEP_RESULT: FAIL
`;
```

**Step 2: Verify typecheck passes**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: No errors

**Step 3: Commit**

```bash
git add orchestrator/src/prompts/regression.ts
git commit -m "feat(prompt): replace Orchestrator Mode with Visual Verification Protocol

Parent agent now handles visual classification and retries internally
via sub-agent delegation, instead of external TypeScript bridging."
```

---

### Task 2: Simplify `types.ts` — Remove `VisualCheckResult`

**Files:**
- Modify: `orchestrator/src/types.ts`

**Step 1: Remove VisualCheckResult and update StepResult**

Replace the entire file with:

```typescript
export interface TestStep {
  step_no: number;
  action: string;
  expected: string | string[];
}

export interface TestCase {
  id: string;
  title: string;
  preconditions?: string | string[];
  steps: TestStep[];
}

export interface StepResult {
  step_no: number;
  action: string;
  expected: string;
  status: 'pass' | 'fail' | 'blocked';
  actual?: string;
  evidence?: string;
  retries?: number;
}

export interface TestReport {
  case_id: string;
  title: string;
  status: 'pass' | 'fail';
  executed_at: string;
  steps: StepResult[];
}
```

Changes:
- Removed `VisualStatus` type (was only used by `verify.ts`)
- Removed `VisualCheckResult` interface (was only used by `verify.ts`)
- Removed `visual_check` field from `StepResult`
- Added `retries` field to `StepResult`

**Step 2: Verify typecheck**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: Errors in `orchestrator.ts` and `verify.ts` (expected — we'll fix orchestrator.ts next and delete verify.ts)

**Step 3: Commit**

```bash
git add orchestrator/src/types.ts
git commit -m "refactor(types): remove VisualCheckResult, simplify StepResult

VisualCheckResult was only needed for the 2-session bridge pattern.
Sub-agent pattern reports results inline via STEP_RESULT format."
```

---

### Task 3: Rewrite `orchestrator.ts` — Single session with customAgents

**Files:**
- Rewrite: `orchestrator/src/orchestrator.ts`

**Step 1: Write the new orchestrator**

Replace the entire file with:

```typescript
import { CopilotClient } from '@github/copilot-sdk';
import { buildRegressionPrompt } from './prompts/regression.js';
import { visualCheckPrompt } from './prompts/visual-check.js';
import { classifyTool } from './visual-check-tool.js';
import type { TestCase, StepResult, TestReport } from './types.js';

const QA_TIMEOUT = 900_000;  // 15min for complex steps

function norm(value: string | string[]): string {
  return Array.isArray(value) ? value.join('; ') : value;
}

export interface OrchestratorConfig {
  testCase: TestCase;
  appUrl: string;
  headed?: boolean;
  credentials?: { username: string; password: string };
  githubToken?: string;
  cliPath?: string;
}

/**
 * Parse the agent's STEP_RESULT block from its response content.
 *
 * Expected format:
 *   STEP_RESULT: PASS|FAIL
 *   Evidence: <path>
 *   Description: <text>
 *   Retries: <number>
 */
export function parseStepResult(content: string): {
  status: 'pass' | 'fail';
  actual: string;
  evidence?: string;
  retries?: number;
} {
  const statusMatch = content.match(/STEP_RESULT:\s*(PASS|FAIL)/i);
  const evidenceMatch = content.match(/Evidence:\s*(.+)/i);
  const descriptionMatch = content.match(/Description:\s*(.+)/i);
  const retriesMatch = content.match(/Retries:\s*(\d+)/i);

  return {
    status: statusMatch?.[1]?.toUpperCase() === 'PASS' ? 'pass' : 'fail',
    actual: descriptionMatch?.[1]?.trim() ?? (statusMatch ? 'No description' : 'No STEP_RESULT in response'),
    evidence: evidenceMatch?.[1]?.trim(),
    retries: retriesMatch ? parseInt(retriesMatch[1], 10) : undefined,
  };
}

export async function runTest(config: OrchestratorConfig): Promise<TestReport> {
  const { testCase, appUrl, headed = false, credentials, githubToken, cliPath } = config;

  const client = new CopilotClient({
    ...(cliPath && { cliPath }),
    ...(githubToken && { githubToken }),
  });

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

  try {
    // Streaming + subagent event listener
    session.on((event) => {
      switch (event.type) {
        case 'assistant.message_delta':
          process.stdout.write(event.data.deltaContent);
          break;
        case 'tool.execution_start':
          console.log(`\n[tool] ${event.data.toolName}`);
          break;
        case 'tool.execution_partial_result':
          process.stdout.write(event.data.partialOutput);
          break;
        case 'tool.execution_complete':
          console.log(`\n[tool-done] success=${event.data.success}`);
          break;
        case 'subagent.started':
          console.log(`\n[subagent] ${event.data.agentDisplayName}`);
          break;
        case 'subagent.completed':
          console.log(`[subagent-done] ${event.data.agentDisplayName}`);
          break;
        case 'subagent.failed':
          console.log(`[subagent-fail] ${event.data.agentDisplayName}: ${event.data.error}`);
          break;
        case 'assistant.usage':
          console.log(`\n[tokens] model=${event.data.model} in=${event.data.inputTokens} out=${event.data.outputTokens}`);
          break;
      }
    });

    // INIT: open app
    const headedFlag = headed ? ' --headed' : '';
    const authInstructions = credentials
      ? `\n\nIf you encounter a login/authentication page, use these credentials:\n- Username: ${credentials.username}\n- Password: ${credentials.password}\nFill in the fields and submit the form before proceeding.`
      : '';

    console.log(`\n=== INIT: Opening ${appUrl}${headed ? ' (headed)' : ''} ===\n`);
    await session.sendAndWait({
      prompt: `Open the app at ${appUrl} using: playwright-cli open ${appUrl} --browser=chrome${headedFlag} --persistent
Then take a snapshot to find the sub-app frame. Report what you find.${authInstructions}`,
    }, QA_TIMEOUT);

    // Execute each test step
    const results: StepResult[] = [];

    for (const step of testCase.steps) {
      console.log(`\n=== STEP ${step.step_no}: ${step.action} ===\n`);

      const response = await session.sendAndWait({
        prompt: `Execute step ${step.step_no}:
Action: ${step.action}
Expected result: ${norm(step.expected)}`,
      }, QA_TIMEOUT);

      const parsed = parseStepResult(response?.data.content ?? '');

      results.push({
        step_no: step.step_no,
        action: step.action,
        expected: norm(step.expected),
        ...parsed,
      });

      if (parsed.status === 'fail') {
        console.log(`\n[FAIL] Step ${step.step_no}: ${parsed.actual}`);
      } else {
        console.log(`\n[PASS] Step ${step.step_no}: ${parsed.actual}`);
      }
    }

    // Build report
    return {
      case_id: testCase.id,
      title: testCase.title,
      status: results.every((r) => r.status === 'pass') ? 'pass' : 'fail',
      executed_at: new Date().toISOString(),
      steps: results,
    };

  } finally {
    await session.disconnect().catch(() => {});
    await client.stop().catch(() => {});
  }
}
```

**Step 2: Verify typecheck passes**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: Errors only from `verify.ts` (will be deleted next task). Orchestrator should be clean.

**Step 3: Commit**

```bash
git add orchestrator/src/orchestrator.ts
git commit -m "feat(orchestrator): rewrite with single-session customAgents pattern

- One session with visual-checker as customAgent sub-agent
- Parent agent handles classification delegation and retries
- Thin loop: 1 sendAndWait per step, parse STEP_RESULT
- Removes dependency on safeSendAndWait and verify.ts"
```

---

### Task 4: Delete `verify.ts`

**Files:**
- Delete: `orchestrator/src/verify.ts`

**Step 1: Delete the file**

```bash
cd orchestrator && rm src/verify.ts
```

**Step 2: Verify typecheck passes**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: No errors — nothing imports verify.ts anymore after Task 3.

**Step 3: Commit**

```bash
git add -u orchestrator/src/verify.ts
git commit -m "refactor: delete verify.ts (220 lines)

safeSendAndWait, verifyScreenshot, extractScreenshotPath, and
parseClassification are all replaced by the sub-agent pattern."
```

---

### Task 5: Typecheck full project and verify exports

**Files:**
- Verify: `orchestrator/src/index.ts` (unchanged — should still work)
- Verify: all remaining imports resolve

**Step 1: Full typecheck**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: 0 errors

**Step 2: Verify index.ts imports still work**

`index.ts` imports `runTest` from `./orchestrator.js` and `TestCase` from `./types.js`. Both are unchanged in their exports. Confirm no dead imports remain.

Run: `cd orchestrator && npx tsc --noEmit 2>&1 | head -20`
Expected: Clean output

**Step 3: Commit if any fixes were needed**

```bash
git add -A orchestrator/src/
git commit -m "fix: resolve any remaining import issues after verify.ts deletion"
```

(Skip if no fixes needed)

---

### Task 6: Test `parseStepResult` manually

**Files:**
- Verify: `orchestrator/src/orchestrator.ts` (parseStepResult function)

**Step 1: Quick smoke test of parseStepResult**

Create a temporary test. Run from orchestrator directory:

```bash
cd orchestrator && npx tsx -e "
import { parseStepResult } from './src/orchestrator.js';

// Test PASS case
const pass = parseStepResult('Some agent output\nSTEP_RESULT: PASS\nEvidence: output/webchart/evidence/C78432-step3.png\nDescription: Candlestick chart rendered\nRetries: 0');
console.log('PASS:', JSON.stringify(pass));
console.assert(pass.status === 'pass', 'Expected pass');
console.assert(pass.evidence === 'output/webchart/evidence/C78432-step3.png', 'Expected evidence');
console.assert(pass.retries === 0, 'Expected 0 retries');

// Test FAIL case
const fail = parseStepResult('Agent output\nSTEP_RESULT: FAIL\nEvidence: output/webchart/evidence/C78432-step3-retry2.png\nDescription: Chart shows Line instead of Candlestick\nRetries: 2');
console.log('FAIL:', JSON.stringify(fail));
console.assert(fail.status === 'fail', 'Expected fail');
console.assert(fail.retries === 2, 'Expected 2 retries');

// Test missing STEP_RESULT
const missing = parseStepResult('Agent just rambled without reporting');
console.log('MISSING:', JSON.stringify(missing));
console.assert(missing.status === 'fail', 'Expected fail for missing');

console.log('All parseStepResult tests passed');
"
```

Expected: All assertions pass, output shows parsed objects.

---

### Summary

| Task | What | Commit message prefix |
|------|-------|-----------------------|
| 1 | Update regression prompt | `feat(prompt)` |
| 2 | Simplify types.ts | `refactor(types)` |
| 3 | Rewrite orchestrator.ts | `feat(orchestrator)` |
| 4 | Delete verify.ts | `refactor` |
| 5 | Typecheck full project | `fix` (if needed) |
| 6 | Test parseStepResult | (no commit — manual verification) |

**Total: 4-5 commits, ~240 lines removed, ~100 lines written**

# Orchestrator MVP Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a TypeScript orchestrator that runs QA regression tests via two Copilot SDK sessions (qa-regression + visual-check) with real-time streaming output.

**Architecture:** Two-session bridge pattern. Orchestrator creates both sessions, loops through test steps, bridges screenshots from qa-regression to visual-check for classification, handles retries, and writes a JSON report.

**Tech Stack:** TypeScript, `@github/copilot-sdk` v0.2.0, `tsx` for execution

**Design Doc:** `docs/plans/2026-03-25-orchestrator-mvp-design.md`

**SDK Reference:** `.github/skills/lseg-qa/references/copilot-sdk/` (cloned v0.2.0)

---

### Task 1: Scaffold orchestrator project

**Files:**
- Create: `orchestrator/package.json`
- Create: `orchestrator/tsconfig.json`
- Create: `orchestrator/src/types.ts`

**Step 1: Create package.json**

```json
{
  "name": "lseg-qa-orchestrator",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "tsx src/index.ts",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@github/copilot-sdk": "^0.2.0"
  },
  "devDependencies": {
    "tsx": "^4.19.0",
    "typescript": "^5.7.0",
    "@types/node": "^22.0.0"
  }
}
```

**Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "resolveJsonModule": true
  },
  "include": ["src/**/*"]
}
```

**Step 3: Create types.ts**

```typescript
// orchestrator/src/types.ts

export type VisualStatus = 'READY' | 'NOT_READY' | 'UNEXPECTED' | 'MISMATCH' | 'ERROR';

export interface VisualCheckResult {
  status: VisualStatus;
  description: string;
  retries_used: number;
  screenshot: string;
}

export interface TestStep {
  step_no: number;
  action: string;
  expected: string;
}

export interface TestCase {
  id: string;
  title: string;
  preconditions?: string;
  steps: TestStep[];
}

export interface StepResult {
  step_no: number;
  action: string;
  expected: string;
  status: 'pass' | 'fail' | 'blocked';
  actual?: string;
  evidence?: string;
  visual_check?: VisualCheckResult;
}

export interface TestReport {
  case_id: string;
  title: string;
  status: 'pass' | 'fail';
  executed_at: string;
  steps: StepResult[];
}
```

**Step 4: Install dependencies**

Run: `cd orchestrator && npm install`
Expected: node_modules created, lockfile generated

**Step 5: Verify TypeScript compiles**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: No errors

**Step 6: Commit**

```bash
git add orchestrator/package.json orchestrator/tsconfig.json orchestrator/src/types.ts orchestrator/package-lock.json
git commit -m "feat(orchestrator): scaffold project with types"
```

---

### Task 2: Write agent prompts

**Files:**
- Create: `orchestrator/src/prompts/regression.ts`
- Create: `orchestrator/src/prompts/visual-check.ts`

**Step 1: Create visual-check prompt**

```typescript
// orchestrator/src/prompts/visual-check.ts

export const visualCheckPrompt = `You are a visual verification agent for LSEG Workspace testing.

You receive:
- A screenshot (image attachment)
- An expected visual result description

Your job: look at the screenshot and classify what you see.

## Classification

Respond with exactly ONE line in this format:

STATUS — description

Where STATUS is one of:
- READY — the expected content is fully rendered and appears interactive
- NOT_READY — the page is still loading (spinner, blank area, partially rendered content)
- UNEXPECTED — something wrong appeared (error dialog, auth prompt, crash screen, unrelated page)
- MISMATCH — the page is settled and stable but shows wrong content (wrong panel, wrong data, wrong state)

## Rules

- READY means expected content is visible AND the area appears settled (no spinners, no half-loaded elements)
- NOT_READY means worth waiting — the page may still be loading
- UNEXPECTED means stop waiting and escalate — this won't resolve by waiting
- MISMATCH means the page finished loading but shows the wrong thing
- Be specific in your description — name what you see
- One line only. No preamble, no explanation, no markdown.

## Examples

READY — Compare panel is visible with search input field and instrument list
NOT_READY — Page shows loading spinner in the center, chart area is blank
UNEXPECTED — Error dialog appeared: "Session expired. Please sign in again."
MISMATCH — Panel opened but shows "Indicators" header instead of expected "Compare" panel
`;
```

**Step 2: Create regression prompt**

This reads the existing agent markdown at runtime so there's a single source of truth.

```typescript
// orchestrator/src/prompts/regression.ts

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..', '..');

function readIfExists(relativePath: string): string {
  try {
    return readFileSync(join(projectRoot, relativePath), 'utf-8');
  } catch {
    return '';
  }
}

export function buildRegressionPrompt(): string {
  const agentMd = readIfExists('.github/agents/qa-regression.agent.md');

  // Strip YAML frontmatter — the SDK manages agent config separately
  const body = agentMd.replace(/^---[\s\S]*?---\n*/, '');

  return `${body}

## Orchestrator Integration

You are running inside a Copilot SDK orchestrator. After each action:

1. Take a screenshot: \`playwright-cli screenshot --filename=output/<slug>/evidence/<id>-step<N>.png\`
2. Report the screenshot path in your response on its own line, prefixed with SCREENSHOT:
   Example: SCREENSHOT: output/webchart/evidence/C78432-step2.png
3. Wait for the orchestrator to tell you the visual-check result before proceeding.
4. When told "VISUAL_CHECK: READY — ...", record the step as pass.
5. When told "VISUAL_CHECK: NOT_READY", wait 1s and take another screenshot.
6. When told "VISUAL_CHECK: UNEXPECTED — ...", react to the described state.
7. When told "VISUAL_CHECK: MISMATCH — ...", record as fail with the description as actual result.
`;
}
```

**Step 3: Verify TypeScript compiles**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: No errors

**Step 4: Commit**

```bash
git add orchestrator/src/prompts/
git commit -m "feat(orchestrator): add agent prompts for regression and visual-check"
```

---

### Task 3: Implement visual-check bridge with retry logic

**Files:**
- Create: `orchestrator/src/verify.ts`

**Step 1: Write the verify module**

```typescript
// orchestrator/src/verify.ts

import { resolve } from 'path';
import type { CopilotSession } from '@github/copilot-sdk';
import type { VisualCheckResult, VisualStatus } from './types.js';

const VC_TIMEOUT = 30_000;   // 30s for classification
const QA_TIMEOUT = 300_000;  // 5min for playwright actions

export function parseClassification(text: string): { status: VisualStatus; description: string } {
  const line = text.trim().split('\n')[0];

  const statuses: VisualStatus[] = ['READY', 'NOT_READY', 'UNEXPECTED', 'MISMATCH'];
  for (const s of statuses) {
    if (line.startsWith(s)) {
      const description = line.replace(new RegExp(`^${s}\\s*[—–-]\\s*`), '').trim();
      return { status: s, description };
    }
  }

  return { status: 'ERROR', description: `Could not parse classification: ${line}` };
}

export async function verifyScreenshot(
  vcSession: CopilotSession,
  qaSession: CopilotSession,
  screenshotPath: string,
  expected: string,
  maxRetries = 2,
): Promise<VisualCheckResult> {
  let currentScreenshot = screenshotPath;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await vcSession.sendAndWait(
        {
          prompt: `Expected: "${expected}". Classify what you see.`,
          attachments: [{ type: 'file', path: resolve(currentScreenshot) }],
        },
        VC_TIMEOUT,
      );

      if (!response) {
        return {
          status: 'ERROR',
          description: 'No response from visual-check session',
          retries_used: attempt,
          screenshot: currentScreenshot,
        };
      }

      const { status, description } = parseClassification(response.data.content);

      // READY or UNEXPECTED — return immediately
      if (status === 'READY' || status === 'UNEXPECTED') {
        return { status, description, retries_used: attempt, screenshot: currentScreenshot };
      }

      // MISMATCH — allow 1 retry, then final
      if (status === 'MISMATCH' && attempt > 0) {
        return { status, description, retries_used: attempt, screenshot: currentScreenshot };
      }

      // NOT_READY or first MISMATCH — ask qa-regression to wait and re-screenshot
      if (attempt < maxRetries) {
        const retryResponse = await qaSession.sendAndWait(
          { prompt: 'Page not ready yet. Wait 1 second, then take another screenshot. Report the new SCREENSHOT: path.' },
          QA_TIMEOUT,
        );

        if (retryResponse) {
          const newPath = extractScreenshotPath(retryResponse.data.content);
          if (newPath) currentScreenshot = newPath;
        }
      }
    } catch (err) {
      if (attempt === maxRetries) {
        return {
          status: 'ERROR',
          description: `Visual check failed: ${err instanceof Error ? err.message : String(err)}`,
          retries_used: attempt,
          screenshot: currentScreenshot,
        };
      }
    }
  }

  return {
    status: 'NOT_READY',
    description: 'Retries exhausted — page never settled',
    retries_used: maxRetries,
    screenshot: currentScreenshot,
  };
}

export function extractScreenshotPath(text: string): string | null {
  const match = text.match(/SCREENSHOT:\s*(.+\.png)/i);
  return match ? match[1].trim() : null;
}
```

**Step 2: Verify TypeScript compiles**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: No errors

**Step 3: Commit**

```bash
git add orchestrator/src/verify.ts
git commit -m "feat(orchestrator): add visual-check bridge with retry logic"
```

---

### Task 4: Implement orchestrator (session lifecycle + step loop)

**Files:**
- Create: `orchestrator/src/orchestrator.ts`

**Step 1: Write the orchestrator**

```typescript
// orchestrator/src/orchestrator.ts

import { CopilotClient } from '@github/copilot-sdk';
import type { CopilotSession } from '@github/copilot-sdk';
import { buildRegressionPrompt } from './prompts/regression.js';
import { visualCheckPrompt } from './prompts/visual-check.js';
import { verifyScreenshot, extractScreenshotPath } from './verify.js';
import type { TestCase, StepResult, TestReport, VisualCheckResult } from './types.js';

const QA_TIMEOUT = 300_000;  // 5min for complex steps

export interface OrchestratorConfig {
  testCase: TestCase;
  appUrl: string;
  githubToken?: string;
  cliPath?: string;
}

export async function runTest(config: OrchestratorConfig): Promise<TestReport> {
  const { testCase, appUrl, githubToken, cliPath } = config;

  const client = new CopilotClient({
    ...(cliPath && { cliPath }),
    ...(githubToken && { githubToken }),
  });

  let qaSession: CopilotSession | undefined;
  let vcSession: CopilotSession | undefined;
  let unsubscribeQA: (() => void) | undefined;

  try {
    // Create both sessions
    [qaSession, vcSession] = await Promise.all([
      client.createSession({
        model: 'claude-sonnet-4-6',
        streaming: true,
        skillDirectories: ['./.github/skills'],
        systemMessage: {
          mode: 'customize',
          sections: {
            identity: { action: 'replace', content: buildRegressionPrompt() },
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
      }),
      client.createSession({
        model: 'claude-haiku-4.5',
        systemMessage: { mode: 'replace', content: visualCheckPrompt },
        availableTools: [],
        onPermissionRequest: async () => ({ kind: 'approved' }),
      }),
    ]);

    // Register streaming listeners for qa-regression
    unsubscribeQA = qaSession.on((event) => {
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
        case 'assistant.usage':
          console.log(`\n[tokens] model=${event.data.model} in=${event.data.inputTokens} out=${event.data.outputTokens}`);
          break;
      }
    });

    // Initialize: open app and find sub-app frame
    console.log(`\n=== INIT: Opening ${appUrl} ===\n`);
    await qaSession.sendAndWait({
      prompt: `Open the app at ${appUrl} using: playwright-cli open ${appUrl} --browser=chrome --headed --persistent
Then take a snapshot to find the sub-app frame. Report what you find.`,
    }, QA_TIMEOUT);

    // Execute each test step
    const slug = `webchart`;
    const results: StepResult[] = [];
    let previousFailed: number | null = null;

    for (const step of testCase.steps) {
      console.log(`\n=== STEP ${step.step_no}: ${step.action} ===\n`);

      // Check if blocked by previous failure
      if (previousFailed !== null) {
        // Simple dependency check: ask qa-regression
        const depCheck = await qaSession.sendAndWait({
          prompt: `Does step ${step.step_no} ("${step.action}") depend on step ${previousFailed} which failed? Answer YES or NO, one word only.`,
        }, 30_000);

        if (depCheck?.data.content.trim().toUpperCase().startsWith('YES')) {
          results.push({
            step_no: step.step_no,
            action: step.action,
            expected: step.expected,
            status: 'blocked',
            actual: `Blocked by step ${previousFailed} failure`,
          });
          console.log(`\n[BLOCKED] Step ${step.step_no} depends on failed step ${previousFailed}`);
          continue;
        }
      }

      // Execute step
      const stepResponse = await qaSession.sendAndWait({
        prompt: `Execute test step ${step.step_no}:
Action: ${step.action}
Expected result: ${step.expected}

Take a snapshot, find the right element, execute the action, then take a screenshot.
Remember to report SCREENSHOT: <path> on its own line.`,
      }, QA_TIMEOUT);

      if (!stepResponse) {
        results.push({
          step_no: step.step_no,
          action: step.action,
          expected: step.expected,
          status: 'fail',
          actual: 'No response from qa-regression session',
        });
        previousFailed = step.step_no;
        continue;
      }

      // Extract screenshot path
      const screenshotPath = extractScreenshotPath(stepResponse.data.content);

      if (!screenshotPath) {
        // No screenshot — ask agent for the result directly
        results.push({
          step_no: step.step_no,
          action: step.action,
          expected: step.expected,
          status: 'fail',
          actual: 'Agent did not report a screenshot path',
        });
        previousFailed = step.step_no;
        continue;
      }

      // Bridge to visual-check
      console.log(`\n--- VISUAL CHECK: ${screenshotPath} ---\n`);
      const vcResult: VisualCheckResult = await verifyScreenshot(
        vcSession, qaSession, screenshotPath, step.expected,
      );

      console.log(`\n[visual-check] ${vcResult.status} — ${vcResult.description}`);

      // Handle visual-check result
      let stepStatus: 'pass' | 'fail' = 'pass';
      let actual = vcResult.description;

      switch (vcResult.status) {
        case 'READY':
          stepStatus = 'pass';
          // Tell qa-regression the step passed
          await qaSession.sendAndWait({
            prompt: `VISUAL_CHECK: READY — ${vcResult.description}. Step ${step.step_no} passed. Proceed.`,
          }, 60_000);
          break;

        case 'UNEXPECTED':
          stepStatus = 'fail';
          // Tell qa-regression to react
          await qaSession.sendAndWait({
            prompt: `VISUAL_CHECK: UNEXPECTED — ${vcResult.description}. React to this state (close dialog, handle error, etc.) and report what happened.`,
          }, QA_TIMEOUT);
          break;

        case 'MISMATCH':
        case 'NOT_READY':
        case 'ERROR':
          stepStatus = 'fail';
          await qaSession.sendAndWait({
            prompt: `VISUAL_CHECK: ${vcResult.status} — ${vcResult.description}. Step ${step.step_no} failed.`,
          }, 60_000);
          break;
      }

      results.push({
        step_no: step.step_no,
        action: step.action,
        expected: step.expected,
        status: stepStatus,
        actual,
        evidence: vcResult.screenshot,
        visual_check: vcResult,
      });

      if (stepStatus === 'fail') {
        previousFailed = step.step_no;
      }
    }

    // Build report
    const report: TestReport = {
      case_id: testCase.id,
      title: testCase.title,
      status: results.every((r) => r.status === 'pass') ? 'pass' : 'fail',
      executed_at: new Date().toISOString(),
      steps: results,
    };

    return report;

  } finally {
    if (unsubscribeQA) unsubscribeQA();
    if (qaSession) await qaSession.disconnect().catch(() => {});
    if (vcSession) await vcSession.disconnect().catch(() => {});
    await client.stop().catch(() => {});
  }
}
```

**Step 2: Verify TypeScript compiles**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: No errors (may need to check SDK type exports — adjust imports if needed)

**Step 3: Commit**

```bash
git add orchestrator/src/orchestrator.ts
git commit -m "feat(orchestrator): implement two-session bridge with streaming"
```

---

### Task 5: Implement CLI entry point

**Files:**
- Create: `orchestrator/src/index.ts`

**Step 1: Write the CLI entry**

```typescript
// orchestrator/src/index.ts

import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { runTest } from './orchestrator.js';
import type { TestCase } from './types.js';

function parseArgs(): { testPath: string; appUrl: string } {
  const args = process.argv.slice(2);
  let testPath = '';
  let appUrl = '';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--test' && args[i + 1]) testPath = args[++i];
    if (args[i] === '--url' && args[i + 1]) appUrl = args[++i];
  }

  if (!testPath || !appUrl) {
    console.error('Usage: npx tsx src/index.ts --test <path-to-test.json> --url <app-url>');
    process.exit(1);
  }

  return { testPath, appUrl };
}

async function main() {
  const { testPath, appUrl } = parseArgs();

  // Read test case
  const raw = readFileSync(resolve(testPath), 'utf-8');
  const testCase: TestCase = JSON.parse(raw);

  console.log(`\n====================================`);
  console.log(`  Test: ${testCase.id} — ${testCase.title}`);
  console.log(`  URL:  ${appUrl}`);
  console.log(`  Steps: ${testCase.steps.length}`);
  console.log(`====================================\n`);

  // Run test
  const report = await runTest({
    testCase,
    appUrl,
    githubToken: process.env.GITHUB_TOKEN,
    cliPath: process.env.COPILOT_CLI_PATH,
  });

  // Write report
  const slug = 'webchart';
  const outputDir = resolve(`output/${slug}`);
  mkdirSync(outputDir, { recursive: true });

  const reportPath = resolve(outputDir, `regression-${testCase.id}.json`);
  writeFileSync(reportPath, JSON.stringify(report, null, 2));

  console.log(`\n====================================`);
  console.log(`  Result: ${report.status.toUpperCase()}`);
  console.log(`  Steps: ${report.steps.filter(s => s.status === 'pass').length} pass, ${report.steps.filter(s => s.status === 'fail').length} fail, ${report.steps.filter(s => s.status === 'blocked').length} blocked`);
  console.log(`  Report: ${reportPath}`);
  console.log(`====================================\n`);

  process.exit(report.status === 'pass' ? 0 : 1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
```

**Step 2: Verify TypeScript compiles**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: No errors

**Step 3: Smoke test (dry run — will fail without Copilot CLI, but verifies module loading)**

Run: `cd orchestrator && npx tsx src/index.ts --test ../mock/test-case-C90001.json --url "https://example.com" 2>&1 || true`
Expected: Should start, print test info, then fail on CopilotClient connection (expected for MVP — confirms wiring works)

**Step 4: Commit**

```bash
git add orchestrator/src/index.ts
git commit -m "feat(orchestrator): add CLI entry point with arg parsing and report output"
```

---

### Task 6: Add .gitignore and finalize

**Files:**
- Create: `orchestrator/.gitignore`

**Step 1: Create .gitignore**

```
node_modules/
dist/
*.tsbuildinfo
```

**Step 2: Verify full project structure**

Run: `find orchestrator/src -name '*.ts' | sort`
Expected:
```
orchestrator/src/index.ts
orchestrator/src/orchestrator.ts
orchestrator/src/prompts/regression.ts
orchestrator/src/prompts/visual-check.ts
orchestrator/src/types.ts
orchestrator/src/verify.ts
```

**Step 3: Final typecheck**

Run: `cd orchestrator && npx tsc --noEmit`
Expected: No errors

**Step 4: Commit**

```bash
git add orchestrator/.gitignore
git commit -m "chore(orchestrator): add gitignore"
```

---

### Task 7: Commit design documents

**Step 1: Commit plans**

```bash
git add docs/plans/2026-03-25-orchestrator-mvp-design.md docs/plans/2026-03-25-orchestrator-mvp-plan.md
git commit -m "docs: add orchestrator MVP design and implementation plan"
```

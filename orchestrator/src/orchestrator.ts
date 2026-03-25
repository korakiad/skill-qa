import { CopilotClient } from '@github/copilot-sdk';
import type { CopilotSession } from '@github/copilot-sdk';
import { buildRegressionPrompt } from './prompts/regression.js';
import { visualCheckPrompt } from './prompts/visual-check.js';
import { verifyScreenshot, extractScreenshotPath } from './verify.js';
import type { TestCase, StepResult, TestReport, VisualCheckResult } from './types.js';
import { classifyTool } from './visual-check-tool.js';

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

export async function runTest(config: OrchestratorConfig): Promise<TestReport> {
  const { testCase, appUrl, headed = false, credentials, githubToken, cliPath } = config;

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
        model: 'claude-sonnet-4.6',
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
      }),
      client.createSession({
        model: 'claude-haiku-4.5',  // id confirmed via listModels
        systemMessage: { mode: 'replace', content: visualCheckPrompt },
        tools: [classifyTool],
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
    const headedFlag = headed ? ' --headed' : '';
    const authInstructions = credentials
      ? `\n\nIf you encounter a login/authentication page, use these credentials:\n- Username: ${credentials.username}\n- Password: ${credentials.password}\nFill in the fields and submit the form before proceeding.`
      : '';

    console.log(`\n=== INIT: Opening ${appUrl}${headed ? ' (headed)' : ''} ===\n`);
    await qaSession.sendAndWait({
      prompt: `Open the app at ${appUrl} using: playwright-cli open ${appUrl} --browser=chrome${headedFlag} --persistent
Then take a snapshot to find the sub-app frame. Report what you find.${authInstructions}`,
    }, QA_TIMEOUT);

    // Execute each test step
    const results: StepResult[] = [];
    let previousFailed: number | null = null;

    for (const step of testCase.steps) {
      console.log(`\n=== STEP ${step.step_no}: ${step.action} ===\n`);

      // Check if blocked by previous failure
      if (previousFailed !== null) {
        const depCheck = await qaSession.sendAndWait({
          prompt: `Does step ${step.step_no} ("${step.action}") depend on step ${previousFailed} which failed? Answer YES or NO, one word only.`,
        }, 120_000);

        if (depCheck?.data.content.trim().toUpperCase().startsWith('YES')) {
          results.push({
            step_no: step.step_no,
            action: step.action,
            expected: norm(step.expected),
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
Expected result: ${norm(step.expected)}

Take a snapshot, find the right element, execute the action, then take a screenshot.
Remember to report SCREENSHOT: <path> on its own line.`,
      }, QA_TIMEOUT);

      if (!stepResponse) {
        results.push({
          step_no: step.step_no,
          action: step.action,
          expected: norm(step.expected),
          status: 'fail',
          actual: 'No response from qa-regression session',
        });
        previousFailed = step.step_no;
        continue;
      }

      // Extract screenshot path
      const screenshotPath = extractScreenshotPath(stepResponse.data.content);

      if (!screenshotPath) {
        results.push({
          step_no: step.step_no,
          action: step.action,
          expected: norm(step.expected),
          status: 'fail',
          actual: 'Agent did not report a screenshot path',
        });
        previousFailed = step.step_no;
        continue;
      }

      // Bridge to visual-check
      console.log(`\n--- VISUAL CHECK: ${screenshotPath} ---\n`);
      const vcResult: VisualCheckResult = await verifyScreenshot(
        vcSession, qaSession, screenshotPath, norm(step.expected), step.action,
      );

      console.log(`\n[visual-check] ${vcResult.status} — ${vcResult.description}`);

      // Handle visual-check result
      let stepStatus: 'pass' | 'fail' = 'pass';
      const actual = vcResult.description;

      switch (vcResult.status) {
        case 'READY':
          stepStatus = 'pass';
          await qaSession.sendAndWait({
            prompt: `VISUAL_CHECK: READY — ${vcResult.description}. Step ${step.step_no} passed. Proceed.`,
          }, 120_000);
          break;

        case 'UNEXPECTED':
          stepStatus = 'fail';
          await qaSession.sendAndWait({
            prompt: `VISUAL_CHECK: UNEXPECTED — ${vcResult.description}. React to this state (close dialog, handle error, etc.) and report what happened.`,
          }, QA_TIMEOUT);
          break;

        case 'MISMATCH':
          stepStatus = 'fail';
          await qaSession.sendAndWait({
            prompt: `VISUAL_CHECK: MISMATCH — ${vcResult.description}. ` +
              `If a dialog or blocker is visible, react to it (close, confirm, dismiss). ` +
              `Step ${step.step_no} recorded as failed.`,
          }, QA_TIMEOUT);
          break;

        case 'NOT_READY':
        case 'ERROR':
          stepStatus = 'fail';
          await qaSession.sendAndWait({
            prompt: `VISUAL_CHECK: ${vcResult.status} — ${vcResult.description}. Step ${step.step_no} failed.`,
          }, 120_000);
          break;
      }

      results.push({
        step_no: step.step_no,
        action: step.action,
        expected: norm(step.expected),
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

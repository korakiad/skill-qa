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

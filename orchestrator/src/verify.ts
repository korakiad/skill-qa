import { resolve } from 'path';
import type { CopilotSession } from '@github/copilot-sdk';
import type { VisualCheckResult, VisualStatus } from './types.js';

const VC_TIMEOUT = 120_000;  // 2min for classification
const QA_TIMEOUT = 900_000;  // 15min for playwright actions

const DIALOG_KEYWORDS = /dialog|confirmation|confirm|prompt|modal|alert|popup|"do you want to|replace|overwrite/i;

type Classification = { status: VisualStatus; reasoning: string; description: string };

const VALID_STATUSES: VisualStatus[] = ['READY', 'NOT_READY', 'UNEXPECTED', 'MISMATCH'];

/**
 * Try to extract a classification from a record of key-value pairs
 * (tool call arguments from toolRequests or event capture).
 */
function extractFromArgs(args: Record<string, unknown>): Classification | null {
  if (typeof args.status === 'string' && typeof args.description === 'string') {
    if (VALID_STATUSES.includes(args.status as VisualStatus)) {
      return {
        status: args.status as VisualStatus,
        reasoning: typeof args.reasoning === 'string' ? args.reasoning : '',
        description: args.description,
      };
    }
  }
  return null;
}

/**
 * Parse classification from the model's text content.
 * Used as fallback when tool call args are not available.
 */
export function parseClassification(text: string): Classification {
  // Try JSON (in case content contains tool result as text)
  try {
    const parsed = JSON.parse(text);
    const result = extractFromArgs(parsed);
    if (result) return result;
  } catch {
    // Not JSON — try legacy parsing
  }

  // Legacy fallback: parse free-text "STATUS — description"
  const line = text.trim().split('\n')[0];
  for (const s of VALID_STATUSES) {
    if (line.startsWith(s)) {
      const description = line.replace(new RegExp(`^${s}\\s*[—–-]\\s*`), '').trim();
      return { status: s, reasoning: '', description };
    }
  }

  return { status: 'ERROR', reasoning: '', description: `Could not parse classification: ${line}` };
}

export async function verifyScreenshot(
  vcSession: CopilotSession,
  qaSession: CopilotSession,
  screenshotPath: string,
  expected: string,
  action: string,
  maxRetries = 2,
): Promise<VisualCheckResult> {
  let currentScreenshot = screenshotPath;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      // Capture tool args via event listener (most reliable source)
      let capturedToolArgs: Record<string, unknown> | null = null;
      const unsubscribe = vcSession.on((event) => {
        if (event.type === 'tool.execution_start'
          && event.data.toolName === 'classify_screenshot') {
          capturedToolArgs = event.data.arguments as Record<string, unknown>;
        }
      });

      const response = await vcSession.sendAndWait(
        {
          prompt: `Action: "${action}"\nExpected outcome: "${expected}"\nClassify what you see.`,
          attachments: [{ type: 'file', path: resolve(currentScreenshot) }],
        },
        VC_TIMEOUT,
      );
      unsubscribe();

      if (!response) {
        return {
          status: 'ERROR',
          description: 'No response from visual-check session',
          retries_used: attempt,
          screenshot: currentScreenshot,
        };
      }

      // Extract classification: event capture → toolRequests → content parsing
      let classification: Classification | null = null;

      // Strategy 1: Tool args captured from event
      if (capturedToolArgs) {
        classification = extractFromArgs(capturedToolArgs);
      }

      // Strategy 2: toolRequests on the response object
      if (!classification) {
        const toolReq = (response.data as Record<string, unknown>).toolRequests as
          Array<{ name: string; arguments?: Record<string, unknown> }> | undefined;
        const classifyReq = toolReq?.find(r => r.name === 'classify_screenshot');
        if (classifyReq?.arguments) {
          classification = extractFromArgs(classifyReq.arguments);
        }
      }

      // Strategy 3: Parse text content (JSON or legacy free-text)
      if (!classification) {
        classification = parseClassification(response.data.content);
      }

      const { status, reasoning, description } = classification;

      // READY or UNEXPECTED — return immediately
      if (status === 'READY' || status === 'UNEXPECTED') {
        return { status, description, reasoning, retries_used: attempt, screenshot: currentScreenshot };
      }

      // MISMATCH — allow 1 retry, then final
      if (status === 'MISMATCH' && attempt > 0) {
        return { status, description, reasoning, retries_used: attempt, screenshot: currentScreenshot };
      }

      // NOT_READY or first MISMATCH — ask qa-regression to act
      if (attempt < maxRetries) {
        const hasDialog = DIALOG_KEYWORDS.test(description) || DIALOG_KEYWORDS.test(reasoning);

        const retryPrompt = hasDialog
          ? `A dialog is blocking the action: "${description}". React to it (click OK/Yes/confirm to proceed), then take another screenshot. Report the new SCREENSHOT: path.`
          : status === 'MISMATCH'
            ? `The screen shows: "${description}". If a dialog or blocker is visible, react to it. Otherwise wait 1 second. Then take another screenshot. Report the new SCREENSHOT: path.`
            : 'Page not ready yet. Wait 1 second, then take another screenshot. Report the new SCREENSHOT: path.';

        const retryResponse = await qaSession.sendAndWait(
          { prompt: retryPrompt },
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

import { resolve } from 'path';
import type { CopilotSession } from '@github/copilot-sdk';
import type { VisualCheckResult, VisualStatus } from './types.js';

const VC_TIMEOUT = 120_000;  // 2min for classification
const QA_TIMEOUT = 900_000;  // 15min for playwright actions

const DIALOG_KEYWORDS = /dialog|confirmation|confirm|prompt|modal|alert|popup|"do you want to|replace|overwrite/i;

/**
 * Parse classification from tool call result.
 * The visual-check agent is forced to call classify_screenshot tool,
 * so the response contains structured { status, reasoning, description }.
 */
export function parseClassification(text: string): { status: VisualStatus; reasoning: string; description: string } {
  // Try to parse as JSON (tool call result)
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed.status === 'string' && typeof parsed.description === 'string') {
      const validStatuses: VisualStatus[] = ['READY', 'NOT_READY', 'UNEXPECTED', 'MISMATCH'];
      if (validStatuses.includes(parsed.status)) {
        return {
          status: parsed.status,
          reasoning: parsed.reasoning || '',
          description: parsed.description,
        };
      }
    }
  } catch {
    // Not JSON — fall through to legacy parsing
  }

  // Legacy fallback: parse free-text "STATUS — description"
  const line = text.trim().split('\n')[0];
  const statuses: VisualStatus[] = ['READY', 'NOT_READY', 'UNEXPECTED', 'MISMATCH'];
  for (const s of statuses) {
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
      const response = await vcSession.sendAndWait(
        {
          prompt: `Action: "${action}"\nExpected outcome: "${expected}"\nClassify what you see.`,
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

      const { status, reasoning, description } = parseClassification(response.data.content);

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

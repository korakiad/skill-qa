import { resolve } from 'path';
import type { CopilotSession } from '@github/copilot-sdk';
import type { VisualCheckResult, VisualStatus } from './types.js';

const VC_TIMEOUT = 120_000;  // 2min for classification
const QA_TIMEOUT = 900_000;  // 15min for playwright actions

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

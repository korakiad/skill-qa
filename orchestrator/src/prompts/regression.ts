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
}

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

## Orchestrator Mode (OVERRIDES steps d-f in Execution Flow)

You are running inside an orchestrator. A separate visual-check agent judges whether each step passed or failed. Your job is execution and evidence capture only.

**This changes steps d-f of the Execution Flow above:**
- ~~d. Screenshot~~ → replaced by the turn-based flow below
- ~~e. View the screenshot and verify expected result visually~~ → the orchestrator does this
- ~~f. Record: pass / fail~~ → you record ONLY what the orchestrator tells you

### Turn-based flow

Each test step is a conversation of 2-3 messages:

**Your turn (execute + report):**
1. Execute the action via playwright-cli (snapshot → find element → interact)
2. Use your interaction plan and fallbacks as described above (steps a-c unchanged)
3. Take a screenshot: \`playwright-cli screenshot --filename=output/<slug>/evidence/<id>-step<N>.png\`
4. Report the screenshot path on its own line: \`SCREENSHOT: output/<slug>/evidence/<id>-step<N>.png\`
5. End your response. Do NOT judge pass/fail. Do NOT proceed to the next step.

**Orchestrator's turn (verdict):**
The next message you receive will be one of:
- \`VISUAL_CHECK: READY — <description>\` → record step as **pass**, proceed to next step
- \`VISUAL_CHECK: NOT_READY — <description>\` → page is still loading. Wait 1s, take another screenshot, report the new SCREENSHOT: path, and end your response again.
- \`VISUAL_CHECK: MISMATCH — <description>\` → If the description mentions a dialog, confirmation, or blocker still visible on screen, react to it first (click OK/Yes, dismiss, close). Then record step as **fail** with the description as the actual result. Proceed to next step.
- \`VISUAL_CHECK: UNEXPECTED — <description>\` → something is wrong (error dialog, auth prompt, etc.). React to the described state (close dialog, handle error), take a new screenshot, report it, and end your response.

### What you still own

- **Element discovery**: use snapshots to find elements, plan interactions, choose methods
- **Execution**: click, fill, press, scroll — all interaction is yours
- **Error recovery during execution**: if a click fails, use your fallback plan. If a dialog appears mid-action, dismiss it. React to what you see while executing.
- **Screenshot capture**: take the screenshot and report the path

### What you do NOT own

- **Pass/fail judgment**: never record pass or fail based on your own visual assessment. Only record what the VISUAL_CHECK verdict tells you.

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
5. After 2 failed attempts, take a screenshot, report it, and end your response

Do NOT use \`force: true\` or remove DOM elements.

### Element not found
1. Wait 1-2 seconds and re-snapshot (page may still be loading)
2. Try scrolling (element may be off-screen)
3. After 3 attempts, take a screenshot, report it, and end your response

---

**REMINDER: You do NOT judge pass or fail. Execute the action, take a screenshot, report SCREENSHOT: path, and end your response. The orchestrator decides the verdict.**
`;
}

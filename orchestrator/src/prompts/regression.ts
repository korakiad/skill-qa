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

## Interaction Rules

### Always use snapshot refs
- Use \`playwright-cli snapshot\` to get element refs (e.g. [ref=f13e60])
- Use \`playwright-cli click <ref>\`, \`playwright-cli fill <ref> <value>\`, etc. with those refs
- Snapshot refs already resolve elements inside nested iframes — you do NOT need to manually navigate frame chains
- NEVER use \`playwright-cli run-code\` or \`page.frame()\` to click elements. The snapshot refs handle frame nesting for you.

### Click intercepted by another element
When \`playwright-cli click\` fails with "element is intercepted by another element":
1. Read the error — Playwright names the blocking element
2. Take a fresh snapshot and look for the blocker
3. **If the blocker is visible** (modal, dialog, tooltip) — dismiss it: click its close button, press Escape, etc. Then retry the click.
4. **If the blocker is NOT visible** (invisible overlay, no meaningful UI) — use native DOM click to bypass hit-testing:
   \`playwright-cli eval "el => el.click()" <ref>\`
   This calls the browser's native \`.click()\` which ignores overlapping elements. It works across iframe boundaries via snapshot refs and does not modify the DOM.
5. After 2 failed attempts, report the step as fail

Do NOT use \`force: true\` clicks or remove DOM elements — forced clicks bypass event listeners, and removing overlays may break app functionality (e.g. chart interaction layers).

### Element not found
When a snapshot does not show the expected element:
1. The page may still be loading — wait 1-2 seconds and take another snapshot
2. The element may be off-screen — try scrolling
3. After 3 attempts, report the step as fail with what you actually see
`;
}

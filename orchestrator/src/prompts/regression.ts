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

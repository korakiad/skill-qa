import 'dotenv/config';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { resolve } from 'path';
import { runTest } from './orchestrator.js';
import type { TestCase } from './types.js';

function parseArgs(): { testPath: string; appUrl: string; headed: boolean } {
  const args = process.argv.slice(2);
  let testPath = '';
  let appUrl = '';
  let headed = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--test' && args[i + 1]) testPath = args[++i];
    if (args[i] === '--url' && args[i + 1]) appUrl = args[++i];
    if (args[i] === '--headed') headed = true;
  }

  if (!testPath || !appUrl) {
    console.error('Usage: npx tsx src/index.ts --test <path-to-test.json> --url <app-url> [--headed]');
    process.exit(1);
  }

  return { testPath, appUrl, headed };
}

async function main() {
  const { testPath, appUrl, headed } = parseArgs();

  // Read test case and normalize expected fields (string[] → string)
  const raw = readFileSync(resolve(testPath), 'utf-8');
  const parsed = JSON.parse(raw);
  const testCase: TestCase = {
    ...parsed,
    steps: parsed.steps.map((s: { step_no: number; action: string; expected: string | string[] }) => ({
      ...s,
      expected: Array.isArray(s.expected) ? s.expected.join('; ') : s.expected,
    })),
  };

  console.log(`\n====================================`);
  console.log(`  Test: ${testCase.id} — ${testCase.title}`);
  console.log(`  URL:  ${appUrl}`);
  console.log(`  Steps: ${testCase.steps.length}`);
  console.log(`====================================\n`);

  // Run test
  const report = await runTest({
    testCase,
    appUrl,
    headed,
    credentials: (process.env.L_USERNAME && process.env.L_PASSWORD)
      ? { username: process.env.L_USERNAME, password: process.env.L_PASSWORD }
      : undefined,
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

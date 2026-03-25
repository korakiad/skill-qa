import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { resolve } from 'path';
import { runTest } from './orchestrator.js';
import type { TestCase } from './types.js';

function parseArgs(): { testPath: string; appUrl: string } {
  const args = process.argv.slice(2);
  let testPath = '';
  let appUrl = '';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--test' && args[i + 1]) testPath = args[++i];
    if (args[i] === '--url' && args[i + 1]) appUrl = args[++i];
  }

  if (!testPath || !appUrl) {
    console.error('Usage: npx tsx src/index.ts --test <path-to-test.json> --url <app-url>');
    process.exit(1);
  }

  return { testPath, appUrl };
}

async function main() {
  const { testPath, appUrl } = parseArgs();

  // Read test case
  const raw = readFileSync(resolve(testPath), 'utf-8');
  const testCase: TestCase = JSON.parse(raw);

  console.log(`\n====================================`);
  console.log(`  Test: ${testCase.id} — ${testCase.title}`);
  console.log(`  URL:  ${appUrl}`);
  console.log(`  Steps: ${testCase.steps.length}`);
  console.log(`====================================\n`);

  // Run test
  const report = await runTest({
    testCase,
    appUrl,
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

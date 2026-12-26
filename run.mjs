// Runs the key feature tests against one gateway image.
//
//   npm test                                          the latest release
//   npm test -- my-image:tag                          any image
//   npm test -- my-image:tag tests/costs.test.mjs     only some of the tests
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { Gateway } from './lib/gateway.mjs';
import { createCertificate } from './stack/certificate.mjs';
import { boot, pull, removeAll, saveLogs } from './stack/stack.mjs';

const LATEST = 'manifestdotbuild/manifest:latest';
const [image = LATEST, ...only] = process.argv.slice(2);

/** Starts the gateway most tests share. Returns what lib/shared.mjs needs. */
async function startSharedGateway() {
  const stack = await boot('shared', { image });
  const owner = await new Gateway(stack).firstRun();
  // The first key connects the providers. The keys the tests create next can all use them.
  await owner.firstKey('first');
  return { GATEWAY_URL: stack.url, FAKES_URL: stack.fakesUrl, OWNER_COOKIE: owner.cookie };
}

async function runTests(env) {
  const all = readdirSync(join(import.meta.dirname, 'tests')).map((name) => `tests/${name}`);
  const args = [
    ...['--test', '--test-concurrency', '20', '--test-timeout', '240000'],
    ...['--test-reporter', 'spec', '--test-reporter-destination', 'stdout'],
    ...['--test-reporter', './report.mjs', '--test-reporter-destination', report],
    ...(only.length ? only : all),
  ];
  const tests = spawn(process.execPath, args, {
    cwd: import.meta.dirname,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  const [code] = await once(tests, 'exit');
  return code === 0;
}

const runDir = join(import.meta.dirname, 'output', randomBytes(3).toString('hex'));
const report = join(runDir, 'report.md');
mkdirSync(runDir, { recursive: true });
Object.assign(process.env, {
  GUARD_RUN_DIR: runDir,
  IMAGE: image,
  // An upgrade starts from the latest release, or from an older one to test the latest itself.
  OLD_IMAGE: image === LATEST ? 'manifestdotbuild/manifest:6.34' : LATEST,
});
process.once('SIGINT', () => {}); // Ctrl+C stops the tests, then the cleanup below still runs.

let passed = false;
try {
  createCertificate(runDir);
  if (image === LATEST) await pull(LATEST);
  console.log(`Starting ${image}`);
  passed = await runTests(await startSharedGateway());
} catch (error) {
  writeFileSync(report, `## ❌ The tests could not start\n\n${error.message}\n`);
}

const page = readFileSync(report, 'utf8');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, page);
if (!passed) {
  await saveLogs(join(runDir, 'gateway.log'));
  console.log(`\n${page}\nThe gateway's logs are in ${runDir}`);
}
await removeAll();
if (passed) rmSync(runDir, { recursive: true });
process.exitCode = passed ? 0 : 1;

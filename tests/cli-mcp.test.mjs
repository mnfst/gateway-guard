import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import { gateway, owner } from '../lib/shared.mjs';

const CLI = fileURLToPath(import.meta.resolve('mnfst-gateway-cli/bin/mnfst.js'));

/** What `mnfst login` does with the browser: the signed-in user approves, the CLI gets a token. */
async function cliToken() {
  const code_verifier = randomBytes(32).toString('base64url');
  const code_challenge = createHash('sha256').update(code_verifier).digest('base64url');
  const state = randomBytes(16).toString('base64url');
  const approval = { state, code_challenge, code_challenge_method: 'S256' };
  const { code } = await owner.api('POST', '/cli/authorize', approval);
  const body = { code, state, code_verifier };
  const { json } = await gateway.call('POST', '/api/v1/cli/token', { body });
  return json.token;
}

/** Runs the published CLI with its own empty home, and returns what it printed. */
async function mnfst(home, args, input = '') {
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    XDG_CONFIG_HOME: home,
    MANIFEST_URL: gateway.url,
    MANIFEST_TELEMETRY_DISABLED: '1',
  };
  const cli = spawn(process.execPath, [CLI, ...args], { env });
  cli.stdin.end(input);
  const [output, errors] = await Promise.all([
    text(cli.stdout),
    text(cli.stderr),
    once(cli, 'close'),
  ]);
  assert.equal(cli.exitCode, 0, `mnfst ${args.join(' ')} failed: ${errors || output}`);
  return output;
}

describe('CLI and MCP', { concurrency: true }, () => {
  test('Published mnfst CLI: log in, create a key, list keys', async () => {
    const home = mkdtempSync(join(process.env.GUARD_RUN_DIR, 'cli-'));
    const keyFile = join(home, 'key');
    await mnfst(home, ['login', '--token-stdin'], await cliToken());
    const create = ['agent', 'create', '--name', 'from-cli', '--platform', 'openai-sdk'];
    await mnfst(home, [...create, '--key-file', keyFile]);
    assert.match(readFileSync(keyFile, 'utf8'), /mnfst_/);
    assert.match(await mnfst(home, ['agent', 'list']), /from-cli/);
  });

  test("MCP: a client that isn't signed in is told how to sign in", async () => {
    const answer = await gateway.call('POST', '/api/v1/mcp', {
      body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      headers: { accept: 'application/json, text/event-stream' },
    });
    assert.equal(answer.status, 401);
    const [, metadata] =
      /resource_metadata="([^"]+)"/.exec(answer.headers.get('www-authenticate')) ?? [];
    assert.ok(metadata, 'the answer does not say where to sign in');
    const { status, json } = await gateway.call('GET', new URL(metadata).pathname);
    assert.equal(status, 200);
    assert.equal(json?.resource, `${gateway.url}/api/v1/mcp`);
    assert.ok(json.authorization_servers.length, 'no server to sign in with');
  });
});

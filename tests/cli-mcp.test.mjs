import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { gateway, owner } from '../lib/shared.mjs';
import { mnfst } from '../stack/cli.mjs';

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

describe('CLI and MCP', { concurrency: true }, () => {
  test('mnfst CLI: log in, create a key, list keys', async () => {
    const home = mkdtempSync(join(process.env.GUARD_RUN_DIR, 'cli-'));
    const keyFile = join(home, 'key');
    await mnfst(gateway.url, home, ['login', '--token-stdin'], await cliToken());
    const create = ['agent', 'create', '--name', 'from-cli', '--platform', 'openai-sdk'];
    await mnfst(gateway.url, home, [...create, '--key-file', keyFile]);
    assert.match(readFileSync(keyFile, 'utf8'), /mnfst_/);
    assert.match(await mnfst(gateway.url, home, ['agent', 'list']), /from-cli/);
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

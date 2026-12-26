import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Key, OWNER } from '../lib/gateway.mjs';
import { gateway, owner } from '../lib/shared.mjs';
import { until } from '../lib/until.mjs';

describe('Keys, accounts and privacy', { concurrency: true }, () => {
  test('Rotate or delete a key: the old one stops at once, and the rotated one works', async () => {
    const old = await owner.readyKey('rotated');
    assert.equal((await old.ask('hi')).status, 200);

    const { apiKey } = await owner.api('POST', '/agents/rotated/rotate-key');
    const rotated = new Key(owner, 'rotated', apiKey);
    assert.equal((await old.ask('hi')).status, 401);
    assert.equal((await rotated.ask('hi')).reply, 'pong from openai/gpt-4o');

    await owner.api('DELETE', '/agents/rotated');
    assert.equal((await rotated.ask('hi')).status, 401);
  });

  test("Two accounts: one can't see the other's keys, requests or key secrets", async () => {
    const key = await owner.readyKey('private');
    await key.ask('hi');
    await key.log();

    const stranger = await gateway.signUp('stranger');
    const theirs = await stranger.firstKey('theirs');
    await theirs.ask('hi');
    await theirs.log();

    const names = (list) => list.map(({ agent_name }) => agent_name);
    assert.deepEqual(names((await stranger.api('GET', '/agents')).agents), ['theirs']);
    assert.deepEqual(names((await stranger.api('GET', '/messages?range=24h')).items), ['theirs']);
    const { cookie } = stranger;
    const secret = await gateway.call('GET', '/api/v1/agents/private/key', { cookie });
    assert.equal(secret.status, 404);
  });

  test('Access: first-run setup works only once, a wrong password is refused, and the API asks for a login', async () => {
    const intruder = { name: 'Intruder', email: 'intruder@example.com', password: 'let-me-in-1' };
    const again = await gateway.call('POST', '/api/v1/setup/admin', { body: intruder });
    assert.equal(again.status, 409);

    const wrong = { email: OWNER.email, password: 'wrong-password' };
    const signIn = await gateway.call('POST', '/api/auth/sign-in/email', { body: wrong });
    assert.equal(signIn.status, 401);

    assert.equal((await gateway.call('GET', '/api/v1/agents')).status, 401);
    const nobody = new Key(owner, 'nobody', 'mnfst_not-a-real-key');
    assert.equal((await nobody.ask('hi')).status, 401);
  });

  test("Recording: when on, the prompt is saved with the request. When off, it isn't", async () => {
    const key = await owner.readyKey('recorded');
    const details = async () => {
      const [request] = await key.log();
      return JSON.stringify(await owner.api('GET', `/messages/${request.id}/details`));
    };

    await key.routing('PATCH', 'recording', { enabled: true });
    await key.ask('remember this');
    const saved = await until(async () => (await details()).includes('remember this'));
    assert.ok(saved, 'the prompt was not saved');

    await key.routing('PATCH', 'recording', { enabled: false });
    await key.ask('forget this');
    await key.log(2);
    // Give it the time it would need to be saved by mistake.
    const kept = await until(async () => (await details()).includes('forget this'), 2000);
    assert.ok(!kept, 'the prompt was saved anyway');
  });
});

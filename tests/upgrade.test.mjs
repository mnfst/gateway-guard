import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OPENAI_DOWN } from '../fakes/words.mjs';
import { Account, Gateway, Key, OWNER } from '../lib/gateway.mjs';
import { CLAUDE, OPENAI_KEY } from '../lib/providers.mjs';
import { boot, pull } from '../stack/stack.mjs';

const { IMAGE, OLD_IMAGE } = process.env;

test('Upgrade from an earlier release: login, keys, providers, fallbacks, budgets and history are still there', async () => {
  await pull(OLD_IMAGE);
  const stack = await boot('upgrade', { image: OLD_IMAGE });
  const gateway = new Gateway(stack);
  const before = await gateway.firstRun();
  const key = await before.firstKey('kept');
  await key.fallBackTo(CLAUDE);
  const budget = { metric_type: 'cost', threshold: 5, period: 'day', action: 'block' };
  await before.api('POST', '/notifications', { agent_name: key.name, ...budget });
  await key.ask('before the upgrade');
  const [oldRequest] = await key.log();

  await stack.switchTo(IMAGE);

  // The browser is still signed in, and the password still works.
  await new Account(gateway, before.cookie).api('GET', '/agents');
  const after = await gateway.signIn(OWNER);

  const sameKey = new Key(after, key.name, key.secret);
  assert.equal((await sameKey.ask('after the upgrade')).reply, 'pong from openai/gpt-4o');
  const [sent] = await gateway.received('after the upgrade');
  assert.equal(sent.auth, `Bearer ${OPENAI_KEY}`, 'the provider received another key');
  assert.match((await sameKey.ask(OPENAI_DOWN)).reply, /^pong from anthropic/);

  const [rule] = await after.api('GET', `/notifications?agent_name=${key.name}`);
  assert.ok(rule, 'the budget is gone');
  assert.equal(Number(rule.threshold), budget.threshold);
  assert.equal(rule.action, 'block');

  const history = await sameKey.log(3);
  const sameRequest = history.find(({ id }) => id === oldRequest.id);
  assert.ok(sameRequest, 'the old request is gone');
  assert.equal(Number(sameRequest.cost), 0.0075);
});

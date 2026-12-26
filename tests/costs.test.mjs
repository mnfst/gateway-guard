import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, test } from 'node:test';
import { gateway, owner } from '../lib/shared.mjs';
import { until } from '../lib/until.mjs';

// One request to gpt-4o costs $0.0075, so two of them go over this limit.
const ONE_CENT_A_DAY = { metric_type: 'cost', threshold: 0.01, period: 'day' };

/** Sends requests until one is refused, and checks that this one never reached a provider. */
async function spendUntilBlocked(key) {
  let prompt;
  let answer;
  const blocked = await until(async () => {
    prompt = `over budget ${randomUUID()}`;
    answer = await key.ask(prompt);
    return answer.text.includes('M200');
  });
  assert.ok(blocked, `requests are still answered: ${answer.text.slice(0, 200)}`);
  assert.deepEqual(await gateway.received(prompt), [], 'the provider was called anyway');
}

describe('Costs and budgets', { concurrency: true }, () => {
  test('Exact cost: 1,000 tokens in and 500 out on gpt-4o are logged at $0.0075', async () => {
    const key = await owner.readyKey('cost');
    await key.ask('hi');
    const [request] = await key.log();
    assert.equal(request.status, 'success');
    assert.equal(request.model, 'gpt-4o');
    assert.equal(Number(request.input_tokens), 1000);
    assert.equal(Number(request.output_tokens), 500);
    assert.equal(Number(request.cost), 0.0075);
  });

  test('Overview: two of those show 2 requests, 3,000 tokens and $0.015', async () => {
    const key = await owner.readyKey('overview');
    await key.ask('one');
    await key.ask('two');
    await key.log(2);
    const { summary } = await owner.api('GET', `/overview?range=24h&agent_name=${key.name}`);
    assert.equal(summary.messages.value, 2);
    assert.equal(summary.tokens_today.value, 3000);
    assert.equal(summary.cost_today.value.toFixed(4), '0.0150');
  });

  test("Budget on a key: once it is spent, requests are blocked and the provider isn't called", async () => {
    const key = await owner.readyKey('budget');
    const budget = { agent_name: key.name, ...ONE_CENT_A_DAY, action: 'block' };
    await owner.api('POST', '/notifications', budget);
    assert.equal((await key.ask('within budget')).reply, 'pong from openai/gpt-4o');
    await spendUntilBlocked(key);
  });

  test('Budget on a tag: same, and the log can be filtered by that tag', async () => {
    const key = await owner.readyKey('tagged', { tags: { project: 'moon' } });
    const untagged = await owner.readyKey('untagged');
    const budget = { tag_name: 'project', tag_value: 'moon', ...ONE_CENT_A_DAY, action: 'block' };
    await owner.api('POST', '/notifications', budget);
    assert.equal((await key.ask('within budget')).reply, 'pong from openai/gpt-4o');
    await untagged.ask('not this one');
    await untagged.log();
    await spendUntilBlocked(key);

    const { items } = await owner.api('GET', '/messages?range=24h&limit=50&tag.project=moon');
    assert.deepEqual([...new Set(items.map(({ agent_name }) => agent_name))], ['tagged']);
  });

  test('Alert: the email is sent, and requests keep working', async () => {
    const key = await owner.readyKey('alert');
    await owner.api('POST', '/notifications/email-provider', {
      provider: 'resend',
      apiKey: 're_fake_key_12345678',
      notificationEmail: 'owner@example.com',
    });
    const alert = { agent_name: key.name, ...ONE_CENT_A_DAY, action: 'notify' };
    await owner.api('POST', '/notifications', alert);
    await key.ask('one');
    await key.ask('two');
    await key.log(2);

    const email = await until(async () => {
      await owner.api('POST', '/notifications/trigger-check');
      const calls = await gateway.calls();
      return calls.find(
        ({ host, body }) => host === 'api.resend.com' && body.subject.includes(key.name),
      );
    });
    assert.ok(email, 'no email was sent');
    assert.deepEqual([email.body.to].flat(), ['owner@example.com']);
    assert.equal((await key.ask('three')).reply, 'pong from openai/gpt-4o');
  });
});

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { BOGUS_PARAM, EVERYONE_DOWN, OPENAI_DOWN, PLAN_USED_UP } from '../fakes/words.mjs';
import { CLAUDE, CLAUDE_PLAN, CLAUDE_SUBSCRIPTION, GPT, GPT_MINI } from '../lib/providers.mjs';
import { gateway, owner } from '../lib/shared.mjs';

describe('Routing', { concurrency: true }, () => {
  test('OpenAI is down: Claude answers, and the log shows both attempts', async () => {
    const key = await owner.readyKey('fallback');
    await key.fallBackTo(CLAUDE);
    assert.equal((await key.ask(OPENAI_DOWN)).reply, `pong from anthropic/${CLAUDE.model}`);

    const [request] = await key.log();
    assert.equal(request.status, 'success');
    assert.equal(request.attempt_count, 2);
    assert.equal(request.fallback_from_model, 'gpt-4o');
  });

  test('Subscription limit reached: the fallback model answers with its API key', async () => {
    // Another account: the owner may be connecting the same subscription right now.
    const subscriber = await gateway.signUp('subscriber');
    const key = await subscriber.firstKey('plan-limit');
    await key.connect('anthropic', CLAUDE_SUBSCRIPTION, 'subscription');
    await key.useModel(CLAUDE_PLAN);
    await key.fallBackTo(GPT);
    assert.equal((await key.ask(PLAN_USED_UP)).reply, 'pong from openai/gpt-4o');
  });

  test('Every model is down: the error lists each attempt, and the log says failed', async () => {
    const key = await owner.readyKey('all-down');
    await key.fallBackTo(CLAUDE);
    const { status, json } = await key.ask(EVERYONE_DOWN);
    assert.ok(status >= 500, `answered ${status}`);
    assert.match(json.error.message, /gpt-4o\b.*claude-sonnet-4-5/);

    const [request] = await key.log();
    assert.equal(request.status, 'failed');
  });

  test("Custom route: a request with the header x-task: cheap goes to the cheaper model, and other requests don't", async () => {
    const key = await owner.readyKey('header');
    const { id } = await key.routing('POST', 'header-tiers', {
      name: 'cheap',
      header_key: 'x-task',
      header_value: 'cheap',
      badge_color: 'indigo',
    });
    const cheaper = { model: GPT_MINI.model, route: GPT_MINI };
    await key.routing('PUT', `header-tiers/${id}/override`, cheaper);

    const cheap = await key.ask('hi', { headers: { 'x-task': 'cheap' } });
    assert.equal(cheap.reply, 'pong from openai/gpt-4o-mini');
    assert.equal((await key.ask('hi')).reply, 'pong from openai/gpt-4o');
  });

  test('Autofix: a request the provider rejects is repaired and answered', async () => {
    const key = await owner.readyKey('autofix');
    await key.routing('PATCH', 'autofix', { enabled: true });
    const { reply } = await key.ask('please repair me', { [BOGUS_PARAM]: 1 });
    assert.equal(reply, 'pong from openai/gpt-4o');

    const sent = (await gateway.received('please repair me')).filter(
      ({ host }) => host === 'api.openai.com',
    );
    assert.deepEqual(
      sent.map(({ body }) => BOGUS_PARAM in body),
      [true, false],
    );
  });
});

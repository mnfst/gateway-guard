import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CLAUDE_KEY, CLAUDE_PLAN, CLAUDE_SUBSCRIPTION, OPENAI_KEY } from '../lib/providers.mjs';
import { gateway, owner } from '../lib/shared.mjs';

describe('Providers and models', { concurrency: true }, () => {
  test("Model list: it shows auto and the connected providers' models, with the right price for gpt-4o", async () => {
    const key = await owner.readyKey('models');
    const { json } = await gateway.call('GET', '/v1/models', { secret: key.secret });
    const ids = json.data.map(({ id }) => id);
    for (const id of ['auto', 'openai/gpt-4o', 'anthropic/claude-sonnet-4-5-20250929']) {
      assert.ok(ids.includes(id), `${id} is not in the model list`);
    }
    const { models } = await owner.api('GET', '/model-prices');
    const price = models.find(({ model_name }) => model_name === 'openai/gpt-4o');
    assert.equal(price.input_price_per_million, 2.5);
    assert.equal(price.output_price_per_million, 10);
  });

  test('Claude subscription: the request uses the subscription token and costs $0', async () => {
    const key = await owner.createKey('subscription');
    await key.connect('anthropic', CLAUDE_SUBSCRIPTION, 'subscription');
    await key.useModel(CLAUDE_PLAN);
    const { reply } = await key.ask('paid by my plan');
    assert.equal(reply, 'pong from anthropic/claude-sonnet-5-5');

    const [sent] = await gateway.received('paid by my plan');
    assert.equal(sent.auth, `Bearer ${CLAUDE_SUBSCRIPTION}`, 'Claude received another credential');
    const [request] = await key.log();
    assert.equal(request.auth_type, 'subscription');
    assert.equal(Number(request.cost), 0);
  });

  test('Local model (Ollama): it answers', async () => {
    const key = await owner.createKey('local');
    await key.connect('ollama', undefined, 'local');
    const local = (await key.models()).find(({ provider }) => provider === 'ollama');
    await key.useModel({ provider: 'ollama', authType: 'local', model: local.model_name });
    assert.match((await key.ask('hi')).reply, /^pong from ollama\/llama3.2/);
  });

  test('Custom provider: its own address, key and prices are used', async () => {
    const key = await owner.createKey('custom');
    const { id } = await key.routing('POST', 'custom-providers', {
      name: 'My LLM',
      base_url: 'http://my-llm:8080/v1',
      apiKey: 'my-llm-key',
      models: [
        {
          model_name: 'my-model',
          input_price_per_million_tokens: 1,
          output_price_per_million_tokens: 2,
        },
      ],
    });
    await key.routing('PUT', 'tiers/default', { model: `custom:${id}/my-model` });
    assert.equal((await key.ask('hello my model')).reply, 'pong from my-llm/my-model');

    const [sent] = await gateway.received('hello my model');
    assert.equal(sent.auth, 'Bearer my-llm-key', 'the provider received another key');
    const [request] = await key.log();
    assert.equal(Number(request.cost), 0.002); // 1,000 tokens at $1 and 500 at $2, per million
  });

  test("Provider key added for one key: another existing key can't use it", async () => {
    const mine = await owner.createKey('mine');
    const other = await owner.createKey('other');
    await mine.connect('deepseek', 'sk-deepseek-only-for-mine');
    const model = 'deepseek/deepseek-chat';
    assert.equal((await mine.ask('hi', { model })).reply, 'pong from deepseek/deepseek-chat');

    await other.ask('not my provider', { model });
    assert.deepEqual(await gateway.received('not my provider'), []);
    const { text } = await gateway.call('GET', '/v1/models', { secret: other.secret });
    assert.doesNotMatch(text, /deepseek/);
  });

  test('Saved provider keys: they are never shown again', async () => {
    const key = await owner.readyKey('saved');
    for (const path of ['/providers', `/routing/${key.name}/providers`]) {
      const answer = JSON.stringify(await owner.api('GET', path));
      assert.match(answer, /openai/);
      assert.ok(!answer.includes(OPENAI_KEY), `${path} shows the OpenAI key`);
      assert.ok(!answer.includes(CLAUDE_KEY), `${path} shows the Anthropic key`);
    }
  });
});

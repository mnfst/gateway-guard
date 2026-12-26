import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { BAD_TEMPERATURE, USE_A_TOOL } from '../fakes/words.mjs';
import { OPENAI_KEY } from '../lib/providers.mjs';
import { gateway, owner } from '../lib/shared.mjs';
import { readStream } from '../lib/stream.mjs';

describe('Requests', { concurrency: true }, () => {
  test('Send a request: the model I chose answers, and the provider receives my provider key', async () => {
    const key = await owner.readyKey('send');
    assert.equal((await key.ask('hello from my app')).reply, 'pong from openai/gpt-4o');

    const [sent] = await gateway.received('hello from my app');
    assert.equal(sent.auth, `Bearer ${OPENAI_KEY}`, 'the provider received another key');
    assert.equal(sent.body.model, 'gpt-4o');
  });

  test('OpenAI, Anthropic and Responses formats: all three work, streamed or not', async () => {
    const key = await owner.readyKey('formats');
    const messages = [{ role: 'user', content: 'hi' }];
    const formats = [
      ['/v1/chat/completions', { messages }, (json) => json.choices[0].message.content],
      ['/v1/messages', { messages, max_tokens: 50 }, (json) => json.content[0].text],
      ['/v1/responses', { input: 'hi' }, (json) => json.output.at(-1).content[0].text],
    ];
    for (const [path, body, textOf] of formats) {
      const whole = await key.post(path, { model: 'auto', ...body });
      assert.equal(whole.status, 200, `${path} answered ${whole.status}: ${whole.text}`);
      assert.equal(textOf(whole.json), 'pong from openai/gpt-4o', path);

      const streamed = await key.post(path, { model: 'auto', stream: true, ...body });
      const expected = { text: 'pong from openai/gpt-4o', finished: true };
      assert.deepEqual(readStream(streamed.text), expected, `${path}, streamed`);
    }
  });

  test('Tool calls: the tool name and arguments come back intact, even when an Anthropic-format app uses an OpenAI model', async () => {
    const key = await owner.readyKey('tools');
    const schema = { type: 'object', properties: { city: { type: 'string' } } };
    const weather = { name: 'get_weather', description: 'The weather in a city' };

    const openai = await key.ask(USE_A_TOOL, {
      tools: [{ type: 'function', function: { ...weather, parameters: schema } }],
    });
    const [call] = openai.json.choices[0].message.tool_calls;
    assert.equal(call.function.name, 'get_weather');
    assert.deepEqual(JSON.parse(call.function.arguments), { city: 'Paris' });

    const anthropic = await key.post('/v1/messages', {
      model: 'auto',
      max_tokens: 50,
      messages: [{ role: 'user', content: USE_A_TOOL }],
      tools: [{ ...weather, input_schema: schema }],
    });
    assert.equal(anthropic.status, 200, `/v1/messages answered ${anthropic.text}`);
    const use = anthropic.json.content.find(({ type }) => type === 'tool_use');
    assert.ok(use, 'the answer has no tool call');
    assert.equal(use.name, 'get_weather');
    assert.deepEqual(use.input, { city: 'Paris' });
    assert.equal(anthropic.json.stop_reason, 'tool_use');
  });

  test('Ask for a specific model: that one answers, not the default', async () => {
    const key = await owner.readyKey('specific');
    const { reply } = await key.ask('hi', { model: 'gpt-4o-mini' });
    assert.equal(reply, 'pong from openai/gpt-4o-mini');
  });

  test("Ask for a model that doesn't exist: it is refused, and no provider is called", async () => {
    const key = await owner.readyKey('unknown');
    const { text } = await key.ask('is anybody there', { model: 'no-such-model' });
    assert.match(text, /M302/);
    assert.deepEqual(await gateway.received('is anybody there'), []);
  });

  test("The provider rejects a request: the app gets the provider's own error message", async () => {
    const key = await owner.readyKey('rejected');
    const { status, text } = await key.ask(BAD_TEMPERATURE);
    assert.equal(status, 400);
    assert.match(text, /Invalid 'temperature': must be between 0 and 2/);
  });
});

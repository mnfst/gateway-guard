import { events, json, named, notFound } from './reply.mjs';
import { EVERYONE_DOWN, PLAN_USED_UP, TOKENS_IN, TOKENS_OUT } from './words.mjs';

const MODELS = ['claude-sonnet-4-5-20250929', 'claude-haiku-4-5-20251001'];

const failure = (type, message) => ({ type: 'error', error: { type, message } });

export function anthropic(call, res) {
  const { path, auth, prompt } = call;
  if (path === '/v1/models') {
    const created_at = '2025-09-29T00:00:00Z';
    const list = MODELS.map((id) => ({ id, type: 'model', display_name: id, created_at }));
    return json(res, 200, { data: list, has_more: false });
  }
  if (prompt.includes(EVERYONE_DOWN)) {
    return json(res, 529, failure('overloaded_error', 'Overloaded'));
  }
  if (prompt.includes(PLAN_USED_UP) && auth.includes('sk-ant-oat')) {
    return json(res, 429, failure('rate_limit_error', 'You have reached your usage limit'));
  }
  if (path === '/v1/messages') return answer(call, res);
  notFound(call, res);
}

function answer({ body }, res) {
  const text = `pong from anthropic/${body.model}`;
  const message = {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: body.model,
    content: [{ type: 'text', text }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: TOKENS_IN, output_tokens: TOKENS_OUT },
  };
  if (!body.stream) return json(res, 200, message);

  const start = { ...message, content: [], stop_reason: null };
  start.usage = { input_tokens: TOKENS_IN, output_tokens: 1 };
  events(res, [
    named('message_start', { message: start }),
    named('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
    named('content_block_delta', { index: 0, delta: { type: 'text_delta', text } }),
    named('content_block_stop', { index: 0 }),
    named('message_delta', {
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: TOKENS_OUT },
    }),
    named('message_stop'),
  ]);
}

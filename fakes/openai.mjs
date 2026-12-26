import { chat, modelList } from './compatible.mjs';
import { events, json, named, notFound } from './reply.mjs';
import {
  BAD_TEMPERATURE,
  BOGUS_PARAM,
  EVERYONE_DOWN,
  OPENAI_DOWN,
  TOKENS_IN,
  TOKENS_OUT,
} from './words.mjs';

// The dashboard only shows its model search from 6 models up.
const MODELS = ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-5', 'gpt-5-mini', 'o3'];

const invalid = (message, param) => ({
  error: { message, type: 'invalid_request_error', param, code: 'invalid_value' },
});

export function openai(call, res) {
  const { path, body, prompt } = call;
  if (path === '/v1/models') return json(res, 200, modelList(MODELS));
  if (prompt.includes(OPENAI_DOWN) || prompt.includes(EVERYONE_DOWN)) {
    return json(res, 500, { error: { message: 'The server had an error', type: 'server_error' } });
  }
  if (prompt.includes(BAD_TEMPERATURE)) {
    return json(res, 400, invalid("Invalid 'temperature': must be between 0 and 2", 'temperature'));
  }
  if (body && BOGUS_PARAM in body) {
    return json(res, 400, invalid(`Unrecognized request argument: ${BOGUS_PARAM}`, BOGUS_PARAM));
  }
  if (path === '/v1/chat/completions') return chat('openai', call, res);
  if (path === '/v1/responses') return respond(call, res);
  notFound(call, res);
}

function respond({ body }, res) {
  const text = `pong from openai/${body.model}`;
  const part = { type: 'output_text', text, annotations: [] };
  const item = {
    id: 'm1',
    type: 'message',
    role: 'assistant',
    status: 'completed',
    content: [part],
  };
  const response = {
    id: 'r1',
    object: 'response',
    created_at: 1,
    status: 'completed',
    model: body.model,
    output: [item],
    usage: {
      input_tokens: TOKENS_IN,
      output_tokens: TOKENS_OUT,
      total_tokens: TOKENS_IN + TOKENS_OUT,
    },
  };
  if (!body.stream) return json(res, 200, response);

  const at = { item_id: 'm1', output_index: 0, content_index: 0 };
  const list = [
    ['response.created', { response: { ...response, status: 'in_progress', output: [] } }],
    ['response.output_item.added', { output_index: 0, item: { ...item, content: [] } }],
    ['response.content_part.added', { ...at, part: { ...part, text: '' } }],
    ['response.output_text.delta', { ...at, delta: text }],
    ['response.output_text.done', { ...at, text }],
    ['response.output_item.done', { output_index: 0, item }],
    ['response.completed', { response }],
  ];
  events(
    res,
    list.map(([type, fields], i) => named(type, { sequence_number: i, ...fields })),
  );
}

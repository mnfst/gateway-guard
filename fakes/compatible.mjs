// OpenAI's chat format, which most providers speak.
import { data, events, json, notFound } from './reply.mjs';
import { TOKENS_IN, TOKENS_OUT, USE_A_TOOL } from './words.mjs';

const usage = {
  prompt_tokens: TOKENS_IN,
  completion_tokens: TOKENS_OUT,
  total_tokens: TOKENS_IN + TOKENS_OUT,
};

export const modelList = (ids) => ({
  object: 'list',
  data: ids.map((id) => ({ id, object: 'model', created: 1, owned_by: 'fake' })),
});

function assistantMessage(provider, { body, prompt }) {
  if (!body.tools?.length || !prompt.includes(USE_A_TOOL)) {
    return { role: 'assistant', content: `pong from ${provider}/${body.model}` };
  }
  const { name } = body.tools[0].function;
  const call = {
    id: 'call_1',
    type: 'function',
    function: { name, arguments: '{"city":"Paris"}' },
  };
  return { role: 'assistant', content: null, tool_calls: [call] };
}

export function chat(provider, call, res) {
  const { model, stream } = call.body;
  const message = assistantMessage(provider, call);
  const finish_reason = message.tool_calls ? 'tool_calls' : 'stop';
  if (!stream) {
    const choices = [{ index: 0, message, finish_reason }];
    return json(res, 200, {
      id: 'c1',
      object: 'chat.completion',
      created: 1,
      model,
      choices,
      usage,
    });
  }
  const chunk = (choices, rest = {}) =>
    data({ id: 'c1', object: 'chat.completion.chunk', created: 1, model, choices, ...rest });
  const delta = (content) => chunk([{ index: 0, delta: { content }, finish_reason: null }]);
  events(res, [
    delta('pong '),
    delta(`from ${provider}/${model}`),
    chunk([{ index: 0, delta: {}, finish_reason }]),
    chunk([], { usage }),
    'data: [DONE]\n\n',
  ]);
}

/** A whole provider that only speaks this format. */
const compatible = (provider, models) => (call, res) => {
  if (call.path.endsWith('/models')) return json(res, 200, modelList(models));
  if (call.path.endsWith('/chat/completions')) return chat(provider, call, res);
  notFound(call, res);
};

export const deepseek = compatible('deepseek', ['deepseek-chat']);
export const myLlm = compatible('my-llm', ['my-model']);

export function ollama(call, res) {
  if (call.path !== '/api/tags') return compatible('ollama', [])(call, res);
  const details = { family: 'llama', parameter_size: '3.2B', quantization_level: 'Q4_K_M' };
  const name = 'llama3.2:latest';
  json(res, 200, { models: [{ name, model: name, size: 2e9, details }] });
}

// The services Manifest relies on: the public price list, and Autofix.
import { json } from './reply.mjs';
import { BOGUS_PARAM } from './words.mjs';

/** Dollars per million tokens, in and out. */
const PRICES = [
  ['openai/gpt-4o', 'OpenAI: GPT-4o', 2.5, 10],
  ['openai/gpt-4o-mini', 'OpenAI: GPT-4o mini', 0.15, 0.6],
  ['anthropic/claude-sonnet-4.5', 'Anthropic: Claude Sonnet 4.5', 3, 15],
  ['anthropic/claude-sonnet-5.5', 'Anthropic: Claude Sonnet 5.5', 3, 15],
  ['deepseek/deepseek-chat', 'DeepSeek: DeepSeek Chat', 0.3, 1.1],
];

export function openrouter(call, res) {
  const list = PRICES.map(([id, name, input, output]) => ({
    id,
    name,
    context_length: 200_000,
    architecture: { input_modalities: ['text'], output_modalities: ['text'] },
    pricing: { prompt: String(input / 1e6), completion: String(output / 1e6) },
  }));
  json(res, 200, { data: list });
}

export function autofix({ path, body }, res) {
  if (path !== '/api/heal') return json(res, 200, { ok: true });
  const healedBody = { ...body.request };
  delete healedBody[BOGUS_PARAM];
  json(res, 200, {
    status: 'patched',
    healedBody,
    healAttemptId: 'heal_1',
    issueId: 'issue_1',
    patchId: 'patch_1',
    operations: [{ op: 'remove', path: `/${BOGUS_PARAM}` }],
    explanation: `Removed ${BOGUS_PARAM}`,
  });
}

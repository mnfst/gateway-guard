// Fake credentials: only the fake providers ever see them.
const PADDING = '0'.repeat(50);
export const OPENAI_KEY = `sk-proj-fake-${PADDING}`;
export const CLAUDE_KEY = `sk-ant-api03-fake-${PADDING}`;
export const CLAUDE_SUBSCRIPTION = `sk-ant-oat01-fake-${PADDING}`;

export const GPT = { provider: 'openai', authType: 'api_key', model: 'gpt-4o' };
export const GPT_MINI = { provider: 'openai', authType: 'api_key', model: 'gpt-4o-mini' };
export const CLAUDE = {
  provider: 'anthropic',
  authType: 'api_key',
  model: 'claude-sonnet-4-5-20250929',
};
export const CLAUDE_PLAN = {
  provider: 'anthropic',
  authType: 'subscription',
  model: 'claude-sonnet-5-5',
};

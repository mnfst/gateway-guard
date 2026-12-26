// Shared by the fake services and the tests.

/** Words a test puts in its prompt to get something else than a normal answer. */
export const OPENAI_DOWN = 'OPENAI_DOWN';
export const EVERYONE_DOWN = 'EVERYONE_DOWN';
export const BAD_TEMPERATURE = 'BAD_TEMPERATURE';
export const PLAN_USED_UP = 'PLAN_USED_UP';
export const USE_A_TOOL = 'USE_A_TOOL';

/** A parameter the fake OpenAI rejects, and the fake Autofix removes. */
export const BOGUS_PARAM = 'bogus_param';

/** What every answer costs in tokens. */
export const TOKENS_IN = 1000;
export const TOKENS_OUT = 500;

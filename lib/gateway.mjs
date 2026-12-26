// A gateway seen from the outside, as an app and a dashboard user see it.
import assert from 'node:assert/strict';
import { CLAUDE_KEY, GPT, OPENAI_KEY } from './providers.mjs';
import { until } from './until.mjs';

export const OWNER = { name: 'Owner', email: 'owner@example.com', password: 'owner-password' };

const says = (text) => [{ role: 'user', content: text }];

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export class Gateway {
  constructor({ url, fakesUrl }) {
    this.url = url;
    this.fakesUrl = fakesUrl;
  }

  /** One HTTP call. A refusal is an answer like any other, so tests read `status`. */
  async call(method, path, { body, cookie, secret, headers } = {}) {
    const response = await fetch(this.url + path, {
      method,
      redirect: 'manual',
      signal: AbortSignal.timeout(60_000),
      headers: {
        origin: this.url,
        ...(body && { 'content-type': 'application/json' }),
        ...(cookie && { cookie }),
        ...(secret && { authorization: `Bearer ${secret}` }),
        ...headers,
      },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, text, json: parse(text) };
  }

  /** Every call the fake services received from this gateway. */
  async calls() {
    return (await fetch(this.fakesUrl)).json();
  }

  /** The calls that carried `text` in their prompt. */
  async received(text) {
    return (await this.calls()).filter(({ prompt }) => prompt.includes(text));
  }

  async enter(path, body) {
    const answer = await this.call('POST', `/api/auth/${path}/email`, { body });
    assert.equal(answer.status, 200, `${path} answered ${answer.status}: ${answer.text}`);
    const cookies = answer.headers.getSetCookie().map((cookie) => cookie.split(';')[0]);
    // `session_data` is a copy of the session that stays valid for 5 minutes, even if it is lost.
    const session = cookies.filter((cookie) => !cookie.includes('session_data'));
    return new Account(this, session.join('; '));
  }

  /** A new account, with nothing in it. An address can create five of them in 15 minutes. */
  signUp = (name) =>
    this.enter('sign-up', { name, email: `${name}@example.com`, password: `${name}-password` });

  signIn = ({ email, password }) => this.enter('sign-in', { email, password });

  /** What the owner of a new install does first. */
  async firstRun() {
    const answer = await this.call('POST', '/api/v1/setup/admin', { body: OWNER });
    assert.ok(answer.status < 300, `first-run setup answered ${answer.status}: ${answer.text}`);
    return this.signIn(OWNER);
  }
}

export class Account {
  constructor(gateway, cookie) {
    this.gateway = gateway;
    this.cookie = cookie;
  }

  /** One dashboard call. Throws when the gateway refuses it. */
  async api(method, path, body) {
    const { cookie } = this;
    const { status, text, json } = await this.gateway.call(method, `/api/v1${path}`, {
      body,
      cookie,
    });
    assert.ok(status < 300, `${method} ${path} answered ${status}: ${text.slice(0, 300)}`);
    return json;
  }

  async createKey(name, options) {
    const { apiKey } = await this.api('POST', '/agents', { name, ...options });
    return new Key(this, name, apiKey);
  }

  /** The first key of an account. It connects OpenAI and Anthropic, and answers with GPT-4o. */
  async firstKey(name) {
    const key = await this.createKey(name);
    await key.connect('openai', OPENAI_KEY);
    await key.connect('anthropic', CLAUDE_KEY);
    await key.useModel(GPT);
    return key;
  }

  /** Any other key. It can use the providers already connected, and answers with GPT-4o too. */
  async readyKey(name, options) {
    const key = await this.createKey(name, options);
    await key.useModel(GPT);
    return key;
  }
}

export class Key {
  constructor(account, name, secret) {
    this.account = account;
    this.name = name;
    this.secret = secret;
  }

  /** One call to this key's routing settings. */
  routing = (method, path, body) => this.account.api(method, `/routing/${this.name}/${path}`, body);

  connect = (provider, apiKey, authType = 'api_key') =>
    this.routing('POST', 'providers', { provider, apiKey, authType });

  useModel = (route) => this.routing('PUT', 'tiers/default', { model: route.model, route });

  fallBackTo = (...routes) =>
    this.routing('PUT', 'tiers/default/fallbacks', { models: routes.map((r) => r.model), routes });

  models = () => this.routing('GET', 'available-models');

  /** One call made with this key, as an app does. */
  post = (path, body, headers) =>
    this.account.gateway.call('POST', path, { secret: this.secret, body, headers });

  /** Sends a chat request. `reply` is the text of the answer, or what went wrong. */
  async ask(prompt, { headers, ...body } = {}) {
    const messages = says(prompt);
    const answer = await this.post(
      '/v1/chat/completions',
      { model: 'auto', messages, ...body },
      headers,
    );
    const reply = answer.json?.choices?.[0]?.message?.content;
    return { ...answer, reply: reply ?? `${answer.status}: ${answer.text}` };
  }

  /** This key's requests in the log, newest first, once `count` of them are complete. */
  async log(count = 1) {
    const path = `/messages?range=24h&limit=20&agent_name=${this.name}`;
    // The gateway says that a request succeeded just before it saves its tokens and its cost.
    const complete = ({ status, output_tokens }) => status === 'failed' || output_tokens > 0;
    const requests = await until(async () => {
      const { items } = await this.account.api('GET', path);
      return items.length >= count && items.every(complete) && items;
    });
    assert.ok(requests, `the log never showed ${count} complete request(s) of "${this.name}"`);
    return requests;
  }
}

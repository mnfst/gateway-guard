import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { openBrowser, twice } from '../lib/browser.mjs';
import { gateway, owner } from '../lib/shared.mjs';
import { until } from '../lib/until.mjs';

// Each page, and something only that page shows. The first request of a new user, in
// browser.test.mjs, already goes through the pages that are not here.
const SIGNED_IN = {
  '/overview': 'Overview',
  '/messages': 'Requests',
  '/playground': 'Playground',
  // The provider pages became the Models page in 6.38: their addresses lead to it.
  '/providers/subscriptions': /^(Supported subscription providers|Models)$/,
  '/providers/local': /^(Supported local providers|Models)$/,
  '/integrations/mcp': 'MCP server',
  '/integrations/cli': 'CLI',
  '/keys/pages/settings': 'Autofix',
  '/keys/pages/model-prices': 'Model Prices',
  '/keys/pages/free-models': 'Free Models',
  '/keys/pages/help': 'Help & Support',
  '/tags/team/pages': 'team: pages',
  '/account': 'Account Preferences',
};
const SIGNED_OUT = {
  '/login': 'Welcome back',
  '/reset-password': 'Reset your password',
};

describe('Dashboard pages', () => {
  let browser;
  before(async () => {
    browser = await openBrowser();
  });
  after(() => browser?.close());

  const cookies = owner.cookie.split('; ').map((cookie) => {
    const [, name, value] = /^([^=]+)=(.*)$/.exec(cookie);
    return { name, value, url: gateway.url };
  });

  /** Opens one page. Throws unless it shows `find`, with no error and no refused call. */
  async function open(path, find, signedIn) {
    const context = await browser.newContext({ baseURL: gateway.url });
    if (signedIn) await context.addCookies(cookies);
    const page = await context.newPage();
    const problems = [];
    const loading = new Set();
    page.on('pageerror', (error) => problems.push(String(error)));
    page.on('request', (request) => {
      if (request.resourceType() === 'fetch') loading.add(request);
    });
    page.on('requestfailed', (request) => loading.delete(request));
    page.on('response', (response) => {
      loading.delete(response.request());
      const { pathname } = new URL(response.url());
      if (response.status() >= 400) problems.push(`${pathname} answered ${response.status()}`);
    });
    try {
      await page.goto(path);
      await find(page).first().waitFor({ timeout: 15_000 });
      await until(() => !loading.size, 15_000);
      const stuck = [...loading].map((request) => `${request.url()} never answered`);
      assert.deepEqual(stuck, []);
      assert.deepEqual(problems, []);
    } catch (error) {
      throw new Error(`${path} does not work`, { cause: error });
    } finally {
      await context.close();
    }
  }

  test('Every page opens: overview, requests, Playground, providers, MCP, CLI, key settings, prices, tags, account…', async () => {
    const key = await owner.readyKey('pages', { tags: { team: 'pages' } });
    await key.ask('hi');
    const { providers } = await owner.api('GET', '/providers');
    const [{ id }] = providers.find(({ provider }) => provider === 'openai').connections;

    const heading = (name) => (page) => page.getByRole('heading', { name, exact: true });
    const pages = [
      ...Object.entries(SIGNED_IN).map(([path, name]) => [path, heading(name), true]),
      ...Object.entries(SIGNED_OUT).map(([path, name]) => [path, heading(name), false]),
      [
        `/providers/connections/${id}`,
        (page) => page.getByRole('heading', { name: /OpenAI/ }),
        true,
      ],
      ['/keys/pages', (page) => page.getByText('GPT-4o'), true],
      ['/keys/pages/providers', (page) => page.getByText('OpenAI', { exact: true }), true],
    ];
    const next = async () => {
      for (let page; (page = pages.shift());) await twice(() => open(...page));
    };
    await Promise.all([next(), next()]);
  });
});

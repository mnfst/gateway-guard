import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { openBrowser, twice } from '../lib/browser.mjs';
import { Key } from '../lib/gateway.mjs';
import { OPENAI_KEY } from '../lib/providers.mjs';
import { gateway, owner } from '../lib/shared.mjs';

const { GUARD_RUN_DIR } = process.env;

describe('A new user, in a real browser', () => {
  let browser;
  let page;

  before(async () => {
    browser = await openBrowser();
  });
  after(() => browser?.close());

  const button = (name, place = page) => place.getByRole('button', { name, exact: true }).first();
  const dialog = () => page.getByRole('dialog');

  /** One step of the journey. A failure says which one, and leaves a screenshot. */
  async function step(name, action) {
    try {
      return await action();
    } catch (error) {
      // Without a picture, the error still says what happened.
      await page.screenshot({ path: join(GUARD_RUN_DIR, 'browser.png') }).catch(() => {});
      throw new Error(`could not ${name}`, { cause: error });
    }
  }

  /** Clicks a button that saves something. Returns what was sent and what came back. */
  async function save(submit, path) {
    const isThisCall = (response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith(path);
    const [response] = await Promise.all([page.waitForResponse(isThisCall), submit.click()]);
    assert.ok(response.ok(), `the gateway answered ${response.status()}`);
    return { sent: response.request().postDataJSON(), received: await response.json() };
  }

  async function firstMinutes(attempt) {
    // The gateway accepts 3 sign-ups in 10 seconds, and other tests sign up too.
    if (attempt > 1) await sleep(11_000);
    page = await browser.newPage({ baseURL: gateway.url });
    page.setDefaultTimeout(30_000);

    await step('sign up', async () => {
      await page.goto('/register');
      await page.getByPlaceholder('Your name').fill('New User');
      await page.getByPlaceholder('you@example.com').fill(`new-user-${attempt}@example.com`);
      await page.locator('input[type=password]').first().fill('new-user-password');
      await button('Create account').click();
      await button('Skip').click(); // the questionnaire
      await page.waitForURL(({ pathname }) => !/register|discovery/.test(pathname));
    });

    const secret = await step('create a key', async () => {
      await page.goto('/keys');
      await page
        .getByRole('button', { name: /(new|create|add).*key/i })
        .first()
        .click();
      await page.getByLabel('Key name').fill('my-app');
      const { received } = await save(button('Create'), '/agents');
      return received.apiKey;
    });

    await step('connect OpenAI', async () => {
      await page.goto('/providers/usage-based');
      const name = page.getByText('OpenAI', { exact: true }).first();
      const card = name.locator('xpath=ancestor::*[.//button[normalize-space()="Connect"]][1]');
      // Up to 6.37 each provider has a card. Since 6.38 one is added from the Models page.
      const add = button('+ Add');
      await button('Connect', card).or(add).first().waitFor();
      if (await add.isVisible()) {
        await add.click();
        const paid = dialog().getByRole('region', { name: 'Pay per use' });
        await paid.getByRole('button', { name: /^OpenAI/ }).click();
      } else {
        await button('Connect', card).click();
      }
      await page.getByLabel('OpenAI API key').fill(OPENAI_KEY);
      await save(button('Connect', dialog()), '/providers');
    });

    await step('search and pick a model', async () => {
      await page.goto('/keys/my-app/routing');
      const pick = /(add|select|choose|change|pick).*model/i;
      await page.getByRole('button', { name: pick }).first().click();
      const anotherModel = dialog()
        .getByText(/gpt-4\.1/i)
        .first();
      await anotherModel.waitFor();
      await page.getByPlaceholder(/search models/i).fill('4o mini');
      await anotherModel.waitFor({ state: 'hidden' });
      await dialog()
        .getByText(/gpt-4o mini/i)
        .first()
        .click();
      await dialog().waitFor({ state: 'hidden' });
      await page
        .getByText(/gpt-4o mini/i)
        .first()
        .waitFor();
    });

    await step('set a budget', async () => {
      await page.goto('/keys/my-app/guardrails');
      await button('Create rule').click();
      await dialog().getByLabel('Metric').selectOption('cost');
      await dialog().getByLabel('Threshold').fill('25');
      await dialog().getByText('Block', { exact: true }).click();
      const { sent } = await save(button('Create rule', dialog()), '/notifications');
      assert.equal(sent.metric_type, 'cost');
      assert.match(sent.action, /^(block|both)$/);
      await page.getByText('$25.00').first().waitFor();
    });

    await step('see a request with its cost', async () => {
      const { reply } = await new Key(owner, 'my-app', secret).ask('hi');
      assert.equal(reply, 'pong from openai/gpt-4o-mini');
      await page.goto('/keys/my-app/requests');
      const row = page.getByRole('row').filter({ hasText: /gpt-4o mini/i });
      await row.filter({ hasText: '< $0.01' }).waitFor();
    });
  }

  test('Sign up, create a key, connect OpenAI, search and pick a model, set a $25 budget that blocks, and see a request with its cost', () =>
    twice(firstMinutes));
});

import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { Gateway } from '../lib/gateway.mjs';
import { until } from '../lib/until.mjs';
import { boot } from '../stack/stack.mjs';

/** Tells the gateway what happened on Stripe, signed as Stripe does. */
async function stripeSays(gateway, type, object) {
  const event = { id: `evt_${type}`, object: 'event', created: 1, type, data: { object } };
  const time = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify(event);
  const signature = createHmac('sha256', 'whsec_fake').update(`${time}.${payload}`).digest('hex');
  const headers = { 'stripe-signature': `t=${time},v1=${signature}` };
  const answer = await gateway.call('POST', '/api/auth/stripe/webhook', { body: event, headers });
  assert.equal(answer.status, 200, `the webhook answered ${answer.status}: ${answer.text}`);
}

/** Opens the checkout, and returns what the gateway asked Stripe for. */
async function openCheckout(gateway, { cookie }) {
  const { json } = await gateway.call('POST', '/api/auth/subscription/upgrade', {
    cookie,
    body: { plan: 'pro', successUrl: '/upgrade', cancelUrl: '/upgrade', disableRedirect: true },
  });
  assert.match(json.url, /^https:\/\/checkout\.stripe\.com/);
  const calls = await gateway.calls();
  return calls.find(({ path }) => path === '/v1/checkout/sessions').body;
}

function paidSubscription(customer) {
  const now = Math.floor(Date.now() / 1000);
  const price = { id: 'price_fake', recurring: { interval: 'month' } };
  const period = { current_period_start: now, current_period_end: now + 30 * 24 * 3600 };
  return {
    id: 'sub_1',
    object: 'subscription',
    status: 'active',
    customer,
    cancel_at_period_end: false,
    metadata: {},
    items: { object: 'list', data: [{ id: 'si_1', quantity: 1, price, ...period }] },
  };
}

test('Cloud subscription: requests are refused without one, work after paying, and are refused again after cancelling', async () => {
  const gateway = new Gateway(await boot('cloud', { image: process.env.IMAGE, cloud: true }));
  const customer = { name: 'Customer', email: 'customer@example.com', password: 'my-password-1' };
  const account = await gateway.signUp(customer);
  const key = await account.firstKey('app');
  const refused = async () => (await key.ask('hi')).text.includes('M204');

  assert.match((await key.ask('not paid yet')).text, /M204/);
  assert.deepEqual(await gateway.received('not paid yet'), []);

  const checkout = await openCheckout(gateway, account);
  assert.equal(checkout['line_items[0][price]'], 'price_fake');
  const subscription = paidSubscription(checkout.customer);
  await fetch(gateway.fakesUrl, { method: 'POST', body: JSON.stringify(subscription) });
  await stripeSays(gateway, 'checkout.session.completed', {
    id: 'cs_1',
    object: 'checkout.session',
    mode: 'subscription',
    subscription: subscription.id,
    customer: checkout.customer,
    client_reference_id: checkout.client_reference_id,
    metadata: {
      userId: checkout['metadata[userId]'],
      referenceId: checkout['metadata[referenceId]'],
      subscriptionId: checkout['metadata[subscriptionId]'],
    },
  });
  const served = await until(async () => (await key.ask('hi')).reply === 'pong from openai/gpt-4o');
  assert.ok(served, 'still refused after paying');

  await stripeSays(gateway, 'customer.subscription.deleted', {
    ...subscription,
    status: 'canceled',
  });
  assert.ok(await until(refused), 'still answered after cancelling');
});

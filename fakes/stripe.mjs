import { json, notFound } from './reply.mjs';

const subscriptions = new Map();
let nextId = 1;

/** A test adds the subscription its customer just paid for. */
export const addSubscription = (subscription) => subscriptions.set(subscription.id, subscription);

export function stripe(call, res) {
  const { method, path, body } = call;
  const [, , resource, id] = path.split('/');
  const emptyList = { object: 'list', data: [], has_more: false, url: path };

  if (path === '/v1/customers/search') {
    return json(res, 200, { ...emptyList, object: 'search_result' });
  }
  if (path === '/v1/customers' && method === 'POST') {
    const customer = { id: `cus_${nextId++}`, object: 'customer', email: body.email, metadata: {} };
    return json(res, 200, customer);
  }
  if (path === '/v1/checkout/sessions') {
    return json(res, 200, {
      id: `cs_${nextId++}`,
      object: 'checkout.session',
      mode: 'subscription',
      url: 'https://checkout.stripe.com/c/pay/fake',
      customer: body.customer,
    });
  }
  if (resource === 'prices') {
    const recurring = { interval: 'month', interval_count: 1 };
    const price = { id, object: 'price', unit_amount: 2000, currency: 'usd', active: true };
    return json(res, 200, { ...price, type: 'recurring', recurring });
  }
  if (resource === 'subscriptions') return json(res, 200, id ? subscriptions.get(id) : emptyList);
  notFound(call, res);
}

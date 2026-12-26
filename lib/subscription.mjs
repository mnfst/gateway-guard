import assert from 'node:assert/strict';

/** A Claude model to use through a subscription. Plans have their own model names. */
export async function subscriptionRoute(key) {
  const offered = (await key.models()).filter(
    ({ provider, auth_type }) => provider === 'anthropic' && auth_type === 'subscription',
  );
  assert.ok(offered.length, 'the subscription offers no model');
  return { provider: 'anthropic', authType: 'subscription', model: offered[0].model_name };
}

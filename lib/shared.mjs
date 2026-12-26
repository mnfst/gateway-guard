// The gateway most tests share, and its owner. run.mjs prepares both.
import { Account, Gateway } from './gateway.mjs';

const { GATEWAY_URL, FAKES_URL, OWNER_COOKIE } = process.env;

export const gateway = new Gateway({ url: GATEWAY_URL, fakesUrl: FAKES_URL });
export const owner = new Account(gateway, OWNER_COOKIE);

// The outside world, as the gateway sees it. It answers for every service the gateway calls,
// and keeps each call so a test can check what really left the gateway.
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { anthropic } from './anthropic.mjs';
import { deepseek, myLlm, ollama } from './compatible.mjs';
import { autofix, openrouter } from './manifest.mjs';
import { openai } from './openai.mjs';
import { json, notFound } from './reply.mjs';
import { addSubscription, stripe } from './stripe.mjs';

const SERVICES = {
  'api.openai.com': openai,
  'api.anthropic.com': anthropic,
  'api.deepseek.com': deepseek,
  'api.resend.com': (call, res) => json(res, 200, { id: 'email_1' }),
  'api.stripe.com': stripe,
  'autofix.manifest.build': autofix,
  'openrouter.ai': openrouter,
  ollama,
  'my-llm': myLlm,
};

const calls = [];

/** JSON for most services, a form for Stripe. */
function parse(text) {
  try {
    return JSON.parse(text || 'null');
  } catch {
    return Object.fromEntries(new URLSearchParams(text));
  }
}

async function read(req) {
  const body = parse(Buffer.concat(await req.toArray()).toString());
  return {
    host: req.headers.host.split(':')[0],
    method: req.method,
    path: req.url.split('?')[0],
    auth: req.headers.authorization ?? req.headers['x-api-key'] ?? '',
    body,
    prompt: JSON.stringify(body?.messages ?? body?.input ?? ''),
  };
}

async function answer(req, res) {
  const call = await read(req);
  calls.push(call);
  (SERVICES[call.host] ?? notFound)(call, res);
}

const tls = {
  key: readFileSync('/guard/run/key.pem'),
  cert: readFileSync('/guard/run/cert.pem'),
};
https.createServer(tls, answer).listen(443);
http.createServer(answer).listen(11434); // Ollama
http.createServer(answer).listen(8080); // my-llm, the custom provider

// For the tests: read the calls, or add a paid subscription.
http
  .createServer(async (req, res) => {
    if (req.method === 'POST') addSubscription((await read(req)).body);
    json(res, 200, calls);
  })
  .listen(9000);

// The way in: the gateway has no port of its own, since its network is sealed.
net
  .createServer((visitor) => {
    const app = net.connect(2099, 'app');
    visitor.pipe(app).pipe(visitor);
    const hangUp = () => {
      visitor.destroy();
      app.destroy();
    };
    visitor.on('error', hangUp);
    app.on('error', hangUp);
  })
  .listen(2099);

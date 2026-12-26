export function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

export function notFound({ host, method, path }, res) {
  json(res, 404, { error: { message: `The fake ${host} has no ${method} ${path}` } });
}

/** Server-sent events, built with `data` and `named`. */
export function events(res, list) {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const event of list) res.write(event);
  res.end();
}

export const data = (value) => `data: ${JSON.stringify(value)}\n\n`;
export const named = (type, fields = {}) => `event: ${type}\n${data({ type, ...fields })}`;

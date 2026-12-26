/** Puts a streamed answer back together, in any of the three formats. */
export function readStream(raw) {
  const lines = raw.split('\n').filter((line) => line.startsWith('data: '));
  const events = lines.map((line) => (line.endsWith('[DONE]') ? {} : JSON.parse(line.slice(6))));
  const pieces = events.map(({ choices, delta }) =>
    typeof delta === 'string' ? delta : (delta?.text ?? choices?.[0]?.delta.content ?? ''),
  );
  const finished =
    lines.at(-1)?.endsWith('[DONE]') ||
    ['message_stop', 'response.completed'].includes(events.at(-1)?.type);
  return { text: pieces.join(''), finished };
}

// A node:test reporter: one short page that says which key features work.
import { inspect, stripVTControlCharacters } from 'node:util';

/** "Exact cost: 1,000 tokens…" becomes "**Exact cost:** 1,000 tokens…". */
const title = ({ name }) => name.replace(/^([^:]+:)/, '**$1**');

/** What an error says, followed by what caused it. */
function explain({ message, generatedMessage, actual, expected, cause }) {
  const text = generatedMessage ? `got ${inspect(actual)}, expected ${inspect(expected)}` : message;
  return cause?.message ? `${text}: ${explain(cause)}` : text;
}

/** Why a test failed, on one line. */
function reason({ details }) {
  const error = details.error.cause?.message ? details.error.cause : details.error;
  const text = stripVTControlCharacters(explain(error));
  return text.replaceAll('`', "'").replace(/\s+/g, ' ').slice(0, 300);
}

export default async function* report(events) {
  const working = [];
  const broken = [];
  for await (const { type, data } of events) {
    if (data.details?.type === 'suite') continue;
    if (type === 'test:pass') working.push(data);
    if (type === 'test:fail') broken.push(data);
  }

  if (!broken.length) yield `## ✅ All ${working.length} key features work\n\n`;
  else {
    yield `## ❌ ${broken.length} of ${working.length + broken.length} key features are broken\n\n`;
    for (const test of broken) yield `- ❌ ${title(test)}\n  \`${reason(test)}\`\n`;
    yield '\nBroken by accident? Fix the gateway. Changed on purpose? The test changes first, in ';
    yield '[mnfst/gateway-guard](https://github.com/mnfst/gateway-guard#when-the-check-is-red).\n\n';
  }
  yield '<details><summary>What works</summary>\n\n';
  for (const test of working) yield `- ✅ ${title(test)}\n`;
  yield '\n</details>\n';
}

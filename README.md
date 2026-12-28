# Gateway guard

A short list of tests that say whether the key features of
[Manifest LLM Gateway](https://github.com/mnfst/llm-gateway) still work.

They live here, outside the gateway's repository, so a pull request that removes a feature cannot
remove its test at the same time.

## How it works

- Every pull request on `mnfst/llm-gateway` builds the gateway and runs these tests on it. The
  result is the **Key features** check.
- The tests use the gateway from the outside only: its API, its dashboard in Chrome, its CLI.
- AI providers, emails and payments are fake and the network is sealed, so there is no real key,
  no cost, and no failure caused by somebody else's outage.
- A second check, **Key features lock**, fails when a pull request changes the workflows that run
  these tests.

## When the check is red

Open the run: its summary page lists the broken features, and its artifact has the gateway's logs.

- **The feature broke by accident:** fix the gateway, not the test.
- **The feature changed on purpose:** the test changes here first, then re-run the check on the
  pull request. The new test is red here until the next release, which is expected: the maintainer
  merges it with GitHub's "bypass rules" option.

Nobody else can merge here without the maintainer's approval, administrators included.

## The tests

Each title says what must be true.

| File                                             | Key features                                                  |
| ------------------------------------------------ | ------------------------------------------------------------- |
| [`browser.test.mjs`](tests/browser.test.mjs)     | A new user's first minutes, from sign-up to the first request |
| [`pages.test.mjs`](tests/pages.test.mjs)         | Every other dashboard page opens                              |
| [`requests.test.mjs`](tests/requests.test.mjs)   | The three API formats, streaming, tools, errors               |
| [`providers.test.mjs`](tests/providers.test.mjs) | API keys, subscriptions, local and custom models, prices      |
| [`routing.test.mjs`](tests/routing.test.mjs)     | Fallbacks, custom routes, Autofix                             |
| [`costs.test.mjs`](tests/costs.test.mjs)         | Exact costs, budgets, tags, alerts                            |
| [`accounts.test.mjs`](tests/accounts.test.mjs)   | Keys, isolation between accounts, access, recording           |
| [`upgrade.test.mjs`](tests/upgrade.test.mjs)     | Nothing is lost when a release is upgraded                    |
| [`cloud.test.mjs`](tests/cloud.test.mjs)         | Manifest Cloud asks for a subscription                        |
| [`cli-mcp.test.mjs`](tests/cli-mcp.test.mjs)     | The CLI of the pull request, the MCP server                   |

## Run them

You need Docker, OpenSSL and Chrome (or `CHROME_PATH` set to another Chromium).

```bash
npm ci
npm test                                          # the latest release
npm test -- my-image:tag                          # any image
npm test -- my-image:tag tests/costs.test.mjs     # only some of the tests
GATEWAY_SOURCE=../llm-gateway npm test -- my-image:tag   # with the CLI built from this source
```

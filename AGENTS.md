# Working on this repository

These tests are the definition of what must keep working in Manifest LLM Gateway. Most of the
gateway's pull requests are written by agents, so the tests are kept out of their reach.

- **Never change, skip or loosen a test to make a gateway pull request pass.** Fix the gateway. If
  the feature changed on purpose, say so and let the maintainer (`brunobuddy`) decide.
- **Only the maintainer merges here.** Open the pull request and stop: never merge it yourself, and
  never use `gh pr merge --admin`.
- **Stay outside.** No import from the gateway, no reading of its database. If a user or an app
  cannot see it, it is not tested here.
- **Key features only.** Details belong in the gateway's own tests. This list must stay short
  enough to read, and run in about a minute.
- **See a new test fail first.** Run it on a gateway without the feature. A test that cannot fail
  protects nothing.
- **Never wait a fixed time for something to happen.** Use `until()`.

How a run works: `run.mjs` starts one gateway with Docker Compose (`stack/`) and creates its owner,
then runs every file of `tests/` at once. The upgrade and cloud tests start their own gateway.
`fakes/` answers for every outside service and keeps the calls it received, so a test can check
what really left the gateway. Words like `OPENAI_DOWN` in a prompt (`fakes/words.mjs`) make a fake
provider fail. Browser tests get a second try (`lib/browser.mjs`), because Docker can cut Chrome's
connections; nothing else is retried. The CLI is built from the pull request's source when it sits in
`../gateway`, as in the gateway's CI (`stack/cli.mjs`); otherwise the published one runs.

Before a pull request: `npm run lint`, then `npm test`.

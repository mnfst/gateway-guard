import { setTimeout as sleep } from 'node:timers/promises';

/** Repeats `attempt` until it returns something, for at most `ms`. Returns its last result. */
export async function until(attempt, ms = 30_000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const result = await attempt();
    if (result || Date.now() > deadline) return result;
    await sleep(150);
  }
}

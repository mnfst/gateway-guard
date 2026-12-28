import { chromium } from 'playwright-core';

const { CHROME_PATH } = process.env;

export const openBrowser = () =>
  chromium.launch(CHROME_PATH ? { executablePath: CHROME_PATH } : { channel: 'chrome' });

/**
 * Tries again once. Chrome drops its connections when Docker starts another gateway on the same
 * machine, and that is not the gateway's fault. A removed feature fails both times.
 */
export async function twice(attempt) {
  try {
    return await attempt(1);
  } catch (error) {
    console.log(`Trying again: ${error.message}: ${error.cause?.message ?? ''}`);
    return attempt(2);
  }
}

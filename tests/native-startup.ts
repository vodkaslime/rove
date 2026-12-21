import { expect, type Page } from '@playwright/test'

/** firstWindow now returns the loading page before the original Host is ready. */
export async function waitForNativeStartup(page: Page, timeout = 30_000) {
  await expect.poll(() => page.evaluate(() => window.rove?.client.startup()), { timeout }).toMatchObject({ pending: false })
}

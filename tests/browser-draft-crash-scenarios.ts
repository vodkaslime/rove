import { test, expect, type Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { launchFixtureDesktop } from './desktop-launch-receipt.js'
import { selectConversation } from './conversation.js'
import { respondCompletion } from './model-fixture.js'

export function browserDraftCrashScenarios(managed: boolean, executable?: string) {
test('local conversation drafts survive a killed desktop and submitted text stays retired', async () => {
  test.skip(process.platform !== 'linux', 'Requires actual process signals')
  test.setTimeout(managed ? 240000 : 120000)
  let requests = 0
  const f = await attachmentFixture(managed, (_, response) => {
    respondCompletion(response, { choices: [{ message: { content: `Accepted local message ${++requests}.` } }] })
  }, executable)
  const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
  try {
    let page = await launchFixtureDesktop(f, managed, executable)
    await input(page).fill('Establish the first conversation.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Accepted local message 1.')
    const first = (await page.evaluate(() => window.rove.state())).sessionId
    await input(page).fill('First unsent local draft')
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).not.toBe(first)
    const second = (await page.evaluate(() => window.rove.state())).sessionId
    await input(page).fill('Second unsent local draft')
    await page.reload()
    await expect(input(page)).toHaveText('Second unsent local draft')

    await f.crash()
    page = await launchFixtureDesktop(f, managed, executable)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(second)
    await expect(input(page)).toHaveText('Second unsent local draft')
    await selectConversation(page, first)
    await expect(input(page)).toHaveText('First unsent local draft')
    expect(requests).toBe(1)
    const screenshots = test.info().outputPath('reviewed')
    await mkdir(screenshots, { recursive: true })
    await page.screenshot({ path: join(screenshots, 'restored-local-draft.png') })

    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Accepted local message 2.')
    await expect(input(page)).toHaveText('')
    await f.crash()
    page = await launchFixtureDesktop(f, managed, executable)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(first)
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Accepted local message 2.')
    await expect(input(page)).toHaveText('')
    await selectConversation(page, second)
    await expect(input(page)).toHaveText('Second unsent local draft')
    expect(requests).toBe(2)
  } finally { await f.close() }
})
}

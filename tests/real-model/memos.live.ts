import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { liveConfiguration, redactEvidence } from './configuration.mjs'
import { cloudSettings } from './cloud-configuration.mjs'
import { waitForNativeStartup } from '../native-startup.js'
import { selectModule } from '../module-manager.js'

const configuration = liveConfiguration(process.env)
if (!configuration.cloud || configuration.api !== 'openai-responses') throw new Error('Memo qualification requires the approved Responses route.')
test('an enabled memo module teaches the existing Agent to create, find and edit personal memos', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-memos-cloud-')), workspace = join(root, 'workspace'), profile = join(root, 'profile')
  await mkdir(workspace); await mkdir(profile)
  const redact = (value: string) => redactEvidence(value, configuration.apiKey)
  await writeFile(join(profile, 'settings.json'), JSON.stringify({ ...cloudSettings(configuration.cloud!), locale: { preference: 'en' } }), { mode: 0o600 })
  const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !entry[0].startsWith('ROVE_') && entry[0] !== 'ELECTRON_RUN_AS_NODE'))
  Object.assign(env, { ROVE_WORKSPACE: workspace, SHELL: '/bin/bash', [configuration.cloud!.apiKeyEnv]: configuration.apiKey })
  let app: ElectronApplication | undefined, page: Page | undefined, diagnostics = ''
  const errors: string[] = []
  try {
    const executable = configuration.executable ?? createRequire(join(configuration.application!, 'package.json'))('electron') as string
    app = await electron.launch({ executablePath: executable, args: ['--disable-gpu', `--user-data-dir=${profile}`, ...(configuration.application ? [configuration.application] : [])], env })
    app.process().stderr?.on('data', chunk => { diagnostics += redact(String(chunk)) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(redact(error.message)))
    await waitForNativeStartup(page, 60000)
    await selectModule(page, 'Memos'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const send = async (prompt: string, text: string) => {
      await page!.getByRole('textbox', { name: 'Message to agent', exact: true }).fill(prompt)
      await page!.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page!.locator('.rove-memos .memo-card').filter({ hasText: text })).toHaveCount(1, { timeout: 180000 })
      await expect.poll(async () => (await page!.evaluate(() => window.rove.state())).agentBusy, { timeout: 180000 }).toBe(false)
    }
    await send('请在我的备忘录里记下“带上相机去海边”，标题为“海边灵感”，日期设为2027年1月8日，不设置时间或提醒。用天空蓝卡片，置顶，加上“生活”标签。直接保存即可。', '带上相机去海边')
    await expect(page.locator('.memo-card[data-color=sky]')).toHaveCount(1)
    await expect(page.locator('.memo-card')).toContainText('#生活')
    await expect(page.getByRole('button', { name: 'Unpin memo', exact: true })).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('agent-created-memo.png') })
    await send('找到刚才去海边的备忘录，把内容改为“带上相机和三脚架去海边”，日期改为2027年1月9日。其他备忘不要改。', '带上相机和三脚架去海边')
    await expect(page.locator('.rove-memos .memo-card')).toHaveCount(1)
    await expect(page.locator('.rove-memos')).toContainText('Jan 9, 2027')
    await expect(page.locator('.memo-card[data-color=sky]')).toHaveCount(1)
    await expect(page.locator('.memo-card')).toContainText('#生活')
    await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('请把海边灵感这条备忘归档，保留全部内容和标签。')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('.memo-card')).toHaveCount(0, { timeout: 180000 })
    await expect.poll(async () => (await page!.evaluate(() => window.rove.state())).agentBusy, { timeout: 180000 }).toBe(false)
    await page.getByLabel('Memo filter', { exact: true }).selectOption('archive')
    await expect(page.locator('.memo-card')).toContainText('带上相机和三脚架去海边')
    await page.screenshot({ path: test.info().outputPath('agent-archived-memo.png') })
    await page.getByLabel('Memo filter', { exact: true }).selectOption('notes')
    await send('把海边灵感取消归档，设置2027年1月9日上海时间上午9点提醒，每周重复。保留原来的天空蓝、置顶和生活标签。', '带上相机和三脚架去海边')
    await expect(page.locator('.memo-card')).toContainText('09:00')
    await expect(page.getByLabel('Repeats', { exact: true })).toBeVisible()
    const state = await page.evaluate(() => window.rove.state())
    const log = await readFile(join(workspace, '.rove/sessions', state.sessionId + '.jsonl'), 'utf8')
    for (const name of ['memo_create', 'memo_read', 'memo_update', 'memo_archive', 'memo_unarchive']) expect(log).toContain(name)
    await writeFile(test.info().outputPath('session.jsonl'), redact(log))
    await page.screenshot({ path: test.info().outputPath('agent-updated-memo.png') })
    await writeFile(test.info().outputPath('result.json'), JSON.stringify({ status: 'passed', model: configuration.model, api: configuration.api, reasoningEffort: configuration.cloud!.reasoningEffort, errors }, null, 2))
    expect(errors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: test.info().outputPath('failure.png') }).catch(() => {})
    throw new Error(redact(String(error)))
  } finally {
    if (page && (await page.evaluate(() => window.rove.state()).catch(() => undefined))?.agentBusy) await page.evaluate(() => window.rove.agent.cancel()).catch(() => {})
    await writeFile(test.info().outputPath('diagnostics.log'), diagnostics)
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})

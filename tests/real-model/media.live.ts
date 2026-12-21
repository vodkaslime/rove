import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { liveConfiguration, redactEvidence } from './configuration.mjs'
import { cloudSettings } from './cloud-configuration.mjs'
import { waitForNativeStartup } from '../native-startup.js'
import { selectModule } from '../module-manager.js'
import { wave } from '../media-fixtures.js'

const configuration = liveConfiguration(process.env)
if (!configuration.cloud || configuration.api !== 'openai-responses') throw new Error('Media qualification requires the approved Responses route.')
test('the existing Agent discovers and controls native media through enabled module tools', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-media-cloud-')), workspace = join(root, 'workspace'), profile = join(root, 'profile')
  await mkdir(workspace); await mkdir(profile)
  const redact = (value: string) => redactEvidence(value, configuration.apiKey)
  await writeFile(join(profile, 'settings.json'), JSON.stringify({ ...cloudSettings(configuration.cloud!), locale: { preference: 'en' } }), { mode: 0o600 })
  await writeFile(join(workspace, 'Listening.wav'), wave())
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !entry[0].startsWith('ROVE_') && entry[0] !== 'ELECTRON_RUN_AS_NODE'))
  Object.assign(env, { ROVE_WORKSPACE: workspace, SHELL: '/bin/bash', [configuration.cloud!.apiKeyEnv]: configuration.apiKey })
  let app: ElectronApplication | undefined, page: Page | undefined, diagnostics = ''
  const errors: string[] = []
  try {
    const executable = configuration.executable ?? createRequire(join(configuration.application!, 'package.json'))('electron') as string
    app = await electron.launch({ executablePath: executable, args: ['--disable-gpu', `--user-data-dir=${profile}`, ...(configuration.application ? [configuration.application] : [])], env })
    app.process().stderr?.on('data', chunk => { diagnostics += redact(String(chunk)) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(redact(error.message)))
    await waitForNativeStartup(page, 60000)
    await selectModule(page, 'Media player'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await page.getByLabel('Choose media files', { exact: true }).setInputFiles(join(workspace, 'Listening.wav'))
    await expect(page.getByRole('button', { name: 'Pause media', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Pause media', exact: true }).click()
    await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('请使用当前启用的播放器模块，把 Listening.wav 的播放速度改成 1.25 倍，静音并暂停在第 4 秒。然后保存一个名为「复听片段」的时间书签，从第 4 秒到第 6 秒。不要创建其他插件，不要编辑代码文件，不要声称听过音频内容。请核对实际播放状态。')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    const media = () => page!.locator('video.media-native').evaluate((node: HTMLVideoElement) => ({ position: node.currentTime, paused: node.paused, rate: node.playbackRate, muted: node.muted }))
    await expect.poll(media, { timeout: 180000 }).toEqual({ position: 4, paused: true, rate: 1.25, muted: true })
    await expect.poll(async () => (await page!.evaluate(() => window.rove.state())).agentBusy, { timeout: 180000 }).toBe(false)
    await page.getByRole('button', { name: 'Media bookmarks', exact: true }).click()
    await expect(page.locator('.media-bookmark-row')).toContainText('复听片段')
    await expect(page.locator('.media-bookmark-row')).toContainText('0:04–0:06')
    const state = await page.evaluate(() => window.rove.state())
    const log = await readFile(join(workspace, '.rove/sessions', state.sessionId + '.jsonl'), 'utf8')
    for (const name of ['media_state', 'media_control', 'media_configure', 'media_bookmark']) expect(log).toContain(name)
    await writeFile(test.info().outputPath('session.jsonl'), redact(log))
    await page.screenshot({ path: test.info().outputPath('agent-media.png') })
    await writeFile(test.info().outputPath('result.json'), JSON.stringify({ status: 'passed', model: configuration.model, api: configuration.api, reasoningEffort: configuration.cloud!.reasoningEffort, observed: await media(), errors }, null, 2))
    expect(errors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: test.info().outputPath('failure.png') }).catch(() => {})
    throw new Error(redact(String(error)))
  } finally {
    if (page && (await page.evaluate(() => window.rove.state()).catch(() => undefined))?.agentBusy) await page.evaluate(() => window.rove.agent.cancel()).catch(() => {})
    if (page && !page.isClosed()) {
      const state = await page.evaluate(() => window.rove.state()).catch(() => undefined)
      if (state) { const log = await readFile(join(workspace, '.rove/sessions', state.sessionId + '.jsonl'), 'utf8').catch(() => ''); await writeFile(test.info().outputPath('session.jsonl'), redact(log)) }
    }
    await writeFile(test.info().outputPath('diagnostics.log'), diagnostics)
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})

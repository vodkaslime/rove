import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { liveConfiguration, redactEvidence } from './configuration.mjs'
import { cloudSettings } from './cloud-configuration.mjs'
import { modelRequestCount } from './request-evidence.mjs'
import { waitForNativeStartup } from '../native-startup.js'
import { selectModule } from '../module-manager.js'

const configuration = liveConfiguration(process.env)
if (!configuration.cloud || configuration.api !== 'openai-responses') throw new Error('Markdown selection qualification requires the approved original Responses provider configuration.')

test('Markdown selection: approved cloud rewrite, translation and explanation retain exact outside source and reviewed undo', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-selection-cloud-')), workspace = join(root, 'workspace'), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(join(workspace, 'docs'), { recursive: true }); await mkdir(join(workspace, 'media')); await mkdir(profile, { mode: 0o700 }); await mkdir(evidence, { recursive: true })
  const redact = (text: string) => redactEvidence(text, configuration.apiKey), settings = { ...cloudSettings(configuration.cloud!), locale: { preference: 'en' } }
  await writeFile(join(profile, 'settings.json'), JSON.stringify(settings), { flag: 'wx', mode: 0o600 })
  const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined))
  for (const key of Object.keys(env)) if (key.startsWith('ROVE_') || key === 'ELECTRON_RUN_AS_NODE') delete env[key]
  Object.assign(env, { ROVE_WORKSPACE: workspace, SHELL: '/bin/bash', [configuration.cloud!.apiKeyEnv]: configuration.apiKey })
  const selected = 'It is very important to make sure that you remember to save your work frequently so that it does not get lost.'
  const before = '\ufeff---\r\nkeep: [42, true]\n---\r\n# Writing\n\nKeep this opening. **', after = '** Keep this ending.\r\n\n[Original link](https://example.com/keep?q=42)\n\n![Original image](../media/picture.svg)\r\n'
  const original = before + selected + after, path = join(workspace, 'docs/cloud.md'), picture = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="48"><rect width="96" height="48" fill="#508ca8"/></svg>'
  await writeFile(path, original); await writeFile(join(workspace, 'media/picture.svg'), picture)
  let app: ElectronApplication | undefined, page!: Page, diagnostics = ''
  const errors: string[] = [], stages: Record<string, unknown>[] = []
  const record: Record<string, unknown> = { status: 'running', model: configuration.model, endpoint: configuration.endpoint, api: configuration.api, reasoningEffort: configuration.cloud!.reasoningEffort,
    repetition: test.info().repeatEachIndex, startedAt: new Date().toISOString(), stages, limitation: 'Selected local Markdown workflows on this Linux source desktop and the approved provider. This does not qualify all writing quality, arbitrary Markdown syntax or the full editor program.' }
  const shell = () => page.getByRole('region', { name: 'Text editor', exact: true }), text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const idle = () => expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy, { timeout: 60000 }).toBe(false)
  const select = async () => {
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await text().click(); await page.keyboard.press('Control+Home')
    for (let i = 0; i < before.replace(/\r\n/g, '\n').length; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.down('Shift'); for (let i = 0; i < selected.length; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.up('Shift')
    await shell().getByRole('button', { name: 'Ask Agent about selection', exact: true }).click()
  }
  const send = async (action: string, instruction: string) => {
    const snapshot = await page.evaluate(() => window.rove.state()), count = await modelRequestCount(workspace, snapshot.sessionId)
    const stage = { action, status: 'running', requestsBefore: count, startedAt: new Date().toISOString() }; stages.push(stage)
    const dialog = page.getByRole('dialog', { name: 'Ask Agent about selection', exact: true })
    await expect(dialog).toContainText(selected); await dialog.getByLabel('Selection action', { exact: true }).selectOption(action); await dialog.locator('textarea').fill(instruction)
    await dialog.getByRole('button', { name: 'Send to Agent', exact: true }).click(); await expect(dialog).toHaveCount(0)
    const deadline = Date.now() + 240000
    while (Date.now() < deadline) {
      if (await shell().getByRole('button', { name: 'Selection request needs attention', exact: true }).isVisible()) {
        await shell().getByRole('button', { name: 'Selection request needs attention', exact: true }).click()
        throw new Error(await page.getByRole('dialog', { name: 'Agent selection response', exact: true }).innerText())
      }
      const ready = shell().getByRole('button', { name: action === 'explain' ? 'Read Agent response' : 'Review changes (1)', exact: true })
      if (await ready.isVisible()) {
        const current = await page.evaluate(() => window.rove.state()), requests = await modelRequestCount(workspace, current.sessionId) - count
        expect(requests).toBeGreaterThan(0); Object.assign(stage, { status: 'response-ready', modelRequests: requests })
        await writeFile(join(evidence, action + '-state.json'), redact(JSON.stringify(current, null, 2))); await ready.click(); return
      }
      await new Promise(resolve => setTimeout(resolve, 300))
    }
    throw new Error('The approved cloud Agent did not return a reviewed selection response within four minutes.')
  }
  try {
    app = await electron.launch({ executablePath: configuration.executable ?? createRequire(join(configuration.application!, 'package.json'))('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, ...(configuration.application ? [configuration.application] : [])], env, cwd: workspace })
    app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + redact(String(chunk))).slice(-60000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(redact(error.message)))
    await waitForNativeStartup(page, 60000); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const actual = JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8')); expect(actual['llm-pi-ai']).toEqual(settings['llm-pi-ai']); expect(actual['agent-default-model']).toEqual(settings['agent-default-model'])
    const effort = configuration.cloud!.reasoningEffort, label = effort.charAt(0).toUpperCase() + effort.slice(1)
    await expect(page.getByRole('button', { name: `Select model, current ${configuration.model}, reasoning effort ${label}`, exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await page.getByRole('region', { name: /^(Document editor|Text editor)$/ }).getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill('cloud.md'); await picker.getByRole('combobox').press('Enter')
    await select(); await send('rewrite', 'Make this sentence clear, concise and natural in English. Keep the meaning.')
    const review = () => page.getByRole('dialog', { name: 'Review proposed changes', exact: true })
    await expect(review()).toBeVisible(); expect(await readFile(path, 'utf8')).toBe(original)
    const replacement = await review().locator('section').last().locator('pre').innerText(); expect(replacement.trim()).not.toBe(selected); expect(replacement.length).toBeLessThan(selected.length)
    await writeFile(join(evidence, 'rewrite-preview.txt'), redact(await review().innerText())); await page.screenshot({ path: join(evidence, 'rewrite-preview.png') })
    await review().getByRole('button', { name: 'Accept changes', exact: true }).click(); await expect.poll(() => readFile(path, 'utf8')).toBe(before + replacement + after)
    await shell().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(() => readFile(path, 'utf8')).toBe(original); await idle()
    await select(); await send('translate', 'Translate to natural Simplified Chinese. Preserve the meaning.')
    await expect(review()).toBeVisible(); const translation = await review().locator('section').last().locator('pre').innerText(); expect(translation).toMatch(/\p{Script=Han}/u)
    expect(await readFile(path, 'utf8')).toBe(original); await writeFile(join(evidence, 'translation-preview.txt'), redact(await review().innerText())); await page.screenshot({ path: join(evidence, 'translation-preview.png') })
    await review().getByRole('button', { name: 'Reject proposal', exact: true }).click(); await idle(); expect(await readFile(path, 'utf8')).toBe(original)
    await select(); await send('explain', 'Briefly explain the advice in English. Do not change the document.')
    const response = page.getByRole('dialog', { name: 'Agent selection response', exact: true }); await expect(response).toBeVisible()
    await writeFile(join(evidence, 'explanation.txt'), redact(await response.innerText())); await page.screenshot({ path: join(evidence, 'explanation.png') })
    await response.getByRole('button', { name: 'Close selection response', exact: true }).click(); await idle()
    expect(await readFile(path, 'utf8')).toBe(original); expect(await readFile(join(workspace, 'media/picture.svg'), 'utf8')).toBe(picture); expect(errors).toEqual([])
    const current = await page.evaluate(() => window.rove.state()), log = await readFile(join(workspace, '.rove/sessions', current.sessionId + '.jsonl'), 'utf8')
    expect(log).toContain('document_selection_result'); expect(log).toContain('ready-for-editor-review'); await writeFile(join(evidence, 'session.jsonl'), redact(log))
    Object.assign(record, { status: 'passed', completedAt: new Date().toISOString(), exactOriginalRestored: true, assetsUnchanged: true })
  } catch (error) {
    record.status = 'failed'; record.error = redact(String(error)); await page?.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {})
    if (page) await writeFile(join(evidence, 'failure.txt'), redact(await page.locator('body').innerText().catch(() => '')))
    throw new Error(redact(String(error)))
  } finally {
    if (page && (await page.evaluate(() => window.rove.state()).catch(() => undefined))?.agentBusy) await page.evaluate(() => window.rove.agent.cancel()).catch(() => {})
    await writeFile(join(evidence, 'record.json'), redact(JSON.stringify(record, null, 2))); await writeFile(join(evidence, 'diagnostics.log'), diagnostics); await app?.close(); await rm(root, { recursive: true, force: true })
  }
})

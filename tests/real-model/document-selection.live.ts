import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { liveConfiguration, redactEvidence } from './configuration.mjs'
import { cloudSettings } from './cloud-configuration.mjs'
import { modelRequestCount } from './request-evidence.mjs'
import { waitForNativeStartup } from '../native-startup.js'
import { selectModule } from '../module-manager.js'
import { documentText, type NoteDocument } from '../../packages/editor/src/shared/document.js'

const configuration = liveConfiguration(process.env)
if (!configuration.cloud || configuration.api !== 'openai-responses') throw new Error('Document selection qualification requires the approved original Responses provider configuration.')

test('document selection: cloud rewrite, translation and explanation through original Agent with review and local ownership', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-selection-cloud-')), workspace = join(root, 'workspace'), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(join(workspace, 'Notes'), { recursive: true }); await mkdir(profile, { mode: 0o700 }); await mkdir(evidence, { recursive: true })
  const redact = (text: string) => redactEvidence(text, configuration.apiKey), settings = { ...cloudSettings(configuration.cloud!), locale: { preference: 'en' } }
  await writeFile(join(profile, 'settings.json'), JSON.stringify(settings), { flag: 'wx', mode: 0o600 })
  const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined))
  for (const key of Object.keys(env)) if (key.startsWith('ROVE_') || key === 'ELECTRON_RUN_AS_NODE') delete env[key]
  Object.assign(env, { ROVE_WORKSPACE: workspace, SHELL: '/bin/bash', [configuration.cloud!.apiKeyEnv]: configuration.apiKey })
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="170" height="55"><rect width="170" height="55" fill="#508ca8"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/original.svg'; await mkdir(dirname(join(workspace, asset)), { recursive: true }); await writeFile(join(workspace, asset), bytes)
  const selected = 'It is very important to make sure that you remember to save your work frequently so that it does not get lost.', prefix = 'Keep this opening exactly. ', suffix = ' Keep this ending exactly.'
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: randomUUID(), title: 'Cloud selection writing', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['exact'], properties: { preserved: [true, 42] }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: prefix + selected + suffix, styles: { bold: true } }] },
    { id: 'second', type: 'paragraph', content: [{ type: 'text', text: 'The terminal stores 42 lines of output locally.', styles: {} }] },
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'original.svg', alt: 'Retained image', previewWidth: 170 } },
    { id: 'opaque', type: 'future-chart', props: { series: [1, 2, 3] }, content: [{ type: 'text', text: 'Retained custom content', styles: {} }] },
  ] }
  const path = join(workspace, 'Notes/cloud.rove.json'); await writeFile(path, JSON.stringify(original))
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  let app: ElectronApplication | undefined, page: Page | undefined, diagnostics = ''
  const failures: string[] = [], stages: Record<string, unknown>[] = []
  const record: Record<string, unknown> = { status: 'running', model: configuration.model, endpoint: configuration.endpoint, api: configuration.api, reasoningEffort: configuration.cloud!.reasoningEffort,
    repetition: test.info().repeatEachIndex, startedAt: new Date().toISOString(), stages, limitation: 'Native local structured-document selections on this Linux desktop and selected provider; no claim about Markdown selection, other providers or general writing quality.' }
  const editor = () => page!.getByRole('region', { name: 'Document editor', exact: true })
  const select = async (firstId: string, from: number, lastId = firstId, to?: number) => {
    await page!.evaluate(({ firstId, from, lastId, to }) => {
      const a = document.querySelector('[data-id="' + firstId + '"] .bn-inline-content')!, b = document.querySelector('[data-id="' + lastId + '"] .bn-inline-content')!
      ;(a.closest('.bn-editor') as HTMLElement).focus()
      const point = (element: Element, offset: number) => { const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT); let node; while ((node = walker.nextNode())) { if (offset <= node.textContent!.length) return { node, offset }; offset -= node.textContent!.length } throw new Error('Invalid text selection') }
      const first = point(a, from), last = point(b, to ?? b.textContent!.length); getSelection()!.setBaseAndExtent(first.node, first.offset, last.node, last.offset); document.dispatchEvent(new Event('selectionchange'))
    }, { firstId, from, lastId, to })
    await page!.getByRole('button', { name: 'Ask Agent about selection', exact: true }).click()
  }
  const send = async (action: string, instruction = '') => {
    const before = await page!.evaluate(() => window.rove.state()), count = await modelRequestCount(workspace, before.sessionId)
    const stage = { action, status: 'running', requestsBefore: count, startedAt: new Date().toISOString() }; stages.push(stage)
    const dialog = page!.getByRole('dialog', { name: 'Ask Agent about selection', exact: true })
    await dialog.getByLabel('Selection action', { exact: true }).selectOption(action)
    if (instruction) await dialog.locator('textarea').fill(instruction)
    await dialog.getByRole('button', { name: 'Send to Agent', exact: true }).click(); await expect(dialog).toHaveCount(0)
    const deadline = Date.now() + 240000
    while (Date.now() < deadline) {
      if (await editor().getByRole('button', { name: 'Selection request needs attention', exact: true }).isVisible()) {
        await editor().getByRole('button', { name: 'Selection request needs attention', exact: true }).click()
        throw new Error(await page!.getByRole('dialog', { name: 'Agent selection response', exact: true }).innerText())
      }
      const ready = editor().getByRole('button', { name: action === 'explain' ? 'Read Agent response' : 'Review changes (1)', exact: true })
      if (await ready.isVisible()) {
        const current = await page!.evaluate(() => window.rove.state()), requests = await modelRequestCount(workspace, current.sessionId) - count
        expect(requests).toBeGreaterThan(0); Object.assign(stage, { status: 'response-ready', modelRequests: requests })
        await writeFile(join(evidence, action + '-state.json'), redact(JSON.stringify(current, null, 2)))
        await ready.click(); return
      }
      await new Promise(resolve => setTimeout(resolve, 300))
    }
    throw new Error('Selected cloud Agent did not return a reviewed selection response within four minutes.')
  }
  const idle = async () => { await expect.poll(async () => (await page!.evaluate(() => window.rove.state())).agentBusy, { timeout: 60000 }).toBe(false) }
  try {
    app = await electron.launch({ executablePath: configuration.executable ?? createRequire(join(configuration.application!, 'package.json'))('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, ...(configuration.application ? [configuration.application] : [])], env, cwd: workspace })
    app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + redact(String(chunk))).slice(-60000) })
    page = await app.firstWindow(); page.on('pageerror', error => failures.push(redact(error.message)))
    await waitForNativeStartup(page, 60000); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    expect(JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8'))['llm-pi-ai']).toEqual(settings['llm-pi-ai'])
    expect(JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8'))['agent-default-model']).toEqual(settings['agent-default-model'])
    const effort = configuration.cloud!.reasoningEffort, label = effort.charAt(0).toUpperCase() + effort.slice(1)
    await expect(page.getByRole('button', { name: `Select model, current ${configuration.model}, reasoning effort ${label}`, exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(editor().locator('[data-id="image"] img').first()).toHaveJSProperty('naturalWidth', 170)
    await select('intro', prefix.length, 'intro', prefix.length + selected.length); await send('rewrite', 'Make this sentence clear, concise and natural. Retain its meaning in English.')
    const review = () => page!.getByRole('dialog', { name: 'Review proposed changes', exact: true })
    await expect(review()).toBeVisible(); expect(await disk()).toEqual(original)
    await writeFile(join(evidence, 'rewrite-preview.txt'), redact(await review().innerText())); await page.screenshot({ path: join(evidence, 'rewrite-preview.png') })
    await review().getByRole('button', { name: 'Accept changes', exact: true }).click(); await expect.poll(async () => (await disk()).blocks[0]!.content).not.toEqual(original.blocks[0]!.content)
    const accepted = await disk(), wording = documentText([accepted.blocks[0]!]); expect(wording.startsWith(prefix)).toBe(true); expect(wording.endsWith(suffix)).toBe(true)
    expect(accepted.blocks.slice(1)).toEqual(original.blocks.slice(1)); expect(accepted.tags).toEqual(original.tags); expect(accepted.properties).toEqual(original.properties)
    await writeFile(join(evidence, 'accepted-document.json'), JSON.stringify(accepted, null, 2)); await editor().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(async () => (await disk()).blocks).toEqual(original.blocks); await idle()
    const beforeTranslation = await readFile(path, 'utf8'); await select('intro', prefix.length, 'second'); await send('translate', 'Translate to Simplified Chinese. Preserve every fact and the number 42.')
    await expect(review()).toBeVisible(); const translated = await review().innerText(); expect(translated).toMatch(/\p{Script=Han}/u); expect(translated).toContain('42'); expect(await readFile(path, 'utf8')).toBe(beforeTranslation)
    await writeFile(join(evidence, 'translation-preview.txt'), redact(translated)); await page.screenshot({ path: join(evidence, 'translation-preview.png') }); await review().getByRole('button', { name: 'Reject proposal', exact: true }).click(); expect(await readFile(path, 'utf8')).toBe(beforeTranslation); await idle()
    await select('second', 0); await send('explain', 'Explain this sentence briefly in English.'); const response = page.getByRole('dialog', { name: 'Agent selection response', exact: true }); await expect(response).toBeVisible()
    const explanation = await response.innerText(); expect(explanation).toContain('42'); await writeFile(join(evidence, 'explanation.txt'), redact(explanation)); await page.screenshot({ path: join(evidence, 'explanation.png') }); expect(await readFile(path, 'utf8')).toBe(beforeTranslation)
    await response.getByRole('button', { name: 'Close selection response', exact: true }).click(); await idle()
    const current = await page.evaluate(() => window.rove.state()); const log = await readFile(join(workspace, '.rove/sessions', current.sessionId + '.jsonl'), 'utf8')
    expect(log).toContain('document_selection_result'); expect(log).toContain('ready-for-editor-review'); await writeFile(join(evidence, 'session.jsonl'), redact(log))
    expect(await readFile(join(workspace, asset))).toEqual(bytes); expect(failures).toEqual([]); Object.assign(record, { status: 'passed', completedAt: new Date().toISOString(), finalDocument: await disk() })
  } catch (error) {
    record.status = 'failed'; record.error = redact(String(error)); await page?.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); if (page) await writeFile(join(evidence, 'failure.txt'), redact(await page.locator('body').innerText().catch(() => '')))
    throw new Error(redact(String(error)))
  } finally {
    if (page) await writeFile(join(evidence, 'final-state.json'), redact(JSON.stringify(await page.evaluate(() => window.rove.state()).catch(() => ({})), null, 2)))
    if (page && (await page.evaluate(() => window.rove.state()).catch(() => undefined))?.agentBusy) await page.evaluate(() => window.rove.agent.cancel()).catch(() => {})
    await writeFile(join(evidence, 'record.json'), redact(JSON.stringify(record, null, 2))); await writeFile(join(evidence, 'diagnostics.log'), diagnostics); await app?.close(); await rm(root, { recursive: true, force: true })
  }
})

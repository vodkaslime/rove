import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { respondCompletion } from './model-fixture.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown selection uses original Agent review, exact source undo, outside-write guards and module lifetime', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-selection-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/markdown-selection-desktop')
  await mkdir(profile); await mkdir(join(root, 'docs')); await mkdir(join(root, 'media')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'docs/writing.md'), selected = 'This sentence is quite long.'
  const original = '\ufeff---\r\nkeep: [1, true]\n---\r\n# Writing\n\nBefore **' + selected + '** after.\r\n\n[Unchanged link](https://example.com/keep?q=42)\n\n![Original picture](../media/picture.svg)\r\n'
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="48"><rect width="96" height="48" fill="#48a0bd"/></svg>'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, original); await writeFile(join(root, 'media/picture.svg'), picture)
  const requests: { id: string; action: string; parts: { id: string; text: string }[]; prompt: string }[] = [], answered = new Set<string>(), replies: string[] = []
  let hold = false, noChange = false, release: (() => void) | undefined
  const server = createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.from(chunk))
      const body = JSON.parse(Buffer.concat(chunks).toString()), messages = body.messages as { role: string; content: unknown }[]
      const content = (value: unknown) => typeof value === 'string' ? value : Array.isArray(value) ? value.map(row => row?.text ?? '').join('') : ''
      const prompt = content(messages.findLast(message => message.role === 'user' && content(message.content).includes('Request ID: '))?.content), id = /Request ID: ([\da-f-]+)/i.exec(prompt)?.[1]
      if (!id) throw new Error('Missing original editor selection request')
      if (answered.has(id)) { const tool = messages.findLast(message => message.role === 'tool'); if (tool) replies.push(content(tool.content)); respondCompletion(response, { choices: [{ message: { content: 'Ready for editor review.' } }] }); return }
      answered.add(id)
      const parts = JSON.parse(prompt.split('\n').find(line => line.startsWith('[{"id":'))!), action = /Action: (\w+)/.exec(prompt)![1]!
      requests.push({ id, action, parts, prompt })
      const reply = () => {
        if (response.destroyed) return
        const replacements = action === 'explain' ? [] : noChange ? parts : parts.map((part: { id: string }) => ({ id: part.id, text: action === 'translate' ? '这句话很简洁。' : 'A clear sentence.' }))
        noChange = false
        respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name: 'document_selection_result', arguments: JSON.stringify({ requestId: id, summary: 'Improve the selected Markdown', replacements, explanation: action === 'explain' ? 'This is a sentence about writing.' : '' }) } }] } }] })
      }
      if (hold) { hold = false; release = reply } else reply()
    } catch (error) { response.statusCode = 500; response.end(String(error)) }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: 'selection-fixture', ROVE_BASE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}` }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], shell = () => page.getByRole('region', { name: 'Text editor', exact: true }), text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const idle = () => expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) }); page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) { await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click() }
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (first) {
      await page.getByRole('region', { name: /^(Document editor|Text editor)$/ }).getByRole('button', { name: 'Switch document', exact: true }).click()
      const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill('writing.md'); await picker.getByRole('combobox').press('Enter')
    }
    await expect(shell()).toBeVisible(); first = false
  }
  const select = async (mode: 'live' | 'source' = 'source') => {
    await shell().getByLabel('Markdown view', { exact: true }).selectOption(mode)
    // Focus the editing surface; its center may contain an attachment action.
    await text().focus(); await expect(text()).toBeFocused(); await page.keyboard.press('Control+Home')
    for (let i = 0; i < original.slice(0, original.indexOf(selected)).replace(/\r\n/g, '\n').length; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.down('Shift'); for (let i = 0; i < selected.length; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.up('Shift')
    await shell().getByRole('button', { name: 'Ask Agent about selection', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Ask Agent about selection', exact: true })).toContainText(selected)
  }
  const send = async (action = 'rewrite', instruction = '') => {
    const dialog = page.getByRole('dialog', { name: 'Ask Agent about selection', exact: true })
    await dialog.getByLabel('Selection action', { exact: true }).selectOption(action); if (instruction) await dialog.locator('textarea').fill(instruction)
    await dialog.getByRole('button', { name: 'Send to Agent', exact: true }).click(); await expect(dialog).toHaveCount(0)
  }
  const review = async () => { await shell().getByRole('button', { name: 'Review changes (1)', exact: true }).click(); return page.getByRole('dialog', { name: 'Review proposed changes', exact: true }) }
  try {
    await launch(); await select(); await send(); let dialog = await review()
    expect(await readFile(path, 'utf8')).toBe(original); await expect(dialog).toContainText('A clear sentence.')
    expect(requests[0]!.parts).toEqual([{ id: 'part-1', text: selected }]); expect(requests[0]!.prompt).toContain('literal Markdown source selections'); expect(requests[0]!.prompt).not.toContain('picture.svg')
    await expect.poll(() => dialog.evaluate(node => node.getBoundingClientRect().height < innerHeight * .65)).toBe(true)
    await page.screenshot({ path: join(artifacts, '01-markdown-review-dark.png') })
    await dialog.getByRole('button', { name: 'Accept changes', exact: true }).click(); await expect.poll(() => readFile(path, 'utf8')).toBe(original.replace(selected, 'A clear sentence.'))
    await shell().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(() => readFile(path, 'utf8')).toBe(original); await idle()
    await select(); await send('translate', 'Simplified Chinese'); dialog = await review(); await expect(dialog).toContainText('这句话很简洁。')
    await dialog.getByRole('button', { name: 'Reject proposal', exact: true }).click(); expect(await readFile(path, 'utf8')).toBe(original); await idle()
    for (const action of ['shorten', 'summarize']) {
      await select(action === 'shorten' ? 'live' : 'source'); await send(action); dialog = await review()
      expect(requests.at(-1)!.parts).toEqual([{ id: 'part-1', text: selected }])
      await dialog.getByRole('button', { name: 'Reject proposal', exact: true }).click(); await idle()
    }
    await select(); await send('explain'); await shell().getByRole('button', { name: 'Read Agent response', exact: true }).click()
    const response = () => page.getByRole('dialog', { name: 'Agent selection response', exact: true }); await expect(response()).toContainText('sentence about writing')
    await response().getByRole('button', { name: 'Close selection response', exact: true }).click(); expect(await readFile(path, 'utf8')).toBe(original); await idle()
    noChange = true; await select(); await send('custom', 'Keep the wording exactly.'); await shell().getByRole('button', { name: 'Read Agent response', exact: true }).click()
    await expect(response()).toContainText('No text changes were proposed.'); await response().getByRole('button', { name: 'Close selection response', exact: true }).click(); await idle()
    hold = true; await select(); await send(); await expect.poll(() => !!release).toBe(true)
    await text().press('Control+End'); await page.keyboard.insertText('New independent typing.'); release!(); release = undefined
    await shell().getByRole('button', { name: 'Selection request needs attention', exact: true }).click(); await expect(response()).toContainText('changed')
    await response().getByRole('button', { name: 'Close selection response', exact: true }).click(); await text().press('Control+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(original); await idle()
    await select(); await send(); dialog = await review(); await writeFile(path, original + 'Outside file change.\n')
    // The immediate acceptance check must observe the disk even before periodic polling.
    const accept = dialog.getByRole('button', { name: 'Accept changes', exact: true })
    if (await accept.isEnabled()) await accept.click()
    await expect(dialog.getByRole('alert')).toContainText('changed'); expect(await readFile(path, 'utf8')).toContain('Outside file change.')
    await dialog.getByRole('button', { name: 'Reject proposal', exact: true }).click(); await expect(text()).toContainText('Outside file change.')
    await writeFile(path, original); await expect(text()).not.toContainText('Outside file change.'); await idle()
    hold = true; await select(); await send(); await expect.poll(() => !!release).toBe(true)
    await shell().getByRole('button', { name: 'Dismiss selection request', exact: true }).click(); release!(); release = undefined; await idle()
    await expect(shell().getByRole('button', { name: 'Review changes (1)', exact: true })).toHaveCount(0)
    await select(); await send(); dialog = await review()
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }))
    const chinese = page.getByRole('dialog', { name: zh['Review proposed changes'], exact: true }); await expect(chinese).toBeVisible()
    await expect.poll(() => chinese.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await expect.poll(() => chinese.evaluate(node => node.getBoundingClientRect().height < innerHeight * .65)).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-markdown-review-chinese-light.png') }); await chinese.getByRole('button', { name: zh['Reject proposal'], exact: true }).click()
    await writeFile(settings, JSON.stringify(prefs)); await app!.browserWindow(page).then(window => window.evaluate(win => win.setSize(1250, 900))); await expect(shell()).toBeVisible(); await idle()
    hold = true; await select(); await send(); await expect.poll(() => !!release).toBe(true)
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); release!(); release = undefined; await idle()
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(shell().getByRole('button', { name: 'Review changes (1)', exact: true })).toHaveCount(0)
    await app!.close(); app = undefined; await launch(); expect(await readFile(path, 'utf8')).toBe(original); expect(await readFile(join(root, 'media/picture.svg'), 'utf8')).toBe(picture)
    expect(errors).toEqual([]); expect(replies.some(reply => reply.includes('ready-for-editor-review'))).toBe(true)
    await writeFile(join(artifacts, 'tool-evidence.json'), JSON.stringify({ requests, replies }, null, 2))
  } catch (error) { await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.txt'), (await page?.locator('body').innerText().catch(() => '')) + '\n' + stderr + '\n' + JSON.stringify({ errors, requests })); throw error }
  finally { release?.(); await app?.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(root, { recursive: true, force: true }) }
})

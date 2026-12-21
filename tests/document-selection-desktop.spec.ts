import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { respondCompletion } from './model-fixture.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { documentText } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('selection Agent uses the original conversation/tool with review, undo, stale refusal, explanation and module lifetime', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-selection-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-selection-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/selection.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="50"><rect width="160" height="50" fill="#48a0bd"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/selection.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), bytes)
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Selection writing', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['retained'], properties: { keep: { exact: [1, true] } }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Outside before. This sentence is quite long. Outside after.', styles: { bold: true } }] },
    { id: 'second', type: 'paragraph', content: [{ type: 'text', text: 'Another selected passage.', styles: {} }] },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'Cell one', styles: {} }], [{ type: 'text', text: 'Cell two', styles: {} }]] }] } },
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'selection.svg', alt: 'Kept image', previewWidth: 160 } },
    { id: 'opaque', type: 'future-chart', props: { series: [1, 2, 3] }, content: [{ type: 'text', text: 'Preserved future content', styles: {} }] },
  ] }
  await writeFile(path, JSON.stringify(original))
  const requests: { id: string; action: string; parts: { id: string; text: string }[] }[] = [], toolReplies: string[] = [], answered = new Set<string>()
  let hold = false, release: (() => void) | undefined, noResult = false, noChange = false
  const server = createServer(async (request, response: ServerResponse) => {
    try {
      let body = ''; for await (const chunk of request) body += chunk
      const payload = JSON.parse(body), messages = payload.messages as { role: string; content: unknown }[]
      const text = (content: unknown) => typeof content === 'string' ? content : Array.isArray(content) ? content.map(block => block.text ?? '').join('\n') : ''
      const prompt = text(messages.findLast(message => message.role === 'user' && text(message.content).includes('Request ID: '))?.content), id = /Request ID: ([\da-f-]+)/i.exec(prompt)?.[1]
      if (!id) throw new Error('Expected editor selection prompt through original conversation')
      if (answered.has(id)) {
        const last = messages.findLast(message => message.role === 'tool'); if (last) toolReplies.push(text(last.content))
        respondCompletion(response, { choices: [{ message: { content: 'Selection response ready for review.' } }] }); return
      }
      answered.add(id)
      const parts = JSON.parse(prompt.split('\n').find(line => line.startsWith('[{"id":'))!), action = /Action: (\w+)/.exec(prompt)![1]!
      requests.push({ id, action, parts })
      const reply = () => {
        if (response.destroyed) return
        if (noResult) { noResult = false; respondCompletion(response, { choices: [{ message: { content: 'No tool response supplied.' } }] }); return }
        const replacements = action === 'explain' ? [] : noChange ? parts : parts.map((part: { id: string; text: string }, index: number) => ({ id: part.id, text: action === 'translate' ? '翻译后的文字' + (index + 1) : 'Clear passage ' + (index + 1) + '.' }))
        noChange = false
        respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name: 'document_selection_result', arguments: JSON.stringify({ requestId: id, summary: 'Clarify the selected text', replacements, explanation: action === 'explain' ? 'This passage demonstrates a local document selection.' : '' }) } }] } }] })
      }
      if (hold) { hold = false; release = reply } else reply()
    } catch (error) { response.statusCode = 500; response.end(String(error)) }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); const address = server.address() as { port: number }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: 'selection-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, stderr = '', first = true
  const errors: string[] = [], editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-18000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) { await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click() }
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(editor()).toBeVisible(); first = false
  }
  const idle = async () => { await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running') }
  const select = async (start: string, from: number, end = start, to?: number) => {
    await page.evaluate(({ start, from, end, to }) => {
      const a = document.querySelector(start)!, b = document.querySelector(end)!
      ;(a.closest('.bn-editor') as HTMLElement).focus()
      const point = (element: Element, offset: number) => { const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT); let node; while ((node = walk.nextNode())) { if (offset <= node.textContent!.length) return { node, offset }; offset -= node.textContent!.length } throw new Error('Selection offset outside text') }
      const first = point(a, from), last = point(b, to ?? b.textContent!.length)
      window.getSelection()!.setBaseAndExtent(first.node, first.offset, last.node, last.offset); document.dispatchEvent(new Event('selectionchange'))
    }, { start, from, end, to })
    await page.getByRole('button', { name: 'Ask Agent about selection', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Ask Agent about selection', exact: true })).toBeVisible()
  }
  const intro = '[data-id="intro"] .bn-inline-content', second = '[data-id="second"] .bn-inline-content'
  const send = async (action = 'rewrite', instruction = '') => {
    const dialog = page.getByRole('dialog', { name: 'Ask Agent about selection', exact: true }); await dialog.getByLabel('Selection action', { exact: true }).selectOption(action)
    if (instruction) await dialog.locator('textarea').fill(instruction)
    await dialog.getByRole('button', { name: 'Send to Agent', exact: true }).click(); await expect(dialog).toHaveCount(0)
  }
  const review = async () => { await editor().getByRole('button', { name: 'Review changes (1)', exact: true }).click(); return page.getByRole('dialog', { name: 'Review proposed changes', exact: true }) }
  const unchanged = (note: NoteDocument) => { expect(note.blocks.slice(1)).toEqual(original.blocks.slice(1)); expect(note.tags).toEqual(original.tags); expect(note.properties).toEqual(original.properties) }
  try {
    await launch(); await expect(editor().locator('[data-id="image"] img').first()).toHaveJSProperty('naturalWidth', 160)
    await select(intro, 16, intro, 44); await page.screenshot({ path: join(artifacts, '01-selection-dark.png') }); await send()
    let preview = await review(); console.log('Original Agent returned the first reviewed proposal'); await expect(preview).toContainText('Clear passage 1.'); expect(await disk()).toEqual(original)
    expect(requests[0]!.parts).toEqual([{ id: 'part-1', text: 'This sentence is quite long.' }])
    await preview.getByRole('button', { name: 'Accept changes', exact: true }).click()
    await expect.poll(async () => documentText((await disk()).blocks)).toContain('Outside before. Clear passage 1. Outside after.')
    unchanged(await disk()); expect((await disk()).blocks[0]!.content).toEqual([{ type: 'text', text: 'Outside before. Clear passage 1. Outside after.', styles: { bold: true } }])
    await editor().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(async () => (await disk()).blocks).toEqual(original.blocks)
    await idle(); expect(toolReplies.some(reply => reply.includes('ready-for-editor-review') && reply.includes('false'))).toBe(true)
    // Multi-block translation is reviewed and rejected without modifying the file.
    await select(intro, 16, second, 7); await send('translate', 'Simplified Chinese'); preview = await review()
    expect(requests.at(-1)!.parts).toHaveLength(2); await expect(preview).toContainText('翻译后的文字1'); await expect(preview).toContainText('翻译后的文字2')
    await preview.getByRole('button', { name: 'Reject proposal', exact: true }).click(); expect((await disk()).blocks).toEqual(original.blocks); await idle()
    console.log('Partial rewrite, complete undo and cross-block translation/rejection passed');
    // A table row selection preserves cell boundaries and every non-table block.
    await select('[data-id="table"] table tr:first-child > :nth-child(1)', 0, '[data-id="table"] table tr:first-child > :nth-child(2)', 8); await send(); preview = await review()
    expect(requests.at(-1)!.parts.map(part => part.text)).toEqual(['Cell one', 'Cell two'])
    await preview.getByRole('button', { name: 'Accept changes', exact: true }).click(); await expect.poll(async () => documentText((await disk()).blocks)).toContain('Clear passage 2.')
    const tableSaved = await disk(); expect(tableSaved.blocks.filter(block => block.id !== 'table')).toEqual(original.blocks.filter(block => block.id !== 'table'))
    await editor().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(async () => (await disk()).blocks).toEqual(original.blocks); await idle()
    await select(second, 0); await send('explain'); await editor().getByRole('button', { name: 'Read Agent response', exact: true }).click()
    const response = page.getByRole('dialog', { name: 'Agent selection response', exact: true }); await expect(response).toContainText('demonstrates a local document selection')
    await response.getByRole('button', { name: 'Close selection response', exact: true }).click(); expect((await disk()).blocks).toEqual(original.blocks); await idle()
    for (const action of ['shorten', 'summarize']) {
      await select(second, 0); await send(action); preview = await review(); await expect(preview).toContainText('Clear passage 1.')
      await preview.getByRole('button', { name: 'Reject proposal', exact: true }).click(); await idle(); expect((await disk()).blocks).toEqual(original.blocks)
    }
    noChange = true; await select(second, 0)
    const selectionDialog = page.getByRole('dialog', { name: 'Ask Agent about selection', exact: true }); await selectionDialog.getByLabel('Selection action', { exact: true }).selectOption('custom')
    await expect(selectionDialog.getByRole('button', { name: 'Send to Agent', exact: true })).toBeDisabled(); await send('custom', 'Keep the wording exactly.')
    await editor().getByRole('button', { name: 'Read Agent response', exact: true }).click(); await expect(response).toContainText('No text changes were proposed.')
    await response.getByRole('button', { name: 'Close selection response', exact: true }).click(); await idle(); expect((await disk()).blocks).toEqual(original.blocks)
    // A delayed response cannot overwrite edits made after selection capture.
    hold = true; await select(second, 0); await send(); await expect.poll(() => !!release).toBe(true)
    await editor().getByRole('textbox', { name: 'Document title', exact: true }).fill('Typing while Agent works'); release!(); release = undefined
    await editor().getByRole('button', { name: 'Selection request needs attention', exact: true }).click(); await expect(response).toContainText('changed')
    await response.getByRole('button', { name: 'Close selection response', exact: true }).click(); expect((await disk()).blocks).toEqual(original.blocks); await idle()
    // Dismiss abandons the suggestion, without claiming to cancel the conversation.
    hold = true; await select(second, 0); await send(); await expect.poll(() => !!release).toBe(true)
    await editor().getByRole('button', { name: 'Dismiss selection request', exact: true }).click(); release!(); release = undefined; await idle()
    await expect(editor().getByRole('button', { name: 'Review changes (1)', exact: true })).toHaveCount(0)
    noResult = true; await select(second, 0); await send(); await editor().getByRole('button', { name: 'Selection request needs attention', exact: true }).click()
    await expect(response).toContainText('finished without'); await response.getByRole('button', { name: 'Close selection response', exact: true }).click(); await idle()
    console.log('Table, explanation, stale edit, dismissal and no-result journeys passed');
    // Original conversation cancellation settles the pending editor request too.
    hold = true; await select(second, 0); await send(); await expect.poll(() => !!release).toBe(true)
    await page.getByRole('button', { name: 'Stop generating', exact: true }).click(); await idle(); release!(); release = undefined
    await editor().getByRole('button', { name: 'Selection request needs attention', exact: true }).click(); await expect(response).toContainText('finished without')
    await response.getByRole('button', { name: 'Close selection response', exact: true }).click(); expect((await disk()).blocks).toEqual(original.blocks)
    // Source profile localization and actual narrow native-window geometry.
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const native = await app!.browserWindow(page); await native.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }); await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
    const chinese = page.getByRole('region', { name: '文档编辑器', exact: true }); await expect(chinese).toBeVisible()
    await chinese.getByRole('button', { name: '选区请求需要处理', exact: true }).click(); const chineseResponse = page.getByRole('dialog', { name: 'Agent 的选区回复', exact: true })
    await expect(chineseResponse).toBeVisible(); await page.screenshot({ path: join(artifacts, '02-response-chinese-light.png') })
    const bounds = await chineseResponse.boundingBox(); expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(520)
    await chineseResponse.getByRole('button', { name: '关闭选区回复', exact: true }).click(); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } })); await native.evaluate(win => win.setSize(1250, 900)); await expect(editor()).toBeVisible()
    // Stop while inference is pending: tool result loses the original editor owner.
    hold = true; await select(second, 0); await send(); await expect.poll(() => !!release).toBe(true)
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); release!(); release = undefined; await idle()
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(editor().getByRole('button', { name: 'Review changes (1)', exact: true })).toHaveCount(0); expect((await disk()).blocks).toEqual(original.blocks)
    await app!.close(); app = undefined; await launch(); await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Typing while Agent works')
    expect((await disk()).blocks).toEqual(original.blocks); expect(await readFile(join(root, asset))).toEqual(bytes); expect(errors).toEqual([])
    await writeFile(join(artifacts, 'tool-evidence.json'), JSON.stringify({ requests, toolReplies }, null, 2))
  } catch (error) {
    await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.txt'), (await page?.locator('body').innerText().catch(() => '')) + '\n' + stderr + '\n' + JSON.stringify({ requests, toolReplies }))
    throw error
  } finally { release?.(); await app?.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(root, { recursive: true, force: true }) }
})

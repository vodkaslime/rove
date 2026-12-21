import { terminalAction, agentAction, revealProfileSection } from './workbench-actions.js'
import { selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer, type ServerResponse } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const sharp = createRequire(resolve('vendor/harness-attachment-local/package.json'))('sharp') as typeof import('../vendor/harness-attachment-local/node_modules/sharp/lib/index.js')
const evidence = 'ATTACHED_FILE_EVIDENCE\nExact bytes: αβγ\n'
function reply(response: ServerResponse, content: string) { respondCompletion(response, { choices: [{ message: { content } }] }) }

async function fixture(managed: boolean, handler: (body: { messages: Array<{ role: string; content: unknown }> }, response: ServerResponse) => void, executable?: string, sourceApplication?: string) {
  const root = await mkdtemp(join(tmpdir(), 'rove-attachments-'))
  const registry = managed && !executable ? await registryFixture(root) : undefined
  const server = createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk
    handler(JSON.parse(text), response)
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const port = (server.address() as { port: number }).port
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: root, ROVE_MODEL: 'attachment-fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_IMAGE_INPUT', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
  if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
  let app: ElectronApplication | undefined
  let applicationPath = resolve(sourceApplication ?? process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')
  let diagnostics = ''
  const image = await sharp({ create: { width: 320, height: 180, channels: 3, background: '#467b71' } }).png().toBuffer()
  return {
    root, env, image,
    get app() { return app! },
    async launch(options: { agentSidebarHidden?: boolean; agentUnconfigured?: boolean; nativePlatform?: 'x11' | 'wayland' } = {}) {
      app = await electron.launch({ executablePath: executable ?? require('electron'), args: ['--disable-gpu', ...(options.nativePlatform ? [`--ozone-platform=${options.nativePlatform}`] : []), `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [applicationPath])],
        chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
      app.process().stderr?.on('data', data => { diagnostics += data })
      const page = await app.firstWindow()
      page.on('pageerror', error => { diagnostics += String(error) })
      page.on('console', message => { if (message.type() === 'error') diagnostics += message.text() })
      await waitForNativeStartup(page, 60000)
      const editor = page.locator(options.agentUnconfigured ? '[data-composer-card] [role="textbox"]' : '[data-composer-card] [role="textbox"][contenteditable="true"]')
      await expect(editor).toBeAttached().catch(async error => {
        await test.info().attach('startup-diagnostics', { body: diagnostics, contentType: 'text/plain' })
        await test.info().attach('startup-dom', { body: await page.content(), contentType: 'text/html' })
        throw error
      })
      if (options.agentSidebarHidden) await expect(editor).toBeHidden()
      else await expect(editor).toBeVisible()
      if (options.agentUnconfigured) await expect(editor).toBeDisabled()
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      return page
    },
    async stop() { await app?.close(); app = undefined },
    async crash() {
      const target = app!
      // An extract-and-run AppImage has a launcher parent. Crash Electron itself.
      const mainPid = await target.evaluate(() => process.pid)
      await test.info().attach('crash-process', { contentType: 'application/json',
        body: JSON.stringify({ launcherPid: target.process().pid, mainPid }) })
      const closing = target.waitForEvent('close')
      process.kill(mainPid, 'SIGKILL')
      await closing
      await expect.poll(() => {
        try { process.kill(mainPid, 0); return true }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false; throw error }
      }).toBe(false)
      app = undefined
    },
    async close() {
      if (test.info().status !== test.info().expectedStatus) console.error(diagnostics)
      try { await app?.close() } finally { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); await registry?.close(); await rm(root, { recursive: true, force: true }) }
    },
  }
}

async function pasteImage(page: Page, data: Buffer, name: string) {
  await page.getByRole('textbox', { name: 'Message to agent' }).evaluate((element, input) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([Uint8Array.from(atob(input.base64), c => c.charCodeAt(0))], input.name, { type: 'image/png' }))
    element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }))
  }, { base64: data.toString('base64'), name })
}

export { fixture as attachmentFixture }

export function attachmentScenarios(managed: boolean, executable?: string) {
test('mixed image, file and terminal evidence uses original admission, refuses unsupported models and replays after restart', async () => {
  test.setTimeout(managed ? 180000 : 90000)
  const requests: Array<{ messages: Array<{ role: string; content: unknown }> }> = []
  let path = ''
  const f = await fixture(managed, (body, response) => {
    requests.push(body)
    if (!body.messages.some(message => message.role === 'tool')) {
      const text = body.messages.filter(message => message.role === 'user').map(message => typeof message.content === 'string' ? message.content : (message.content as Array<{ text?: string }>).map(part => part.text ?? '').join('\n')).join('\n')
      const match = text.match(/saved at ("(?:[^"\\]|\\.)*")/)
      if (!match) { reply(response, 'Missing file evidence'); return }
      path = JSON.parse(match[1]!)
      respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: 'read-attachment', type: 'function', function: { name: 'read', arguments: JSON.stringify({ file_path: path }) } }, { id: 'read-local-image', type: 'function', function: { name: 'read_image', arguments: JSON.stringify({ file_path: 'local.png' }) } }] } }] })
    } else reply(response, 'Reviewed the image, uploaded file and terminal evidence.')
  }, executable)
  try {
    await writeFile(join(f.root, 'local.png'), f.image)
    let page = await f.launch()
    const input = page.getByRole('textbox', { name: 'Message to agent' })
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.evaluate(async () => { const [terminal] = await window.rove.terminal.list(); await window.rove.terminal.write(terminal!.id, "printf '\\033[2J\\033[HATTACHED_TERMINAL_EVIDENCE\\n'\n") })
    await expect.poll(() => page.evaluate(async () => { const [terminal] = await window.rove.terminal.list(); return (await window.rove.terminal.capture(terminal!.id)).text })).toContain('ATTACHED_TERMINAL_EVIDENCE')
    await terminalAction(page, 'Attach screen')
    await page.getByLabel('Choose images or files').setInputFiles([
      { name: 'workspace.png', mimeType: 'image/png', buffer: f.image },
      { name: 'evidence.txt', mimeType: 'text/plain', buffer: Buffer.from(evidence) },
      { name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) },
    ])
    const pending = page.getByRole('group', { name: 'Pending attachments' })
    await expect(pending.getByRole('img', { name: 'workspace.png' })).toBeVisible()
    await expect(pending).toContainText('evidence.txt')
    await input.fill('Inspect these attachments together.')
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'does not support image input' })).toBeVisible()
    expect(requests).toHaveLength(0)
    await expect(input).toHaveText('Inspect these attachments together.')
    await expect(pending).toContainText('evidence.txt')
    await expect(page.getByLabel('Attached terminal context')).toContainText('ATTACHED_TERMINAL_EVIDENCE')

    await agentAction(page, 'Saved profiles')
    const dialog = page.getByRole('dialog', { name: 'Saved model profiles' })
    await dialog.getByLabel('Profile name').fill('Vision fixture')
    await revealProfileSection(dialog, 'options')
    await dialog.getByLabel('Image input', { exact: true }).selectOption('enabled')
    await dialog.getByRole('button', { name: 'Save and use', exact: true }).click()
    await dialog.getByRole('button', { name: 'Close saved profiles', exact: true }).click()
    await page.screenshot({ path: test.info().outputPath('rove-attachment-drafts.png') })
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Reviewed the image')
    expect(requests).toHaveLength(2)
    expect(JSON.stringify(requests[0])).toContain('data:image/png;base64,')
    expect(JSON.stringify(requests[0])).toContain('ATTACHED_TERMINAL_EVIDENCE')
    expect(JSON.stringify(requests[0])).toContain('empty.txt')
    expect(JSON.stringify(requests[0])).toContain('0 bytes')
    expect(JSON.stringify(requests[1])).toContain('ATTACHED_FILE_EVIDENCE')
    expect(JSON.stringify(requests[1])).toContain('local.png')
    expect(JSON.stringify(requests[1]).match(/data:image\/png;base64,/g)?.length).toBeGreaterThanOrEqual(2)
    expect(await readFile(path, 'utf8')).toBe(evidence)
    await expect(pending).toHaveCount(0)
    await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
    const session = await page.evaluate(async () => (await window.rove.state()).sessionId)
    await f.stop()
    delete f.env.ROVE_MODEL
    page = await f.launch()
    expect(await page.evaluate(async () => (await window.rove.state()).sessionId)).toBe(session)
    expect(await page.evaluate(async () => (await window.rove.model.profiles()).active.profile?.imageInput)).toBe(true)
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Reviewed the image')
    const historical = page.locator('.conversation-history img').first()
    await expect.poll(() => historical.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true)
    await historical.click()
    await expect(page.getByRole('dialog', { name: 'Original image preview' })).toBeVisible()
    await page.getByRole('button', { name: 'Close original image preview' }).click()
    await page.screenshot({ path: test.info().outputPath(`rove-attachments${managed ? '-managed' : ''}.png`) })
  } finally { await f.close() }
})

test('file upload retry, removal, pasted images and conversation-owned drafts retain original lifetimes', async () => {
  test.setTimeout(managed ? 180000 : 90000)
  const requests: unknown[] = []
  const f = await fixture(managed, (body, response) => { requests.push(body); reply(response, 'Attachment-only message received.') }, executable)
  f.env.ROVE_IMAGE_INPUT = '1'
  try {
    const page = await f.launch()
    const originalSession = await page.evaluate(async () => (await window.rove.state()).sessionId)
    // Fail the carrier once; retry still uses the actual worker, protocol and Host.
    await f.app.evaluate(async ({ app }) => {
      const installed = process.getBuiltinModule('module').createRequire(`${app.getAppPath()}/package.json`)
      const { DesktopHostProcess } = installed('@rove/harness-desktop')
      const original = DesktopHostProcess.prototype.fetch
      let calls = 0
      DesktopHostProcess.prototype.fetch = function (request: Request) {
        if (new URL(request.url).pathname === '/api/session/uploadFileBinary' && ++calls === 1) return Promise.resolve(new Response('Injected upload failure', { status: 503 }))
        return original.call(this, request)
      }
    })
    await page.evaluate(() => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['RETRY_FILE_EVIDENCE'], 'retry.txt', { type: 'text/plain' }))
      document.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: transfer }))
      document.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }))
    })
    await expect(page.getByRole('button', { name: 'Retry uploading retry.txt' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Retry uploading retry.txt' }).click()
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Remove file retry.txt' }).click()
    await pasteImage(page, f.image, 'pasted.png')
    const pending = page.getByRole('group', { name: 'Pending attachments' })
    await expect(pending.getByRole('img', { name: 'pasted.png' })).toBeVisible()
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect(pending).toHaveCount(0)
    await selectConversation(page, originalSession)
    await expect(pending.getByRole('img', { name: 'pasted.png' })).toBeVisible()
    await page.getByRole('button', { name: 'Remove image pasted.png' }).click()
    await expect(pending).toHaveCount(0)
    await pasteImage(page, f.image, 'sent.png')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Attachment-only message received.')
    expect(requests).toHaveLength(1)
    expect(JSON.stringify(requests[0])).toContain('data:image/png;base64,')
    await expect(pending).toHaveCount(0)
  } finally { await f.close() }
})

test('queued mixed attachments retain edited text, files and terminal context through navigation, consumption and restart', async () => {
  test.setTimeout(managed ? 180000 : 90000)
  const requests: unknown[] = []
  let held: ServerResponse | undefined
  const f = await fixture(managed, (body, response) => {
    requests.push(body)
    if (requests.length === 1) held = response
    else reply(response, `Finished attachment task ${requests.length}.`)
  }, executable)
  f.env.ROVE_IMAGE_INPUT = '1'
  try {
    let page = await f.launch()
    const input = page.getByRole('textbox', { name: 'Message to agent' })
    await input.fill('Keep working while I collect evidence.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => requests.length).toBe(1)
    const session = await page.evaluate(async () => (await window.rove.state()).sessionId)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.evaluate(async () => { const [terminal] = await window.rove.terminal.list(); await window.rove.terminal.write(terminal!.id, "printf '\\033[2J\\033[HQUEUED_TERMINAL_EVIDENCE\\n'\n") })
    await expect.poll(() => page.evaluate(async () => { const [terminal] = await window.rove.terminal.list(); return (await window.rove.terminal.capture(terminal!.id)).text })).toContain('QUEUED_TERMINAL_EVIDENCE')
    await terminalAction(page, 'Attach screen')
    await page.getByLabel('Choose images or files').setInputFiles([
      { name: 'queued.png', mimeType: 'image/png', buffer: f.image },
      { name: 'queued.txt', mimeType: 'text/plain', buffer: Buffer.from('QUEUED_FILE_EVIDENCE') },
    ])
    await input.fill('Queued attachment original')
    await expect(page.getByRole('button', { name: 'Queue message', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Queue message', exact: true }).click()
    const dock = page.locator('[data-queue-dock]')
    await expect(dock).toContainText('queued.txt')
    await dock.getByRole('button', { name: 'Edit queued message', exact: true }).click()
    const editor = dock.getByRole('textbox', { name: 'Edit queued message', exact: true })
    await expect(editor).toHaveValue('Queued attachment original')
    await expect(dock.getByRole('img', { name: 'Queued message image', exact: true })).toBeVisible()
    await expect(dock).toContainText('queued.txt')
    await editor.fill('CANCELLED_EDIT')
    await editor.press('Escape')
    await expect(dock).toContainText('Queued attachment original')
    await dock.getByRole('button', { name: 'Edit queued message', exact: true }).click()
    await editor.fill('')
    await dock.getByRole('button', { name: 'Save queued message', exact: true }).click()
    await expect(editor).toHaveCount(0)
    await expect(dock).not.toContainText('Queued attachment original')
    await expect(dock).toContainText('queued.txt')
    await dock.getByRole('button', { name: 'Edit queued message', exact: true }).click()
    await expect(editor).toHaveValue('')
    await editor.fill('Queued attachment revised')
    expect((await editor.boundingBox())!.width).toBeGreaterThan(120)
    await mkdir(test.info().outputPath(''), { recursive: true })
    await page.screenshot({ path: test.info().outputPath(`${executable ? 'packaged' : managed ? 'installed' : 'source'}-edit.png`) })
    await editor.press('Enter')
    await expect(dock).toContainText('Queued attachment revised')
    await page.getByLabel('Choose images or files').setInputFiles({ name: 'discard.txt', mimeType: 'text/plain', buffer: Buffer.from('NEVER_SEND_THIS') })
    await input.fill('REMOVE_ATTACHMENT_MESSAGE')
    await expect(page.getByRole('button', { name: 'Queue message', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Queue message', exact: true }).click()
    await dock.getByRole('button', { name: '2 queued messages', exact: true }).click()
    const discarded = dock.locator('li').filter({ hasText: 'discard.txt' })
    await discarded.getByRole('button', { name: 'Edit queued message' }).click()
    await discarded.getByRole('textbox', { name: 'Edit queued message' }).fill('REMOVE_EDITED_ATTACHMENT_MESSAGE')
    await discarded.getByRole('button', { name: 'Save queued message' }).click()
    await discarded.getByRole('button', { name: 'Remove queued message' }).click()
    await expect(dock).not.toContainText('REMOVE_ATTACHMENT_MESSAGE')
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect(dock).toHaveCount(0)
    await selectConversation(page, session)
    await expect(dock).toContainText('Queued attachment revised')
    await expect(dock).toContainText('queued.txt')
    await dock.getByRole('button', { name: 'Edit queued message' }).click()
    await editor.fill('UNSAVED_WHEN_CONSUMED')
    respondCompletion(held!, { choices: [{ message: { tool_calls: [{ id: 'before-attachment-queue', type: 'function', function: { name: 'glob', arguments: '{"pattern":"*.unrelated-fixture"}' } }] } }] })
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    await expect.poll(() => requests.length).toBe(3)
    expect(JSON.stringify(requests[1])).not.toContain('data:image/png;base64,')
    expect(JSON.stringify(requests[2])).toContain('data:image/png;base64,')
    expect(JSON.stringify(requests[2])).toContain('queued.txt')
    const queuedRequest = requests[2] as { messages: Array<{ role: string; content: string | Array<{ text?: string }> }> }
    const context = queuedRequest.messages.filter(message => message.role === 'user')
      .map(message => typeof message.content === 'string' ? message.content : message.content.map(part => part.text ?? '').join('\n')).join('\n')
    const filePath = context.match(/saved at ("(?:[^"\\]|\\.)*")/)
    expect(filePath).not.toBeNull()
    const attachmentPath = JSON.parse(filePath![1]!) as string
    expect(await readFile(attachmentPath, 'utf8')).toBe('QUEUED_FILE_EVIDENCE')
    expect(JSON.stringify(requests[2])).toContain('Queued attachment revised')
    expect(JSON.stringify(requests[2])).toContain('QUEUED_TERMINAL_EVIDENCE')
    expect(JSON.stringify(requests[1])).not.toContain('QUEUED_TERMINAL_EVIDENCE')
    expect(JSON.stringify(requests)).not.toMatch(/Queued attachment original|CANCELLED_EDIT|UNSAVED_WHEN_CONSUMED/)
    expect(JSON.stringify(requests)).not.toContain('discard.txt')
    expect(JSON.stringify(requests)).not.toContain('REMOVE_ATTACHMENT_MESSAGE')
    expect(JSON.stringify(requests)).not.toContain('REMOVE_EDITED_ATTACHMENT_MESSAGE')
    await expect(dock).toHaveCount(0)
    await f.stop()
    page = await f.launch()
    await expect(page.locator('[data-chat-flow-kind="user"]').filter({ hasText: 'Queued attachment revised' })).toBeVisible()
    expect(requests).toHaveLength(3)
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Continue with the edited evidence after restart.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Finished attachment task 4.')
    expect(JSON.stringify(requests[3])).toContain('Queued attachment revised')
    expect(JSON.stringify(requests[3])).toContain('QUEUED_TERMINAL_EVIDENCE')
    expect(JSON.stringify(requests[3])).toContain('data:image/png;base64,')
    expect(JSON.stringify(requests[3])).toContain('queued.txt')
    expect(await readFile(attachmentPath, 'utf8')).toBe('QUEUED_FILE_EVIDENCE')
    const serialized = JSON.stringify(requests[3])
    expect(serialized).not.toMatch(/Queued attachment original|CANCELLED_EDIT|UNSAVED_WHEN_CONSUMED|discard.txt/)
  } finally { held?.destroy(); await f.close() }
})
}

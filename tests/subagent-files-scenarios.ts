import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const sharp = createRequire(resolve('vendor/harness-attachment-local/package.json'))('sharp')
type ModelRequest = { messages: Array<{ role: string; content: unknown }> }
type UploadFixture = { mode: 'hold' | 'fail' | 'pass'; events: string[]; release?: () => void }
const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const pending = (page: Page) => page.getByRole('group', { name: 'Pending attachments' })
const picker = (page: Page) => page.getByLabel('Choose images or files', { exact: true })
function reply(response: ServerResponse, content: string) { respondCompletion(response, { choices: [{ message: { content } }] }) }
async function openChild(page: Page) {
  await page.locator('button[aria-haspopup="tree"]').click()
  await page.getByRole('tree', { name: 'Subagent sessions', exact: true }).getByRole('treeitem').filter({ hasText: 'File review' }).click()
  await expect(page.getByRole('complementary', { name: 'Subagent conversation', exact: true })).toBeVisible()
}
async function send(page: Page, text: string) {
  await input(page).fill(text)
  await page.getByRole('button', { name: 'Run task', exact: true }).click()
}
async function transfer(page: Page, kind: 'paste' | 'drop', name: string, data: string) {
  await input(page).evaluate((element, value) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([value.data], value.name, { type: 'text/plain' }))
    if (value.kind === 'paste') element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }))
    else {
      document.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: transfer }))
      document.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }))
    }
  }, { kind, name, data })
}

/** Real Worker uploads and child delivery, with only transport failures/model replies controlled. */
export function subagentFileScenarios(managed: boolean, executable?: string) {
  test('child files retain upload ownership, recover failures, queue mixed evidence and continue after restart', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-child-files-'))
    const registry = managed && !executable ? await registryFixture(root) : undefined
    const requests: ModelRequest[] = []
    let spawned = false, childTurns = 0, released = false, held: ServerResponse | undefined
    const server = createServer(async (request, response) => {
      let text = ''; for await (const chunk of request) text += chunk
      const body = JSON.parse(text) as ModelRequest
      requests.push(body)
      const users = body.messages.filter(message => message.role === 'user').map(message => JSON.stringify(message.content)).join('\n')
      if (users.includes('CONTINUABLE_FILE_CHILD')) {
        if (users.includes('HOLD_CHILD_FOR_FILES') && !released) held = response
        else reply(response, `Child file review ${++childTurns} complete.`)
      } else if (!spawned) {
        spawned = true
        respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: 'file-child', type: 'function', function: {
          name: 'subagent', arguments: JSON.stringify({ description: 'File review', prompt: 'CONTINUABLE_FILE_CHILD' }),
        } }] } }] })
      } else reply(response, 'Parent delegation complete.')
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as { port: number }).port
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: 'child-file-fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '', ROVE_IMAGE_INPUT: '1' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined, applicationPath = resolve('apps/desktop'), diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: executable ?? require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [applicationPath])], chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
      app.process().stderr?.on('data', data => { diagnostics += data })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await waitForNativeStartup(page, 60000)
      await expect(input(page)).toBeVisible()
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      return page
    }
    const mode = async (mode: UploadFixture['mode']) => app!.evaluate((_, mode) => { (globalThis as typeof globalThis & { childFileUpload: UploadFixture }).childFileUpload.mode = mode }, mode)
    const childRequest = () => requests.findLast(body => body.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes('CONTINUABLE_FILE_CHILD')))!
    const fileContents = async (request: ModelRequest) => {
      const paths = new Set<string>()
      for (const message of request.messages.filter(message => message.role === 'user')) {
        const text = typeof message.content === 'string' ? message.content : (message.content as Array<{ text?: string }>).map(part => part.text ?? '').join('\n')
        for (const match of text.matchAll(/saved at ("(?:[^"\\]|\\.)*")/g)) paths.add(JSON.parse(match[1]!))
      }
      return Promise.all([...paths].map(path => readFile(path)))
    }
    try {
      let page = await launch()
      await normalTranscript(page)
      await send(page, 'START_FILE_CHILD')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Parent delegation complete.')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      await picker(page).setInputFiles({ name: 'parent.txt', mimeType: 'text/plain', buffer: Buffer.from('PARENT_FILE_DRAFT') })
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
      await input(page).fill('PARENT_TEXT_DRAFT')
      await openChild(page)
      await expect(pending(page)).toHaveCount(0)
      await app!.evaluate(({ app }) => {
        const installed = process.getBuiltinModule('module').createRequire(`${app.getAppPath()}/package.json`)
        const { DesktopHostProcess } = installed('@rove/harness-desktop')
        const state: UploadFixture = { mode: 'hold', events: [] }
        ;(globalThis as typeof globalThis & { childFileUpload: UploadFixture }).childFileUpload = state
        const original = DesktopHostProcess.prototype.fetch
        DesktopHostProcess.prototype.fetch = async function (request: Request) {
          if (new URL(request.url).pathname === '/api/session/uploadFileBinary') {
            state.events.push(`${new URL(request.url).searchParams.get('name')}: ${state.mode}`)
            if (state.mode === 'fail') { state.mode = 'pass'; return new Response('Injected child upload failure', { status: 503 }) }
            if (state.mode === 'hold') {
              state.mode = 'pass'
              const response = await original.call(this, request)
              // Complete the Host's framed response before delaying browser
              // delivery; an unread Host stream would stall its shared pipe.
              const body = await response.arrayBuffer()
              state.events.push('Held upload reached original Host')
              await new Promise<void>((resolve, reject) => {
                const abort = () => { state.release = undefined; reject(request.signal.reason) }
                state.release = () => { request.signal.removeEventListener('abort', abort); state.release = undefined; resolve() }
                request.signal.addEventListener('abort', abort, { once: true })
                if (request.signal.aborted) abort()
              })
              return new Response(body, { status: response.status, headers: response.headers })
            }
          }
          return original.call(this, request)
        }
      })
      const binary = Buffer.from([0, 255, 13, 10, 128, 42, 0])
      const beforeUpload = requests.length
      await picker(page).setInputFiles({ name: 'child 世界.bin', mimeType: 'application/octet-stream', buffer: binary })
      await expect.poll(() => app!.evaluate(() => typeof (globalThis as typeof globalThis & { childFileUpload: UploadFixture }).childFileUpload.release)).toBe('function')
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeDisabled()
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await app!.evaluate(() => (globalThis as typeof globalThis & { childFileUpload: UploadFixture }).childFileUpload.release!())
      await expect(input(page)).toHaveText('PARENT_TEXT_DRAFT')
      await expect(pending(page)).toContainText('parent.txt')
      await expect(pending(page)).not.toContainText('child 世界.bin')
      await openChild(page)
      await expect(pending(page)).toContainText('child 世界.bin')
      await picker(page).setInputFiles({ name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) })
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
      expect(requests).toHaveLength(beforeUpload)
      await send(page, '')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child file review 2 complete.')
      await expect(pending(page)).toHaveCount(0)
      expect(JSON.stringify(childRequest())).not.toContain('parent.txt')
      expect(JSON.stringify(childRequest())).not.toContain('PARENT_TEXT_DRAFT')
      const stored = await fileContents(childRequest())
      expect(stored.some(bytes => bytes.equals(binary))).toBe(true)
      expect(stored.some(bytes => bytes.length === 0)).toBe(true)

      await mode('fail')
      await transfer(page, 'drop', 'retry.txt', 'RETRY_CHILD_BYTES')
      await expect(page.getByRole('button', { name: 'Retry uploading retry.txt' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeDisabled()
      await page.getByRole('button', { name: 'Retry uploading retry.txt' }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
      await send(page, 'RETRIED_CHILD_FILE')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child file review 3 complete.')
      expect((await fileContents(childRequest())).some(bytes => bytes.toString() === 'RETRY_CHILD_BYTES')).toBe(true)
      await mode('hold')
      await transfer(page, 'paste', 'cancel.txt', 'CANCELLED_CHILD_UPLOAD')
      await expect.poll(() => app!.evaluate(() => typeof (globalThis as typeof globalThis & { childFileUpload: UploadFixture }).childFileUpload.release)).toBe('function')
      await page.getByRole('button', { name: 'Remove file cancel.txt' }).click()
      await expect(pending(page)).toHaveCount(0)
      // The server can already own bytes when a browser upload is cancelled.
      // The late receipt must not recreate the removed draft or block new work.
      await transfer(page, 'paste', 'pasted.txt', 'PASTED_CHILD_BYTES')
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
      await app!.evaluate(() => (globalThis as typeof globalThis & { childFileUpload: UploadFixture }).childFileUpload.release?.())
      await expect(pending(page)).toContainText('pasted.txt')
      await expect(pending(page)).not.toContainText('cancel.txt')
      await send(page, '')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child file review 4 complete.')
      expect((await fileContents(childRequest())).some(bytes => bytes.toString() === 'PASTED_CHILD_BYTES')).toBe(true)

      await send(page, 'HOLD_CHILD_FOR_FILES')
      await expect.poll(() => Boolean(held)).toBe(true)
      const image = await sharp({ create: { width: 24, height: 16, channels: 3, background: '#467b71' } }).png().toBuffer()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      await page.evaluate(async () => { const [terminal] = await window.rove.terminal.list(); await window.rove.terminal.write(terminal!.id, "printf '\\033[2J\\033[HCHILD_FILE_SCREEN\\n'\n") })
      await expect.poll(() => page.evaluate(async () => { const [terminal] = await window.rove.terminal.list(); return (await window.rove.terminal.capture(terminal!.id)).text })).toContain('CHILD_FILE_SCREEN')
      await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
      await picker(page).setInputFiles([{ name: 'queued.png', mimeType: 'image/png', buffer: image }, { name: 'queued.txt', mimeType: 'text/plain', buffer: Buffer.from('QUEUED_CHILD_BYTES') }])
      await input(page).fill('QUEUED_CHILD_FILES')
      await page.getByRole('button', { name: 'Queue message', exact: true }).click()
      const dock = page.locator('[data-queue-dock]')
      await expect(dock).toContainText('queued.txt')
      await dock.getByRole('button', { name: 'Edit queued message', exact: true }).click()
      await dock.getByRole('textbox', { name: 'Edit queued message', exact: true }).fill('REVISED_CHILD_FILES')
      await dock.getByRole('button', { name: 'Save queued message', exact: true }).click()
      await expect(dock).toContainText('queued.txt')
      await expect(dock.getByRole('img', { name: 'Queued message image', exact: true })).toBeVisible()
      await transfer(page, 'paste', 'steered.txt', 'STEERED_CHILD_BYTES')
      await expect(page.getByRole('button', { name: 'Queue message', exact: true })).toBeEnabled()
      await input(page).fill('STEERED_CHILD_FILES')
      await input(page).press('Control+Enter')
      await expect(pending(page)).toHaveCount(0)
      released = true; reply(held!, `Child file review ${++childTurns} complete.`)
      await expect.poll(() => JSON.stringify(childRequest())).toContain('REVISED_CHILD_FILES')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      const mixed = JSON.stringify(childRequest())
      for (const marker of ['STEERED_CHILD_FILES', 'CHILD_FILE_SCREEN', `data:image/png;base64,${image.toString('base64')}`]) expect(mixed).toContain(marker)
      const queued = await fileContents(childRequest())
      for (const bytes of ['QUEUED_CHILD_BYTES', 'STEERED_CHILD_BYTES']) expect(queued.some(file => file.toString() === bytes)).toBe(true)
      expect(mixed).not.toContain('cancel.txt')
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await expect(input(page)).toHaveText('PARENT_TEXT_DRAFT')
      await expect(pending(page)).toContainText('parent.txt')
      await page.getByRole('button', { name: 'Remove file parent.txt' }).click()
      await input(page).fill('')
      await app!.close(); app = undefined
      page = await launch()
      const beforeCold = requests.length
      await openChild(page)
      await expect(page.getByLabel('Task history')).toContainText('child 世界.bin')
      await expect(page.getByLabel('Task history')).toContainText('queued.txt')
      await picker(page).setInputFiles({ name: 'cold.txt', mimeType: 'text/plain', buffer: Buffer.from('COLD_CHILD_BYTES') })
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
      expect(requests).toHaveLength(beforeCold)
      const beforeTurns = childTurns
      await send(page, '')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText(`Child file review ${beforeTurns + 1} complete.`)
      await expect(pending(page)).toHaveCount(0)
      expect((await fileContents(childRequest())).some(bytes => bytes.toString() === 'COLD_CHILD_BYTES')).toBe(true)
      await mkdir('.artifacts/child-files', { recursive: true })
      await page.screenshot({ path: `.artifacts/child-files/history-${executable ? 'packaged' : managed ? 'installed' : 'source'}.png` })
      expect(errors).toEqual([])
    } catch (error) {
      console.error(diagnostics, errors)
      if (app) console.error(await app.evaluate(() => (globalThis as typeof globalThis & { childFileUpload?: UploadFixture }).childFileUpload?.events))
      const page = app?.windows()[0]
      if (page) {
        console.error(await pending(page).allTextContents())
        console.error(await pending(page).getByRole('button').evaluateAll(buttons => buttons.map(button => ({ label: button.getAttribute('aria-label'), title: button.getAttribute('title') }))))
        await page.screenshot({ path: `.artifacts/child-files/failure-${executable ? 'packaged' : managed ? 'installed' : 'source'}.png` })
      }
      throw error
    } finally {
      if (app) await app.evaluate(() => (globalThis as typeof globalThis & { childFileUpload?: UploadFixture }).childFileUpload?.release?.()).catch(() => {})
      try { await app?.close() } finally {
        server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()))
        await registry?.close(); await rm(root, { recursive: true, force: true })
      }
    }
  })
}

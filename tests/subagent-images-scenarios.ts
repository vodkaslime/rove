import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const sharp = createRequire(resolve('vendor/harness-attachment-local/package.json'))('sharp') as typeof import('../vendor/harness-attachment-local/node_modules/sharp/lib/index.js')
type ModelRequest = { messages: Array<{ role: string; content: unknown }> }
function reply(response: ServerResponse, content: string) { respondCompletion(response, { choices: [{ message: { content } }] }) }
function delegate(response: ServerResponse, oneShot: boolean) {
  respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: oneShot ? 'fork' : 'spawn', type: 'function', function: {
    name: oneShot ? 'subagent_fork' : 'subagent', arguments: JSON.stringify({ description: oneShot ? 'Read-only review' : 'Image review', prompt: oneShot ? 'ONESHOT_IMAGE_CHILD' : 'CONTINUABLE_IMAGE_CHILD', ...(oneShot ? { run_in_background: false } : {}) }),
  } }] } }] })
}
async function openChild(page: Page, label = 'Image review') {
  await page.locator('button[aria-haspopup="tree"]').click()
  await page.getByRole('tree', { name: 'Subagent sessions', exact: true }).getByRole('treeitem').filter({ hasText: label }).click()
  await expect(page.getByRole('complementary', { name: 'Subagent conversation', exact: true })).toBeVisible()
}
const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const pending = (page: Page) => page.getByRole('group', { name: 'Pending attachments' })
async function send(page: Page, text: string) {
  await input(page).fill(text)
  await page.getByRole('button', { name: 'Run task', exact: true }).click()
}

/** Exercise actual child admission, canonical image bytes and browser draft ownership. */
export function subagentImageScenarios(managed: boolean, executable?: string) {
  for (const vision of [true, false]) test(vision
    ? 'child images retain draft ownership, retire submissions and reopen after restart'
    : 'child image refusal preserves mixed drafts and permits a file retry after removing images', async () => {
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-child-images-'))
    const registry = managed && !executable ? await registryFixture(root) : undefined
    const image = await sharp({ create: { width: 240, height: 160, channels: 3, background: '#467b71' } }).png().toBuffer()
    const requests: ModelRequest[] = []
    let spawned = false, forked = false, childTurns = 0, released = false
    let heldChild: ServerResponse | undefined
    const server = createServer(async (request, response) => {
      let text = ''; for await (const chunk of request) text += chunk
      const body = JSON.parse(text) as ModelRequest
      requests.push(body)
      const users = body.messages.filter(message => message.role === 'user').map(message => JSON.stringify(message.content)).join('\n')
      if (users.includes('ONESHOT_IMAGE_CHILD')) reply(response, 'Read-only child result.')
      else if (users.includes('CONTINUABLE_IMAGE_CHILD')) {
        if (users.includes('HOLD_CHILD_FOR_IMAGE') && !released) heldChild = response
        else reply(response, `Child review ${++childTurns} complete.`)
      }
      else if (users.includes('CREATE_IMAGE_ONESHOT') && !forked) { forked = true; delegate(response, true) }
      else if (!spawned) { spawned = true; delegate(response, false) }
      else reply(response, 'Parent delegation complete.')
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as { port: number }).port
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: root, ROVE_MODEL: 'child-image-fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '', ROVE_IMAGE_INPUT: vision ? '1' : '0' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let applicationPath = resolve('apps/desktop'), diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: executable ?? require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [applicationPath])], chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
      app.process().stderr?.on('data', data => { diagnostics += data })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await waitForNativeStartup(page, 60000)
      await expect(input(page)).toBeVisible()
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      return page
    }
    try {
      let page = await launch()
      await send(page, 'START_IMAGE_CHILD')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Parent delegation complete.')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      await page.getByLabel('Choose images or files').setInputFiles({ name: 'parent.png', mimeType: 'image/png', buffer: image })
      await expect(pending(page).getByRole('img', { name: 'parent.png' })).toBeVisible()
      await openChild(page)
      await expect(pending(page)).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^Attach images(?: or files)?$/ })).toBeEnabled()
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'child.png', mimeType: 'image/png', buffer: image })
      await expect(pending(page).getByRole('img', { name: 'child.png' })).toBeVisible()
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await expect(pending(page).getByRole('img', { name: 'parent.png' })).toBeVisible()
      await expect(pending(page).getByRole('img', { name: 'child.png' })).toHaveCount(0)
      await openChild(page)
      await expect(pending(page).getByRole('img', { name: 'child.png' })).toBeVisible()
      if (!vision) {
        await app!.evaluate(({ app }) => {
          const installed = process.getBuiltinModule('module').createRequire(`${app.getAppPath()}/package.json`)
          const { DesktopHostProcess } = installed('@rove/harness-desktop')
          const state = globalThis as typeof globalThis & { childImageUploads: number }
          state.childImageUploads = 0
          const original = DesktopHostProcess.prototype.fetch
          DesktopHostProcess.prototype.fetch = function (request: Request) {
            if (new URL(request.url).pathname === '/api/session/uploadFileBinary') state.childImageUploads++
            return original.call(this, request)
          }
        })
        const before = requests.length
        await send(page, 'REFUSED_CHILD_IMAGE')
        await expect(page.getByRole('alert').filter({ hasText: 'does not support image input' })).toBeVisible()
        await expect(input(page)).toHaveText('REFUSED_CHILD_IMAGE')
        await expect(pending(page).getByRole('img', { name: 'child.png' })).toBeVisible()
        expect(requests).toHaveLength(before)
        await page.evaluate((base64) => {
          const transfer = new DataTransfer()
          transfer.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], 'mixed.png', { type: 'image/png' }))
          transfer.items.add(new File(['Retain this child file'], 'mixed.txt', { type: 'text/plain' }))
          document.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: transfer }))
          document.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }))
        }, image.toString('base64'))
        await expect(pending(page).locator('img')).toHaveCount(2)
        await expect(pending(page)).toContainText('mixed.txt')
        await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
        expect(await app!.evaluate(() => (globalThis as typeof globalThis & { childImageUploads: number }).childImageUploads)).toBe(1)
        await send(page, 'REFUSED_MIXED_CHILD_INPUT')
        await expect(page.getByRole('alert').filter({ hasText: 'does not support image input' })).toBeVisible()
        await expect(pending(page).locator('img')).toHaveCount(2)
        await expect(pending(page)).toContainText('mixed.txt')
        expect(requests).toHaveLength(before)
        await page.getByRole('button', { name: 'Remove image child.png', exact: true }).click()
        await page.getByRole('button', { name: 'Remove image mixed.png', exact: true }).click()
        await send(page, 'FILE_CHILD_RETRY')
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child review 2 complete.')
        await expect(pending(page)).toHaveCount(0)
        const retry = requests.find(body => body.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes('FILE_CHILD_RETRY')))
        expect(JSON.stringify(retry?.messages)).toContain('mixed.txt')
      } else {
        await send(page, 'CHILD_IMAGE_FOLLOWUP')
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child review 2 complete.')
        await expect(pending(page)).toHaveCount(0)
        await expect(input(page)).toBeEmpty()
        const childRequest = requests.findLast(body => JSON.stringify(body).includes('CHILD_IMAGE_FOLLOWUP'))!
        expect(JSON.stringify(childRequest)).toContain(`data:image/png;base64,${image.toString('base64')}`)
        expect(JSON.stringify(childRequest)).not.toContain('parent.png')
        await input(page).evaluate((element, base64) => {
          const transfer = new DataTransfer()
          transfer.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], 'pasted-child.png', { type: 'image/png' }))
          element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }))
        }, image.toString('base64'))
        await expect(pending(page).getByRole('img', { name: 'pasted-child.png' })).toBeVisible()
        await send(page, '')
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child review 3 complete.')
        await expect(pending(page)).toHaveCount(0)
        await send(page, 'HOLD_CHILD_FOR_IMAGE')
        await expect.poll(() => Boolean(heldChild)).toBe(true)
        await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'queued-child.png', mimeType: 'image/png', buffer: image })
        await input(page).fill('QUEUED_CHILD_IMAGE')
        await page.getByRole('button', { name: 'Queue message', exact: true }).click()
        await expect(pending(page)).toHaveCount(0)
        await expect(input(page)).toBeEmpty()
        await expect(page.locator('[data-queue-dock]')).toContainText('QUEUED_CHILD_IMAGE')
        await expect(page.locator('[data-queue-dock]').getByRole('img', { name: 'Queued message image', exact: true })).toBeVisible()
        released = true
        reply(heldChild!, `Child review ${++childTurns} complete.`)
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child review 5 complete.')
        const queuedRequest = requests.findLast(body => body.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes('QUEUED_CHILD_IMAGE')))
        expect(queuedRequest).toBeDefined()
        expect(JSON.stringify(queuedRequest)).toContain(`data:image/png;base64,${image.toString('base64')}`)
        await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
        await expect(pending(page).getByRole('img', { name: 'parent.png' })).toBeVisible()
        await page.getByRole('button', { name: 'Remove image parent.png', exact: true }).click()
        await send(page, 'CREATE_IMAGE_ONESHOT')
        await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
        await openChild(page, 'Read-only review')
        await expect(page.getByText('One-shot subagent record', { exact: true })).toBeVisible()
        await expect(input(page)).toHaveCount(0)
        await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
        await app!.close(); app = undefined
        page = await launch()
        await openChild(page)
        const historical = page.locator('.conversation-history img').first()
        await expect.poll(() => historical.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true)
        await historical.click()
        await expect(page.getByRole('dialog', { name: 'Original image preview' })).toBeVisible()
        await page.getByRole('button', { name: 'Close original image preview' }).click()
        await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'cold-child.png', mimeType: 'image/png', buffer: image })
        await send(page, 'COLD_CHILD_IMAGE')
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child review 6 complete.')
        await expect(pending(page)).toHaveCount(0)
        await mkdir('.artifacts/child-images', { recursive: true })
        await page.screenshot({ path: `.artifacts/child-images/history-${executable ? 'packaged' : managed ? 'installed' : 'source'}.png` })
      }
      expect(errors).toEqual([])
    } finally {
      if (test.info().status !== test.info().expectedStatus) console.error(diagnostics, errors)
      try { await app?.close() } finally {
        server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()))
        await registry?.close(); await rm(root, { recursive: true, force: true })
      }
    }
  })
}
